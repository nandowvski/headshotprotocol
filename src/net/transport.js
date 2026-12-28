// Fios da partida online. Todos têm a mesma cara:
//   { kind, self, host, peers, ready, rate, send(para|null, msg, rápido), on('message', fn(de, msg)), on('state', fn({ up, id, text })), rtt(id), setHost(id), tick(dt), stats, close() }
// msg é um objeto simples ou um Uint8Array (posições). rápido = pode se perder. Quem recebe confere tudo: nada aqui confia no conteúdo.
//   local: BroadcastChannel, duas abas do mesmo navegador (testes).
//   rtc: WebRTC em estrela com o dono, pela ponte (TURN); ninguém vê o IP de ninguém. Combinação pelo canal privado room:CODIGO.
//   sfu: WebRTC de cada um só com a Cloudflare, que repassa os canais de dados (chave do tipo SFU). Mesma estrela, mesmos dois canais.
//   realtime: só Supabase, até 4 jogadores; tudo é juntado em poucos envios para caber no plano grátis.
const LOST = 6; // s sem ouvir ninguém: caiu
const PING = 2;
const TOTAL = 66; // mensagens por segundo na sala inteira, contando cada entrega (o plano grátis corta em 100)
const BIG = 60000; // maior mensagem aceita, em caracteres

const bytesTo = (b) => { let s = ''; for (const c of b) s += String.fromCharCode(c); return btoa(s); };
const toBytes = (t) => { try { return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); } catch { return null; } };
const now = () => performance.now() / 1000;
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 80;
const sizeOf = (m) => (m instanceof Uint8Array ? m.length : JSON.stringify(m).length);

/** Ouvintes, ping, contadores e quem está de pé: igual para os três. */
function base({ kind, self, host, rate, wire }) {
  const on = { message: new Set(), state: new Set() }, heard = new Map(), ping = new Map(), stats = { sent: 0, sentBytes: 0, got: 0, gotBytes: 0, since: now() };
  let pingIn = 0, closed = false;
  const emit = (n, ...a) => { for (const f of [...on[n]]) f(...a); };
  const t = {
    kind, self, rate, stats, isHost: () => t.host === self, host,
    get peers() { return [...heard.keys()]; },
    get ready() { return t.host === self || heard.has(t.host); },
    get closed() { return closed; },
    on(n, fn) { on[n]?.add(fn); return () => on[n]?.delete(fn); },
    emit,
    rtt: (id) => ping.get(id) ?? null,
    count(m, n = 1) { stats.sent += n; stats.sentBytes += sizeOf(m) * n; },
    send(to, m, fast = false) { if (!closed && to !== self) wire.send(to, m, fast); },
    /** Chegou algo de `from`. Trata ping aqui e passa o resto. */
    arrive(from, m, size) {
      if (closed || !isId(from) || from === self) return;
      if (size !== 0) { stats.got++; stats.gotBytes += size ?? sizeOf(m); } // 0: já contado no pacote que trouxe
      const news = !heard.has(from); heard.set(from, now());
      if (news) emit('state', { up: true, id: from });
      if (m && m.k === '~p') { if (typeof m.t === 'number') wire.send(from, { k: '~o', t: m.t }, true); return; }
      if (m && m.k === '~o') { const ms = now() * 1000 - m.t; if (ms >= 0 && ms < 5000) ping.set(from, ping.has(from) ? ping.get(from) * 0.7 + ms * 0.3 : ms); return; }
      if (m && m.k === '~x') { t.gone(from); return; }
      emit('message', from, m);
    },
    gone(id, text) { if (!heard.delete(id)) return; ping.delete(id); emit('state', { up: false, id, text }); },
    setHost(id) { if (t.host === id) return; t.host = id; wire.rehost?.(id); if (id !== self && heard.has(id)) emit('state', { up: true, id }); },
    tick(dt) {
      if (closed) return;
      wire.tick?.(dt);
      if ((pingIn -= dt) > 0) return; pingIn = PING;
      const list = t.isHost() ? [...heard.keys()] : [t.host], at = now();
      for (const id of list) wire.send(id, { k: '~p', t: at * 1000 }, true);
      for (const [id, seen] of heard) if (at - seen > LOST) t.gone(id);
    },
    close() { if (closed) return; try { wire.send(t.isHost() ? null : t.host, { k: '~x' }, false); wire.flush?.(true); } catch { /* já caiu */ } closed = true; wire.close(); on.message.clear(); on.state.clear(); },
  };
  return t;
}

// ---------- Duas abas do mesmo navegador ----------
/** lag e loss: s de atraso e fração perdida (só do que é rápido), para testar rede ruim. */
export function createLocal({ code, self, host, rate = 30, lag = 0, jitter = 0, loss = 0 }) {
  const ch = new BroadcastChannel(`headshot:${code}`);
  const wire = {
    send(to, m, fast) {
      t.count(m, to === null ? Math.max(t.peers.length, 1) : 1);
      if (fast && Math.random() < loss) return;
      const go = () => { if (!t.closed || m.k === '~x') try { ch.postMessage([self, to, m]); } catch { /* fechado */ } };
      if (lag) setTimeout(go, (lag + (fast ? Math.random() * jitter : 0)) * 1000); else go();
    },
    close() { setTimeout(() => ch.close(), 50); },
  };
  const t = base({ kind: 'local', self, host, rate, wire });
  ch.onmessage = ({ data }) => { if (Array.isArray(data) && (data[1] === null || data[1] === self) && (t.isHost() || data[0] === t.host)) t.arrive(data[0], data[2]); };
  return t;
}

// ---------- Canal do Supabase ----------
/** Canal privado que se refaz sozinho quando cai. */
function openChannel(client, topic, events, onUp) {
  let ch = null, dead = false, wait = 0.5, timer = 0;
  function open() {
    if (dead) return;
    const c = ch = client.channel(topic, { config: { private: true, broadcast: { self: false, ack: false } } });
    for (const e in events) c.on('broadcast', { event: e }, ({ payload }) => { if (!dead) events[e](payload); });
    c.subscribe((s) => {
      if (dead || c !== ch) return;
      if (s === 'SUBSCRIBED') { wait = 0.5; onUp?.(true); } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        onUp?.(false); ch = null; clearTimeout(timer);
        timer = setTimeout(() => { client.removeChannel(c).catch?.(() => {}); open(); }, wait * 1000); wait = Math.min(wait * 2, 8);
      }
    });
  }
  open();
  return {
    get up() { return ch?.state === 'joined'; },
    send(event, payload) { if (ch?.state === 'joined') { ch.send({ type: 'broadcast', event, payload }); return true; } return false; },
    close() { dead = true; clearTimeout(timer); if (ch) client.removeChannel(ch); },
  };
}

/** Só manda, por HTTP e sem entrar no canal: quem entra recebe (e gasta a cota com) o que os outros mandam nele. */
function openPost(client, topic) {
  const ch = client.channel(topic, { config: { private: true } }); let busy = 0, fails = 0;
  return {
    get up() { return fails < 4; },
    send(event, payload) {
      if (busy >= 4) return false;
      const go = (left) => ch.httpSend(event, payload, { timeout: 4000 }).then(() => { fails = 0; }, () => { fails++; if (left && payload.m.length) return new Promise((r) => setTimeout(r, 300)).then(() => go(left - 1)); }); // só repete o que não pode se perder; quem recebe descarta repetido
      busy++; go(1).finally(() => { busy--; }); return true;
    },
    close() { client.removeChannel(ch); },
  };
}

// ---------- Só Supabase, até 4 jogadores ----------
/** Envios por segundo de cada um para a sala inteira ficar em TOTAL: o dono gasta n por envio (1 + entregas), cada um dos outros gasta 2. */
export const realtimeRate = (n) => Math.min(15, Math.floor(TOTAL / (n + 2 * (n - 1)) * 10) / 10);
const HOLD = 0.35; // s que um pacote adiantado espera pelo que ficou para trás
export function createRealtime({ client, code, self, host, players = 2 }) {
  let queue = [], fast = null, tokens = 2, down = null, up = null, out = null, seq = 0, count = Math.max(2, Math.min(players, 4)), denied = 0, post = false;
  const life = Math.random().toString(36).slice(2, 9), froms = new Map(); // de quem → { life, next, wait: Map, since }
  // Um envio leva tudo que está esperando; a posição mais nova substitui a anterior. Evento sai antes da hora se houver crédito.
  const wire = {
    send(to, m, quick) {
      if (m instanceof Uint8Array) { fast = m; return; }
      if (quick && m.k?.[0] === '~') queue = queue.filter(([a, b]) => a !== to || b.k !== m.k); // ping velho não ocupa lugar
      if (queue.length < 400) queue.push([to, m]);
    },
    flush(force) {
      if ((!queue.length && !fast) || (!force && tokens < 1)) return;
      const body = { f: self, l: life, s: seq + 1, m: queue.map(([to, m]) => (to === null ? [m] : [m, to])) }; if (fast) body.p = bytesTo(fast);
      if (!out?.send(t.isHost() ? 'd' : 'u', body)) { fast = null; return; } // sem canal: evento espera, posição velha não
      seq++; tokens--; t.count(body); queue = []; fast = null;
    },
    tick(dt) { tokens = Math.min(2, tokens + dt * t.rate); wire.flush(false); for (const [id, q] of froms) if (q.wait.size && now() - q.since > HOLD) { q.next = Math.min(...q.wait.keys()); release(id, q); } },
    rehost() { open(); },
    close() { setTimeout(() => { down?.close(); up?.close(); }, 200); },
  };
  const t = base({ kind: 'realtime', self, host, rate: realtimeRate(count), wire });
  t.setPlayers = (n) => { n = Math.max(2, Math.min(n, 4)); if (n === count) return; count = n; t.rate = realtimeRate(n); if (!t.isHost() && post !== byPost()) open(); };
  const byPost = () => count > 2 || denied > 1;
  function take(p) {
    if (!p || !isId(p.f) || p.f === self || !Array.isArray(p.m) || p.m.length > 400 || !Number.isInteger(p.s) || JSON.stringify(p).length > BIG) return;
    if (!t.isHost() && p.f !== t.host) return;
    t.stats.got++; t.stats.gotBytes += JSON.stringify(p).length;
    let q = froms.get(p.f); if (!q && froms.size > 20) return;
    if (!q || q.life !== p.l) froms.set(p.f, q = { life: p.l, next: p.s, wait: new Map(), since: 0, seen: new Set() });
    if (q.seen.has(p.s)) return; q.seen.add(p.s); if (q.seen.size > 200) q.seen.delete(q.seen.values().next().value);
    if (p.s > q.next && q.wait.size < 40) { if (!q.wait.size) q.since = now(); q.wait.set(p.s, p); return; } // por HTTP a ordem pode trocar
    deliver(p); if (p.s === q.next) { q.next++; release(p.f, q); }
  }
  function release(id, q) { for (let p; (p = q.wait.get(q.next)); q.next++) { q.wait.delete(q.next); deliver(p); } q.since = now(); }
  function deliver(p) {
    for (const e of p.m) if (Array.isArray(e) && (e.length < 2 || e[1] === self)) t.arrive(p.f, e[0], 0);
    if (typeof p.p === 'string') { const b = toBytes(p.p); if (b) t.arrive(p.f, b, 0); }
  }
  /** O dono manda em room:CODIGO e escuta room:CODIGO:up. Os outros escutam o primeiro e mandam no segundo: a dois, por dentro do canal (mais rápido); com mais gente, por HTTP. */
  function open() {
    down?.close(); up?.close();
    const mine = (ok) => { if (!ok && !t.isHost()) t.gone(t.host, 'A conexão caiu. Tentando voltar...'); }, main = `room:${code}`, side = `${main}:up`;
    if (t.isHost()) { down = out = openChannel(client, main, {}, mine); up = openChannel(client, side, { u: take }); return; }
    down = openChannel(client, main, { d: take }, mine); post = byPost();
    up = out = post ? openPost(client, side) : openChannel(client, side, {}, (ok) => { if (ok) denied = 0; else if (++denied > 1) { up.close(); post = true; up = out = openPost(client, side); } });
  }
  open();
  return t;
}

/** Mandar e receber por um par de canais WebRTC (`sure` e `quick`), com mensagem grande em pedaços. links: id → { open, sure, quick, parts, size }. */
const text = new TextEncoder(), untext = new TextDecoder();
function pipes(t, links) {
  function one(id, m, fast) {
    const l = links.get(id); if (!l?.open) return;
    const ch = fast && l.quick.readyState === 'open' ? l.quick : l.sure; if (ch.readyState !== 'open') return;
    if (fast && ch.bufferedAmount > 20000) return; // rede cheia: posição velha não entra na fila
    const data = m instanceof Uint8Array ? m : JSON.stringify(m);
    try { if (typeof data === 'string' && data.length > 15000) for (const part of split(data)) ch.send(part); else ch.send(data); t.count(m); } catch { /* fechou agora */ }
  }
  /** Texto grande em pedaços (o canal garante a ordem): 0 = continua, 1 = último. */
  function* split(s) { const b = text.encode(s); for (let i = 0; i < b.length; i += 14000) { const p = b.subarray(i, i + 14000), o = new Uint8Array(p.length + 2); o[0] = 0xfe; o[1] = i + 14000 >= b.length ? 1 : 0; o.set(p, 2); yield o; } }
  function read(l, id, d) {
    if (typeof d === 'string') { if (d.length > BIG) return; let m; try { m = JSON.parse(d); } catch { return; } t.arrive(id, m, d.length); return; }
    const b = new Uint8Array(d); if (b[0] !== 0xfe) { t.arrive(id, b); return; }
    l.parts.push(b.subarray(2)); l.size += b.length; if (l.size > BIG) { l.parts = []; l.size = 0; return; }
    if (b[1]) { const all = new Uint8Array(l.size - l.parts.length * 2); let o = 0; for (const p of l.parts) { all.set(p, o); o += p.length; } l.parts = []; l.size = 0; read(l, id, untext.decode(all)); }
  }
  return { one, read };
}

// ---------- WebRTC ----------
/**
 * signal: { send(obj), on(fn) } por onde a combinação passa. Quem não é o dono faz a oferta, já com todos os caminhos dentro (duas mensagens por ligação).
 * ice(): credenciais novas. relay: só pela ponte (sempre em produção).
 */
export function createRtc({ self, host, signal, ice, relay = true, rate = 30 }) {
  const links = new Map(); // id → { pc, sure, quick, open, n }
  let tries = 0, retry = 0, busy = false, turn = 0;
  const wire = {
    send(to, m, fast) { if (to === null) { for (const id of links.keys()) one(id, m, fast); } else one(to, m, fast); },
    tick(dt) { if (!t.isHost() && !links.get(t.host)?.open && !busy && (retry -= dt) <= 0) call(); },
    rehost() { for (const id of [...links.keys()]) drop(id); tries = 0; retry = 0.2; },
    close() { off?.(); setTimeout(() => { for (const id of [...links.keys()]) drop(id); signal.close?.(); }, 100); },
  };
  const t = base({ kind: 'rtc', self, host, rate, wire });
  const { one, read } = pipes(t, links);
  async function make(id, n) {
    drop(id);
    const servers = await ice(); if (t.closed) return null;
    const pc = new RTCPeerConnection({ iceServers: servers, iceTransportPolicy: relay ? 'relay' : 'all', bundlePolicy: 'max-bundle' });
    const l = { pc, n, open: false, parts: [], size: 0, sure: pc.createDataChannel('sure', { negotiated: true, id: 0 }), quick: pc.createDataChannel('quick', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 }) };
    links.set(id, l);
    for (const ch of [l.sure, l.quick]) { ch.binaryType = 'arraybuffer'; ch.onmessage = (e) => { if (links.get(id) === l) read(l, id, e.data); }; }
    l.sure.onopen = () => { if (links.get(id) !== l) return; l.open = true; tries = 0; one(id, { k: '~p', t: now() * 1000 }, false); };
    l.sure.onclose = () => end(id, l);
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') end(id, l); };
    return l;
  }
  function end(id, l) { if (links.get(id) !== l) return; drop(id); t.gone(id, 'A conexão caiu. Tentando voltar...'); if (id === t.host) retry = 0.5; }
  function drop(id) { const l = links.get(id); if (!l) return; links.delete(id); l.open = false; try { l.pc.close(); } catch { /* já fechado */ } }
  /** Espera juntar os caminhos, para a combinação caber em uma mensagem. */
  const gathered = (pc) => new Promise((done) => { if (pc.iceGatheringState === 'complete') { done(); return; } const end0 = () => { clearTimeout(timer); done(); }, timer = setTimeout(end0, 4000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') end0(); }); });
  async function call() { // quem não é o dono chama o dono
    busy = true; retry = Math.min(6 + tries * 3, 20); tries++;
    const n = ++turn, id = t.host;
    try {
      const l = await make(id, n); if (!l) return;
      await l.pc.setLocalDescription(await l.pc.createOffer()); await gathered(l.pc);
      if (links.get(id) === l) signal.send({ t: 'offer', from: self, to: id, n, sdp: l.pc.localDescription.sdp });
    } catch (e) { drop(id); t.emit('state', { up: null, text: Object.values(SAY).includes(e.message) ? e.message : 'Não deu para conectar com o dono da sala. Tentando de novo...' }); } finally { busy = false; }
  }
  const off = signal.on(async (m) => {
    if (t.closed || !m || m.to !== self || !isId(m.from) || typeof m.sdp !== 'string' || m.sdp.length > 20000 || !allowed(m.from)) return;
    try {
      if (m.t === 'offer' && t.isHost()) {
        const l = await make(m.from, m.n); if (!l) return;
        await l.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await l.pc.setLocalDescription(await l.pc.createAnswer()); await gathered(l.pc);
        if (links.get(m.from) === l) signal.send({ t: 'answer', from: self, to: m.from, n: m.n, sdp: l.pc.localDescription.sdp });
      } else if (m.t === 'answer' && m.from === t.host) { const l = links.get(m.from); if (l && l.n === m.n && l.pc.signalingState === 'have-local-offer') await l.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); }
    } catch { /* combinação torta: quem chamou tenta de novo */ }
  });
  let allowed = () => true;
  t.setAllowed = (fn) => { allowed = fn; };
  return t;
}
/**
 * Pelo SFU da Cloudflare: cada um abre UMA ligação com ela e nunca com outro jogador. O dono publica um par de canais por convidado; o convidado assina e responde nele.
 * api(op, corpo): função `ponte`. signal leva só o número da sessão e o nome dos canais.
 */
export function createSfu({ self, host, signal, api, rate = 30 }) {
  const links = new Map(); // id → { sure, quick, open, parts, size, at, n }
  let my = null, line = Promise.resolve(), busy = false, retry = Math.random(), tries = 0, turn = 0, allowed = () => true, waiting = null;
  const wire = {
    send(to, m, fast) { if (to === null) { for (const id of links.keys()) one(id, m, fast); } else one(to, m, fast); },
    tick(dt) {
      if (t.isHost()) return;
      const l = links.get(t.host);
      if (l && !busy && now() - l.at > 8 && !t.peers.includes(t.host)) { drop(t.host); if (++tries > 1) hang(); } // aberto mas mudo
      if (!links.has(t.host) && !busy && (retry -= dt) <= 0) call();
    },
    rehost() { for (const id of [...links.keys()]) drop(id); waiting = null; tries = 0; retry = 0.2 + Math.random(); },
    close() { off?.(); setTimeout(() => { hang(); signal.close?.(); }, 150); },
  };
  const t = base({ kind: 'sfu', self, host, rate, wire });
  const { one, read } = pipes(t, links);
  t.setAllowed = (fn) => { allowed = fn; };
  function drop(id) { const l = links.get(id); if (!l) return; links.delete(id); l.open = false; for (const c of [l.sure, l.quick]) { c.onclose = c.onmessage = null; try { c.close(); } catch { /* já fechado */ } } }
  function hang() { const m = my; my = null; for (const id of [...links.keys()]) drop(id); try { m?.pc.close(); } catch { /* já fechado */ } }
  /** Minha ligação com a Cloudflare: abre na primeira vez e quando a anterior morreu. */
  function session() {
    if (my) return my.ready;
    const m = my = { pc: new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' }), sid: '', ready: null };
    m.ready = (async () => {
      const up = new Promise((ok, no) => {
        const timer = setTimeout(() => no(new Error(SAY.ponte_falhou)), 15000);
        m.pc.onconnectionstatechange = () => { const s = m.pc.connectionState; if (s === 'connected') { clearTimeout(timer); ok(); } else if (s === 'failed' || s === 'closed') { clearTimeout(timer); no(new Error(SAY.ponte_falhou)); if (my === m) { const ids = [...links.keys()]; hang(); for (const id of ids) t.gone(id, 'A conexão caiu. Tentando voltar...'); retry = 0.5; } } };
      });
      up.catch(() => {});
      const o = await api('open'); m.sid = o.sid;
      await m.pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await m.pc.setLocalDescription(await m.pc.createAnswer());
      await api('answer', { sid: m.sid, sdp: m.pc.localDescription.sdp }); await up;
      return m;
    })();
    m.ready.catch(() => { if (my === m) hang(); });
    return m.ready;
  }
  /** Abre os dois canais com os números que a Cloudflare deu. */
  function plug(m, id, n, ids) {
    drop(id);
    const l = { n, open: false, parts: [], size: 0, at: now(), sure: m.pc.createDataChannel(`s${n}`, { negotiated: true, id: ids[0] }), quick: m.pc.createDataChannel(`q${n}`, { negotiated: true, id: ids[1], ordered: false, maxRetransmits: 0 }) };
    links.set(id, l);
    for (const ch of [l.sure, l.quick]) { ch.binaryType = 'arraybuffer'; ch.onmessage = (e) => { if (links.get(id) !== l) return; l.open = true; read(l, id, e.data); }; } // o dono só fala depois de ouvir o convidado
    l.sure.onclose = () => { if (links.get(id) === l) { drop(id); t.gone(id, 'A conexão caiu. Tentando voltar...'); retry = 0.5; } };
    return l;
  }
  const queue = (fn) => { const r = line.then(fn); line = r.catch(() => {}); return r; }; // um pedido por vez na mesma sessão
  async function call() { // convidado procura o dono
    busy = true; retry = Math.min(4 + tries * 3, 15);
    const id = t.host, n = `${self.slice(0, 8)}-${Math.random().toString(36).slice(2, 8)}-${++turn}`;
    try {
      const m = await session(); if (t.closed || t.host !== id) return;
      const go = await new Promise((ok) => { waiting = { n, ok }; signal.send({ t: 'hi', from: self, to: id, n }); setTimeout(() => ok(null), 7000); });
      waiting = null; if (!go || t.closed || t.host !== id || my !== m) { tries++; return; }
      const { ids } = await queue(() => api('sub', { sid: m.sid, other: go.sid, name: n })); if (t.closed || t.host !== id || my !== m) return;
      const l = plug(m, id, n, ids), hello = () => { if (links.get(id) === l) { l.open = true; tries = 0; one(id, { k: '~p', t: now() * 1000 }, false); } };
      if (l.sure.readyState === 'open') hello(); else l.sure.onopen = hello;
    } catch (e) { tries++; t.emit('state', { up: null, text: Object.values(SAY).includes(e.message) ? e.message : 'Não deu para conectar com o dono da sala. Tentando de novo...' }); } finally { busy = false; }
  }
  const off = signal.on(async (m) => {
    if (t.closed || !m || m.to !== self || !isId(m.from) || typeof m.n !== 'string' || !/^[\w-]{4,60}$/.test(m.n) || !allowed(m.from)) return;
    if (m.t === 'go' && m.from === t.host && waiting?.n === m.n && typeof m.sid === 'string' && /^[\w-]{8,128}$/.test(m.sid)) { waiting.ok(m); return; }
    if (m.t !== 'hi' || !t.isHost()) return;
    try {
      const s = await session(), { ids } = await queue(() => api('pub', { sid: s.sid, name: m.n }));
      if (t.closed || !t.isHost() || my !== s) return;
      plug(s, m.from, m.n, ids); signal.send({ t: 'go', from: self, to: m.from, n: m.n, sid: s.sid });
    } catch { /* o convidado tenta de novo */ }
  });
  return t;
}

/** Combinação do WebRTC pelo canal privado da sala. */
export function supabaseSignal(client, code) {
  const fns = new Set(), ch = openChannel(client, `room:${code}`, { sig: (m) => fns.forEach((f) => f(m)) });
  return { send: (m) => ch.send('sig', m), on(f) { fns.add(f); return () => fns.delete(f); }, close: () => ch.close() };
}
/** Combinação entre abas, para testar o WebRTC sem servidor nenhum. */
export function localSignal(code) {
  const ch = new BroadcastChannel(`headshot-sig:${code}`), fns = new Set(); ch.onmessage = (e) => fns.forEach((f) => f(e.data));
  return { send: (m) => ch.postMessage(m), on(f) { fns.add(f); return () => fns.delete(f); }, close: () => ch.close() };
}

// ---------- Escolha ----------
const SAY = {
  ponte_sem_chave: 'Partidas com mais de 4 jogadores precisam da ponte da Cloudflare, que não está ligada.',
  ponte_no_limite: 'A ponte da Cloudflare chegou ao limite do mês. Até lá, só partidas de até 4 jogadores.',
  ponte_falhou: 'A ponte da Cloudflare não respondeu. Tente de novo em um minuto, ou jogue com até 4 jogadores.',
  sem_login: 'Sua sessão acabou. Entre de novo.',
};
/** Pede credenciais à função `ponte`. Devolve { iceServers } ou { error }. Falha passageira tenta de novo: todos na sala precisam chegar à mesma resposta. */
export async function askBridge(client, tries = 3) {
  let r;
  for (let i = 0; i < tries; i++) { if (i) await new Promise((ok) => setTimeout(ok, 700 * i)); r = await askOnce(client); if (r.error !== 'ponte_falhou') break; }
  return r;
}
async function askOnce(client) {
  try {
    const { data, error } = await client.functions.invoke('ponte', { method: 'POST', body: {} });
    if (!error && data?.sfu === true) return { sfu: true };
    if (!error && Array.isArray(data?.iceServers) && data.iceServers.length) return { iceServers: data.iceServers };
    const body = error?.context?.json ? await error.context.json().catch(() => null) : data;
    return { error: typeof body?.error === 'string' ? body.error : 'ponte_falhou' };
  } catch { return { error: 'ponte_falhou' }; }
}
/** Pedidos à ponte no modo SFU. */
const bridgeApi = (client) => async (op, body = {}) => {
  const { data, error } = await client.functions.invoke('ponte', { method: 'POST', body: { ...body, op } });
  if (!error && data && !data.error) return data;
  const why = error?.context?.json ? await error.context.json().catch(() => null) : data;
  throw new Error(SAY[why?.error] ?? 'ponte');
};
/**
 * Abre o melhor fio para a sala: rtc ou sfu se a ponte responder; senão realtime com até 4 jogadores; senão erro em português.
 * Todos na sala perguntam à mesma função, então chegam à mesma resposta.
 */
export async function openTransport({ client, code, self, host, players }) {
  let first = await askBridge(client), at = now();
  if (first.iceServers) {
    const ice = async () => { // credencial vale algumas horas; renova a cada hora
      if (!first || now() - at > 3600) { const r = await askBridge(client); if (r.iceServers) { first = r; at = now(); } else if (!first) throw new Error(SAY[r.error] ?? SAY.ponte_falhou); }
      return first.iceServers;
    };
    return createRtc({ self, host, signal: supabaseSignal(client, code), ice, relay: true });
  }
  if (first.sfu) return createSfu({ self, host, signal: supabaseSignal(client, code), api: bridgeApi(client) });
  if (first.error === 'sem_login') throw new Error(SAY.sem_login);
  if (players <= 4) return createRealtime({ client, code, self, host, players });
  throw new Error(SAY[first.error] ?? SAY.ponte_falhou);
}
