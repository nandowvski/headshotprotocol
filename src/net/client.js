// Partida online do lado de quem joga: a mesma interface e o mesmo state de match.js, com as decisões vindas de net/server.js.
// Quem atira vê o acerto na hora; vida, morte, dinheiro, C4 e placar só valem quando o servidor confirma. O dono da sala roda o servidor aqui dentro.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { EXTRAS, armored, carryMax, charge, refund, refusal } from '../economy.js';
import { createSpectator } from '../spectator.js';
import { SLOTS, createServer } from './server.js';
import { ACT, F, clean, isObject, num, own, pack3, packUp, readDown, r3, str, vec, weapon, seen } from './wire.js';

const M = CONFIG.modes.destruicao, PHASES = ['freeze', 'live', 'planted', 'over', 'end'], BOMB = ['carried', 'dropped', 'planted', 'defused', 'exploded'];
const SITE_HIGH = 1.7, HELLO = 2, PING = 1.5; // s entre pedidos de entrada sem resposta; s entre leituras de ping
const other = (side) => (side === 'tr' ? 'ct' : 'tr');
const slotOf = (id) => (id === 'c4' ? 'bomb' : SLOTS.find((s) => CONFIG.slots[s].includes(id)));
const sideOk = (s) => s === 'tr' || s === 'ct';

export function createOnline({ bus, world, player, weapons, characters, drops, input, camera, view = null, grenades = null, random = Math.random }) {
  const bomb = { state: 'carried', carrier: null, position: new THREE.Vector3(), site: null, left: 0 };
  const state = {
    side: 'tr', phase: 'end', time: 0, round: 0, score: { tr: 0, ct: 0 }, need: M.need, canBuy: false, winner: null, reason: null,
    bomb, action: null, hint: null, watching: null, me: { kills: 0, deaths: 0, assists: 0, teamKills: 0, ping: null },
    overtime: false, pistol: false, expelled: false, penalty: 0, money: 0, kit: false, vest: 0, helmet: false, given: { he: 0, flash: 0, smoke: 0 }, prices: M.prices, buy: { phase: 'closed', left: 0 },
    online: true, waiting: '', selfName: '', selfId: '', empty: 0, // empty: s até acabar por falta de adversário
  };
  let active = false, transport = null, server = null, self = null, members = [], owner = '', saved = null, off = [];
  let inbox = [], clock = 0, session = '', welcomed = false, helloIn = 0, needBag = false, down = false, playing = false; // playing: estou nesta rodada
  const rows = new Map(), chars = new Map(), slots = new Map(); // id → linha do placar; id → personagem; vaga → id
  let planter = null, tick = 0, roster = '';
  const action = { kind: '', who: null, progress: 0, time: 0 };
  let want = '', wantIn = 0, askIn = 0, buying = 0;
  let hitN = 0, shotN = 0, nadeN = 0, tagN = 0;
  const pending = new Map(); // golpes que o servidor ainda não respondeu: n → { c, d, t, dead }
  const acts = [];
  let poseIn = 0, flushIn = 0, pingIn = 0, poseAt = -9, stillFor = 0;
  const sent = { x: NaN, y: 0, z: 0, yaw: 0, pitch: 0, flags: 0, gun: '' };
  const stats = { bad: 0 };
  const v1 = new THREE.Vector3(), dir = new THREE.Vector3(), eye = new THREE.Vector3();
  let withBots = false, brains = null, crewIn = false, pickIn = 0; // completar com bots; cabeça deles (bots.js); os corpos acabaram de ser montados
  const crew = []; // só no dono: { id, c, acts, shots, hits, want, sent, poseAt }
  const spectator = createSpectator({ bus, world, player, characters, input, camera, view, state, rules: M });
  const ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const evTick = { position: bomb.position, left: 0 }, evAt = { position: bomb.position }, evKill = { killer: null, victim: null, weapon: '', head: false, part: '', how: 0, blast: false, assist: null };
  const evShot = { character: null, weapon: '', origin: new THREE.Vector3(), direction: dir, end: new THREE.Vector3(), hit: null, normal: ray.normal, surface: '', moving: false };

  const hosting = () => !!server;
  const who = (id) => (id && id === self?.id ? 'player' : chars.get(id) ?? null);
  const placeOf = (w) => (w === 'player' ? player.state.position : w.position);
  const fighting = () => state.phase === 'live' || state.phase === 'planted';

  // ---------- Fio ----------
  /** Ao servidor. O dono fala direto com ele. */
  function up(m, fast = false) { if (server) server.receive(self.id, m); else if (transport && owner) transport.send(owner, m, fast); }
  function openServer(from) {
    server = createServer({ world, random, bots: withBots, send(to, m, fast) {
      if (to === null || to === self.id) inbox.push([self.id, m]);
      if (to !== self.id) transport.send(to, m, fast);
    } });
    const again = from && server.restore(from);
    server.room(members); if (!again) server.start();
  }
  function hello() { helloIn = HELLO; up({ k: 'hi', s: session, knife: weapons.loadout?.knife ?? CONFIG.slots.knife[0] }); }

  function join({ transport: t, self: who0, members: list, owner: boss, map, opts }) {
    if (active) stop();
    active = true; transport = t; self = who0; members = list; owner = boss; saved = null; inbox = []; welcomed = down = playing = false; roster = ''; clock = 0;
    session = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
    rows.clear(); chars.clear(); slots.clear(); pending.clear(); acts.length = 0; buying = 0; hitN = shotN = nadeN = tagN = 0; poseIn = flushIn = pingIn = 0; want = '';
    withBots = !!opts?.bots; crew.length = 0; crewIn = false; brains?.clear(); if (withBots) brains?.setLevel(opts.bots);
    const mine = list.find((m) => m.id === self.id);
    Object.assign(state, { side: sideOk(mine?.side) ? mine.side : 'tr', phase: 'freeze', time: 0, round: 0, need: M.need, winner: null, reason: null, overtime: false, pistol: true, expelled: false, penalty: 0, money: M.money.start, waiting: '', selfId: self.id, selfName: clean(self.name, 24), empty: 0 });
    state.score.tr = state.score.ct = 0; Object.assign(state.me, { kills: 0, deaths: 0, assists: 0, teamKills: 0, ping: null });
    world.load?.(map in M.maps ? map : M.map);
    weapons.setInfinite(false); weapons.setDrops(netDrops); grenades?.setMode?.(M.grenades); grenades?.setNet?.(nades); player.setGear?.(null);
    characters.setRemote?.(strike); characters.load([]); characters.setXray?.(true);
    clear(); strip();
    weapons.setRules({ locked: true, use: true, buy: false, bomb: false, nades: M.grenades.carry, pay: buy, sell, shield: null });
    player.spawnAt(world.info.spawns[state.side][0]); player.setFrozen(true); weapons.setInventory({ knife: weapons.loadout?.knife });
    off = [
      transport.on('message', (from, m) => { if (inbox.length < 6000 && (server ? from !== self.id : from === owner)) inbox.push([from, m]); }),
      transport.on('state', onLink),
    ];
    transport.setAllowed?.((id) => members.some((m) => m.id === id)); transport.setPlayers?.(list.length);
    if (owner === self.id) openServer(null);
    if (server || transport.ready) hello();
  }
  /** Mudou quem está na sala ou quem é o dono. */
  function room({ members: list, owner: boss }) {
    if (!active) return;
    members = list; server?.room(list); transport.setPlayers?.(list.length);
    if (!boss || boss === owner) return;
    owner = boss; inbox = []; welcomed = false; transport.setHost?.(boss);
    if (boss === self.id) { openServer(saved); hello(); } else { server = null; state.waiting = 'host'; helloIn = 0.3; }
    freeze(); bus.emit('net', { kind: 'host', self: boss === self.id });
  }
  /** Parado no lugar enquanto não há dono. */
  function freeze() { stopAction(); player.setFrozen(true); weapons.setRules({ locked: true, buy: false }); closeShop(); }
  function onLink(e) {
    if (!active) return;
    if (e.up === null) { bus.emit('net', { kind: 'fail', text: e.text }); return; }
    if (server) { if (e.up === false && e.id) server.lost(e.id); return; }
    if (e.id && e.id !== owner) return;
    if (e.up) { welcomed = false; if (down) { down = false; bus.emit('net', { kind: 'back' }); } hello(); } else if (e.up === false && !down) { down = true; welcomed = false; state.waiting = 'host'; freeze(); bus.emit('net', { kind: 'lost', text: e.text ?? '' }); }
  }
  function stop() {
    if (!active) return;
    clear(); spectator.restart(); active = false;
    for (const f of off) f?.(); off = [];
    transport?.close(); transport = server = null; inbox = []; crew.length = 0; brains?.clear(); chars.clear(); rows.clear(); slots.clear();
    state.phase = 'end'; state.waiting = ''; state.money = 0; strip(); closeShop();
    weapons.setDrops(drops); weapons.setRules(); weapons.setInfinite(CONFIG.training.infinite);
    grenades?.setNet?.(null); grenades?.setMode?.(null); characters.setRemote?.(null); player.setFrozen(false); characters.setXray?.(false);
    world.load?.('treino'); characters.load(world.bots); player.reset(); weapons.reset();
  }
  function clear() {
    stopAction(); state.hint = null; spectator.reset(); state.winner = state.reason = null; planter = null; state.penalty = 0; pending.clear(); acts.length = 0; want = '';
    bomb.state = 'carried'; bomb.carrier = null; bomb.site = null; bomb.left = 0; tick = 0;
    weapons.clearSlot('bomb'); drops.reset(); grenades?.reset();
  }
  function strip() { state.vest = 0; state.helmet = state.kit = false; state.given.he = state.given.flash = state.given.smoke = 0; }

  // ---------- Estado que vem do servidor ----------
  const ALLOWED = new Set(['tr', 'ct']);
  function readRow(r) {
    if (!isObject(r) || !str(r.id, 80) || !ALLOWED.has(r.s) || num(r.n, 0, 255) === null) return null;
    const n = (k, top = 9999) => num(r[k], 0, top) ?? 0;
    return { id: r.id, slot: r.n, name: clean(r.nm, 24) || 'Jogador', side: r.s, on: r.on === true, in: r.in === true, alive: r.al === true, hp: n('hp', 100), money: n('m', 1e5), vest: n('v', 100), helmet: r.h === true, kit: r.kt === true, kills: n('K'), deaths: n('D'), assists: n('A'), teamKills: n('T'), ping: num(r.pg, 0, 9999), bot: r.bt === 1 };
  }
  const half = () => Math.min((transport?.rtt(owner) ?? 0) / 2000, 0.3); // o estado saiu de lá há meio ping
  /** Relógio, placar, C4 e linhas. Não troca de rodada nem mexe em corpos. */
  function apply(m) {
    if (Array.isArray(m.pl)) { // o aviso curto só traz quem mudou
      if (m.all !== false) { rows.clear(); slots.clear(); }
      for (const r of m.pl.slice(0, 16)) { const q = readRow(r); if (q) { rows.set(q.id, q); slots.set(q.slot, q.id); } }
    }
    const late = server ? 0 : half();
    if (!state.expelled && PHASES.includes(m.ph)) state.phase = m.ph;
    const t = num(m.tm, 0, 1000); if (t !== null) state.time = Math.max(0, t - (m.wait ? 0 : late));
    state.round = num(m.rd, 0, 99) ?? state.round; state.need = num(m.nd, 1, 99) ?? state.need; state.overtime = m.ot === true; state.pistol = m.ps === true;
    state.score.tr = num(m.sc?.tr, 0, 99) ?? 0; state.score.ct = num(m.sc?.ct, 0, 99) ?? 0;
    state.winner = sideOk(m.w) ? m.w : null; state.reason = str(m.r, 10); state.empty = num(m.wait, 0, 120) ?? 0;
    const me = rows.get(self.id);
    if (me) {
      state.side = me.side; Object.assign(state.me, { kills: me.kills, deaths: me.deaths, assists: me.assists, teamKills: me.teamKills });
      if (!buying) { state.money = me.money; if (me.alive) { state.vest = me.vest; state.helmet = me.helmet; state.kit = me.kit; } }
    }
    if (Array.isArray(m.gl)) for (const i of m.gl.slice(0, 200)) world.breakPane?.(i, { quiet: true, remote: true }); // entrou no meio, ou o aviso se perdeu
    for (const [id, c] of chars) { const r = rows.get(id); if (r) { Object.assign(c, { kills: r.kills, deaths: r.deaths, assists: r.assists, money: r.money, ping: r.ping, side: r.side, helmet: r.helmet, kit: r.kit }); if (!waitingFor(c)) c.vest = r.vest; } }
    const b = m.b; if (isObject(b) && BOMB.includes(b.st)) {
      bomb.state = b.st; bomb.carrier = b.st === 'carried' ? who(b.c) : null; bomb.site = b.s === 'A' || b.s === 'B' ? b.s : null;
      bomb.left = Math.max(0, (num(b.l, 0, 100) ?? 0) - late); planter = who(b.by);
      if (b.st === 'planted' && vec(b.p) && !drops.bomb.planted) { bomb.position.set(...b.p); drops.plant(bomb.position, num(b.y) ?? 0); }
    }
    shop(num(m.bl, -1000, 100) ?? 0);
  }
  /** Mensagem perdida (só acontece no transporte sem garantia): o estado do servidor corrige vida e morte. */
  function heal() {
    const me = rows.get(self.id);
    if (playing && me && state.phase !== 'freeze') {
      if (!me.in || !me.alive) { if (player.state.alive) { player.damage(9999, { by: null }); gone(null, ''); } } else if (player.state.alive) player.state.health = me.hp;
    }
    for (const [id, c] of chars) {
      const r = rows.get(id); if (!r || !c.alive) continue;
      if (!r.in) hide(c); else if (!r.alive && state.phase !== 'freeze') characters.damage(c, 1, { sure: true, quiet: true, health: 0, by: null }); else if (!waitingFor(c)) c.health = r.hp;
    }
  }
  const waitingFor = (c) => { for (const p of pending.values()) if (p.c === c) return true; return false; };
  function shop(left) {
    const b = state.buy;
    if (state.phase === 'freeze') { b.phase = 'open'; b.left = state.time; } else if (fighting() && left > 0) { b.phase = 'late'; b.left = left; } else { closeShop(); return; }
    openIf();
  }
  function openIf() { const can = state.buy.phase !== 'closed' && playing && player.state.alive; if (can !== state.canBuy) { state.canBuy = can; weapons.setRules({ buy: can }); } }
  function closeShop() { state.buy.phase = 'closed'; state.buy.left = 0; if (state.canBuy) weapons.setRules({ buy: false }); state.canBuy = false; }

  // ---------- Corpos ----------
  function hide(c) { c.alive = false; c.state = 'gone'; c.time = 99; c.body.active = false; c.onGround = true; c.rig.root.visible = false; if (state.watching === c) state.watching = null; }
  /** Monta quem está na partida a partir das linhas e de onde cada um nasce (ou está). */
  function cast(where) {
    const at = new Map(); for (const w of (Array.isArray(where) ? where : []).slice(0, 16)) if (isObject(w) && str(w.id, 80) && vec(w.p)) at.set(w.id, w);
    const list = [...rows.values()].filter((r) => r.id !== self.id), sign = list.map((r) => `${r.id}${r.side === state.side}`).join();
    if (sign !== roster || characters.list.length !== list.length) {
      roster = sign; chars.clear();
      characters.load(list.map((r) => { const w = at.get(r.id), p = w?.p ?? [0, 0, 0], here = !!server && r.bot; return { id: r.id, net: !here, held: here, brain: true, name: r.name, side: r.side, team: r.side === state.side ? 'ally' : 'enemy', position: v1.set(...p).clone(), yaw: num(w?.yaw) ?? 0, weapon: M.start[r.side] }; }));
      list.forEach((r, i) => { if (characters.list[i]) chars.set(r.id, characters.list[i]); });
      crew.length = 0;
      for (const r of list) { const c = chars.get(r.id); if (!c) continue; c.bot = r.bot; if (server && r.bot) crew.push(c.crew = { id: r.id, c, acts: [], shots: 0, hits: 0, want: '', sent: { x: NaN }, poseAt: -9 }); }
    }
    for (const r of list) {
      const c = chars.get(r.id), w = at.get(r.id); if (!c) continue;
      Object.assign(c, { side: r.side, name: r.name, kills: r.kills, deaths: r.deaths, assists: r.assists, money: r.money, ping: r.ping, vest: r.vest, helmet: r.helmet, kit: r.kit });
      if (w && w.alive !== false) { characters.revive(c, v1.set(...w.p), num(w.yaw) ?? 0); c.weapon = M.start[r.side]; c.health = r.hp || 100; } else hide(c);
    }
    crewIn = crew.length > 0;
    return at.get(self.id);
  }
  function spawn(w) {
    state.bought = {};
    playing = !!w && w.alive !== false; needBag = true;
    const s = world.info.spawns[state.side][0];
    player.spawnAt(playing ? { x: w.p[0], y: w.p[1], z: w.p[2], yaw: num(w.yaw) ?? 0 } : s);
    player.setFrozen(state.phase === 'freeze'); buying = 0;
    weapons.setRules({ locked: !playing || !fighting(), use: true, buy: false, bomb: state.side === 'tr', nades: M.grenades.carry, pay: buy, sell, shield: null }); state.canBuy = false;
    if (!playing) { player.state.alive = false; player.state.health = 0; strip(); weapons.setInventory({}); }
    state.waiting = playing ? '' : 'spectate'; sent.x = NaN; openIf();
  }

  // ---------- Mensagens do servidor ----------
  let joining = null; // quem entrou na preparação e ainda não tem linha no placar
  const picked = new Map(); // itens que peguei: número → arma, até o servidor recusar
  const ON = {
    hi(m) {
      const same = playing && player.state.alive && num(m.rd) === state.round && m.where?.some?.((w) => w?.id === self.id && w.alive);
      const ended = state.phase === 'end'; welcomed = true; state.waiting = '';
      if (same) { apply(m); weapons.setRules({ locked: !fighting() }); player.setFrozen(state.phase === 'freeze'); openIf(); return; }
      world.mendGlass?.(); clear(); roster = ''; apply(m); const w = cast(m.where); spawn(w); apply(m); // de novo: agora os personagens existem
      if (Array.isArray(m.items)) for (const it of m.items.slice(0, 30)) lay(it);
      if (isObject(m.a)) ON.act({ ...m.a, spent: m.a.s });
      if (state.phase === 'freeze') bus.emit('roundStart', { round: state.round });
      if (state.phase === 'end') { if (!ended) ON.end(m); else { player.setFrozen(true); weapons.setRules({ locked: true }); } }
    },
    round(m) {
      world.mendGlass?.(); const side = state.side; state.watching = null; clear(); apply(m); const w = cast(m.where); apply(m); spawn(w); shop(0);
      if (m.swap === true && side !== state.side) bus.emit('sideSwap', { side: state.side });
      bus.emit('roundStart', { round: state.round });
    },
    join(m) { // entrou na preparação
      if (m.id === self.id || !vec(m.p) || state.phase !== 'freeze') return;
      let c = chars.get(m.id);
      if (!c) { const where = [...chars].filter(([, q]) => q.alive).map(([id, q]) => ({ id, p: pack3(q.position), yaw: q.yaw })); where.push(m); joining = where; return; } // a linha dele vem no próximo estado
      characters.revive(c, v1.set(...m.p), num(m.yaw) ?? 0);
    },
    live(m) {
      apply(m); state.penalty = playing ? num(own(m.pen ?? {}, self.id), 0, 60) ?? 0 : 0;
      player.setFrozen(state.penalty > 0); weapons.setRules({ locked: !playing }); openIf();
      bus.emit('roundLive', { penalty: state.penalty });
    },
    over(m) { stopAction(); apply(m); closeShop(); bus.emit('roundEnd', { winner: state.winner, reason: state.reason, won: state.winner === state.side }); },
    end(m) {
      if (state.expelled) return;
      clear(); apply(m); state.phase = 'end'; state.time = 0; closeShop(); player.setFrozen(true); weapons.setRules({ locked: true });
      bus.emit('matchEnd', { won: state.winner === state.side, reason: state.reason, score: state.score });
    },
    ot() { state.overtime = true; bus.emit('overtime'); },
    s(m) {
      apply(m);
      if (joining && joining.every((w) => w.id === self.id || rows.has(w.id))) { const w = joining; joining = null; if (state.phase === 'freeze') { cast(w); apply(m); } }
      heal();
    },
    save(m) { if (isObject(m.d)) saved = m.d; },
    bag(m) {
      if (!isObject(m.inv)) return;
      const inv = {}; for (const s of SLOTS) inv[s] = CONFIG.slots[s].includes(m.inv[s]) ? m.inv[s] : null;
      inv.count = {}; for (const id in state.given) inv.count[id] = num(m.n?.[id], 0, 9) ?? 1;
      buying = 0; gear(m);
      if (needBag) { needBag = false; if (playing) weapons.setInventory(inv); }
      if (playing && m.inv.bomb === 'c4' && !weapons.state.owned.bomb) weapons.give('c4');
    },
    buy(m) {
      buying = Math.max(0, buying - 1);
      if (!m.why) { if (!buying) gear(m); return; }
      const id = str(m.id, 20), slot = id && slotOf(id), b = isObject(m.bag) ? m.bag : null; if (!b) return;
      gear(b);
      if (slot && carryMax(id)) weapons.setCount(id, num(b.n?.[id], 0, 9) ?? 0);
      else if (slot && m.sold && b.inv?.[slot] === id && weapons.state.owned[slot] !== id) weapons.give(id); // a devolução não valeu: a arma volta
      else if (slot && weapons.state.owned[slot] === id && b.inv?.[slot] !== id) { weapons.clearSlot(slot); if (CONFIG.slots[slot].includes(b.inv?.[slot])) weapons.give(b.inv[slot]); }
      bus.emit('noBuy', { reason: ['time', 'side', 'pistol', 'have', 'money', 'sell', 'used'].includes(m.why) ? m.why : 'time', id });
    },
    hurt: onHurt,
    no(m) { const p = pending.get(m.n); if (!p) return; pending.delete(m.n); if (p.c.alive) p.c.health = Math.min(100, p.c.health + p.d); },
    left(m) { const c = chars.get(m.id); if (c) hide(c); else if (m.id === self.id && player.state.alive) { playing = false; player.state.alive = false; player.state.health = 0; weapons.setInventory({}); } },
    item: lay,
    gone(m) { for (const it of drops.items) if (it.live && ((m.u && it.uid === m.u) || (m.t && it.tag === m.t && !it.uid))) drops.remove(it); },
    pick(m) {
      const w = who(m.by), it = drops.items.find((i) => i.live && i.uid === m.u && i.uid);
      if (it) { if (w && w !== 'player') drops.take(it, w); else drops.remove(it); }
      if (m.id === 'c4') { bomb.state = 'carried'; bomb.carrier = w; bus.emit('bombPick', { who: w }); }
    },
    nopick(m) { // outro chegou antes, ou não podia
      const id = picked.get(m.u), slot = id && slotOf(id); picked.delete(m.u);
      if (slot && carryMax(id)) weapons.setCount(id, num(m.bag?.n?.[id], 0, 9) ?? 0);
      else if (slot && weapons.state.owned[slot] === id && m.bag?.inv?.[slot] !== id) weapons.clearSlot(slot);
    },
    nade(m) {
      const w = who(m.by), id = carryMax(m.id) ? m.id : null; if (w === 'player' || !w || !id || !vec(m.o) || !vec(m.d, 1.01) || !vec(m.v, 25)) return;
      grenades?.throwOne(id, eye.set(...m.o), dir.set(...m.d), m.l === 1 ? 'long' : 'short', w, v1.set(...m.v));
      w.net.shot = 0.4;
    },
    glass(m) { if (m.r === state.round) world.breakPane?.(m.i, { point: vec(m.p) ? eye.set(...m.p) : null, direction: vec(m.d, 1.01) ? dir.set(...m.d) : null, remote: true }); },
    act(m) {
      const w = who(m.id); if (!w || (m.a !== 'plant' && m.a !== 'defuse') || !num(m.t, 0.5, 30)) return;
      action.who = w; action.kind = m.a; action.time = m.t; action.progress = Math.min((num(m.spent, 0, 30) ?? 0) / m.t, 1); state.action = action;
      if (w === 'player') weapons.setRules({ locked: true });
      if (m.a === 'plant') bus.emit('plantStart', { who: w, site: world.siteAt?.(placeOf(w).x, placeOf(w).z) ?? null }); else bus.emit('defuseStart', { who: w, time: m.t });
    },
    stop() { const mine = action.who === 'player'; stopAction(); if (mine) { want = ''; wantIn = 0.1; } },
    planted(m) {
      const w = who(m.id); stopAction(true); drops.remove(drops.bomb); apply(m); tick = 0;
      if (w === 'player') weapons.clearSlot('bomb');
      bus.emit('planted', { who: w ?? null, site: bomb.site, position: bomb.position });
    },
    defused(m) { stopAction(true); bomb.state = 'defused'; bus.emit('defused', { who: who(m.id) ?? 'player' }); },
    boom(m) { if (vec(m.p)) bomb.position.set(...m.p); stopAction(); bomb.state = 'exploded'; bomb.left = 0; drops.remove(drops.bomb); bus.emit('bombExplode', evAt); },
    chat(m) { const r = rows.get(m.id), text = clean(typeof m.x === 'string' ? m.x.slice(0, 400) : '', 120); if (r && text && r.id !== self.id) bus.emit('chatIn', { name: r.name, text, team: m.t === 1, side: r.side }); },
    tk(m) { bus.emit('teamKill', { count: num(m.n, 1, 9) ?? 1, time: num(m.t, 0, 60) ?? 5 }); },
    kick() {
      if (state.expelled) return;
      clear(); state.expelled = true; state.phase = 'end'; state.time = 0; state.winner = other(state.side); playing = false; closeShop(); player.setFrozen(true); weapons.setRules({ locked: true, buy: false });
      bus.emit('matchEnd', { won: false, expelled: true, score: state.score });
    },
  };
  function gear(m) { state.money = num(m.m, 0, 1e5) ?? state.money; state.vest = num(m.v, 0, 100) ?? 0; state.helmet = m.h === true; state.kit = m.kt === true; if (isObject(m.given)) for (const id in state.given) state.given[id] = num(m.given[id], 0, 9) ?? 0; }

  function onHurt(m) {
    const v = who(m.v), by = m.by === null ? null : who(m.by), d = num(m.d, 0, 1000), hp = num(m.hp, 0, 100), gun = weapon(m.w) ? m.w : '', part = str(m.p, 8) ?? 'torso'; if (!v || d === null || hp === null) return;
    const n = v1.set(...(vec(m.dir, 1.01) ?? [0, 0, 0])).clone(), dead = m.x === 1, blast = num(m.bl, 0, 100) ?? 0, way = { part, how: num(m.h, 0, 7) ?? 0, blast: blast > 0 || gun === 'c4', assist: who(m.as) };
    const p = by === 'player' ? pending.get(m.n) : null; if (p) pending.delete(m.n);
    bus.emit('wound', { victim: v, by, part, amount: d, weapon: gun, blast: way.blast });
    if (v === 'player') {
      if (!player.state.alive) return;
      state.vest = num(m.vs, 0, 100) ?? 0;
      if (d > 0) { player.state.health = dead ? d : hp + d; player.damage(d, { by, part, weapon: gun, helmet: state.helmet, direction: n.lengthSq() ? n : undefined }); }
      player.state.health = hp;
      if (dead) gone(by, gun, way);
      return;
    }
    if (!v.alive) return;
    v.vest = num(m.vs, 0, 100) ?? 0;
    // Já mostrado na hora do tiro: agora só o corpo. Se a morte veio de surpresa (outro também acertou), o aviso de morte sai agora.
    if (d > 0 || dead) characters.damage(v, Math.max(d, 0.01), { sure: true, health: dead ? 0 : hp, by, part, weapon: gun, direction: n.lengthSq() ? n : undefined, blast: blast > 0, distance: blast, quiet: !!p && (!dead || p.dead), shot: p?.shot });
    for (const q of pending.values()) if (q.c === v && v.alive) v.health = Math.max(0.01, v.health - q.d);
    if (dead) tell(by, v, gun, way);
    if (dead && p?.dead && v.team !== 'ally') bus.emit('killSure', { character: v, part, blast: way.blast, shot: p.shot }); // só agora a kill é minha: um amigo podia ter chegado antes
  }
  function tell(killer, victim, gun, way = {}) { evKill.killer = killer; evKill.victim = victim; evKill.weapon = gun; evKill.part = way.part ?? ''; evKill.head = way.part === 'head'; evKill.how = way.how ?? 0; evKill.blast = !!way.blast; evKill.assist = way.assist ?? null; bus.emit('kill', evKill); }
  /** Eu morri. */
  function gone(by, gun, way) {
    stopAction(); weapons.die(); weapons.setRules({ locked: true, buy: false }); strip(); state.canBuy = false; state.hint = null; spectator.fell(); want = '';
    tell(by, 'player', gun, way);
  }

  // ---------- O que eu faço ----------
  /** Golpe local em outra pessoa: mostra agora, com o colete dele na conta, e pede ao servidor. Devolve se mataria. */
  function strike(c, amount, info) {
    if (info.by?.crew) return botHit(info.by, c.id, amount, info);
    if (!playing || !welcomed || !fighting() && state.phase !== 'over') return false;
    const n = ++hitN, a = armored(info.weapon, info.part, amount, c), dead = c.health > 0.01 && c.health - a.damage <= 0;
    c.vest = a.vest; c.health = Math.max(0.01, c.health - a.damage); // 0.01: morrer, só com o servidor
    pending.set(n, { c, d: a.damage, t: clock, dead, shot: info.shot });
    up({ k: 'hit', n, s: shotN, v: c.id, w: info.weapon, a: Math.round(amount), p: info.part, d: r3(info.distance ?? 0), ...(info.how ? { h: info.how } : {}) });
    characters.announce(c, a.damage, { ...info, waiting: dead }, dead);
    return dead;
  }
  // ---------- Bots da sala: moram no jogo do dono e falam com o servidor como qualquer pessoa ----------
  function botHit(c, victim, amount, info) {
    const b = c.crew;
    if (server && crew.includes(b)) server.receive(b.id, { k: 'hit', n: ++b.hits, s: b.shots, v: victim, w: info.weapon, a: Math.round(amount), p: info.part, d: r3(info.distance ?? 0), ...(info.how ? { h: info.how } : {}) });
    return false;
  }
  const botAct = (c, kind, gun, at) => { if (active && c?.crew && c.crew.acts.length < 6) c.crew.acts.push({ kind, gun, x: at.x, y: at.y, z: at.z }); };
  bus.on('botShot', (e) => { const b = active && e.character?.crew; if (!b) return; b.shots++; botAct(e.character, e.hit === 'world' ? ACT.world : e.hit ? ACT.body : ACT.miss, e.weapon, e.end); });
  bus.on('botReload', (e) => botAct(e.character, ACT.reload, e.weapon, e.character?.position));
  /** Pedidos dos bots neste quadro: plantar, desarmar e pegar a C4 do chão. */
  function driveBots(dt) {
    if (crewIn) { // corpos novos ou rodada nova: a arma que cada um comprou, e a cabeça recomeça
      crewIn = false; for (const b of crew) { const inv = server.person(b.id)?.inv; if (inv) b.c.weapon = inv.primary ?? inv.pistol ?? b.c.weapon; b.want = ''; b.acts.length = 0; b.sent.x = NaN; }
      brains?.reset();
    }
    const loose = bomb.state === 'dropped' && fighting() && drops.bomb.live && drops.bomb.uid && (pickIn -= dt) <= 0;
    for (const b of crew) {
      const p = server.person(b.id); if (!p) continue;
      if (p.want !== b.want) server.receive(b.id, { k: 'use', a: b.want }); b.want = '';
      if (loose && pickIn <= 0 && b.c.alive && b.c.side === 'tr' && Math.hypot(b.c.position.x - drops.bomb.position.x, b.c.position.z - drops.bomb.position.z) < 1 && Math.abs(b.c.position.y - drops.bomb.position.y) < 1.5) { pickIn = 0.3; server.receive(b.id, { k: 'pick', u: drops.bomb.uid }); }
    }
  }
  function poseBots() {
    for (const b of crew) {
      const c = b.c, p = c.position, s = b.sent; if (!c.alive || crewIn) continue;
      const flags = (c.crouching ? F.crouch : 0) | (c.onGround ? F.ground : 0) | (c.drive.aim > 0.5 ? F.aim : 0) | (c.drive.scope ? F.scope : 0) | F.alive, pitch = c.move.pitch || 0;
      if (!b.acts.length && clock - b.poseAt < 1 && flags === s.flags && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 0.004 && Math.abs(c.yaw - s.yaw) < 0.002 && Math.abs(pitch - s.pitch) < 0.01) continue;
      b.poseAt = clock; Object.assign(s, { x: p.x, y: p.y, z: p.z, yaw: c.yaw, pitch, flags, gun: c.weapon });
      server.receive(b.id, packUp(state.round & 255, { ...s, time: Math.round(clock * 1000) & 0xffff, acts: b.acts.length ? b.acts.splice(0) : null }));
    }
  }

  const act = (kind, gun, at) => { if (active && playing && acts.length < 6) acts.push({ kind, gun, x: at.x, y: at.y, z: at.z }); };
  bus.on('shot', (e) => { if (!active) return; shotN++; act(e.hit === 'world' ? ACT.world : e.hit ? ACT.body : ACT.miss, e.weapon, e.end); });
  bus.on('swing', (e) => { if (!active) return; shotN++; act(e.heavy ? ACT.heavy : ACT.quick, e.weapon, player.state.position); });
  bus.on('glassBreak', (e) => { if (active && welcomed && !e.remote) up({ k: 'glass', r: state.round, i: e.id, p: pack3(e.point), d: pack3(e.direction) }); });
  bus.on('reload', (e) => { if (active && e.phase === 'start') act(ACT.reload, e.weapon, player.state.position); });
  bus.on('chat', (e) => { if (active && typeof e.text === 'string') chat(e.text, e.team); });
  const chat = (text, team) => up({ k: 'chat', x: clean(text, 120), t: team ? 1 : 0 });
  const nades = {
    thrown(id, o, d, kind, v) { const g = ++nadeN; up({ k: 'nade', id, g, o: pack3(o), d: pack3(d), v: pack3(v), l: kind === 'long' ? 1 : 0 }); return g; },
    boom(g, at) { up({ k: 'boom', g, p: pack3(at) }); },
  };
  /** Compra conferida aqui com as mesmas contas e confirmada pelo servidor. '' = feita; senão, o motivo. */
  function buy(id, gift = false) {
    if (!active || !state.canBuy || !player.state.alive) return 'time';
    if (!EXTRAS.includes(id) && !SLOTS.some((s) => CONFIG.slots[s].includes(id))) return 'have';
    if (CONFIG.slots.knife.includes(id)) return '';
    const why = refusal(id, state, state.pistol); if (why) return why;
    charge(state, id, gift);
    buying++; up(gift ? { k: 'buy', id, x: 1 } : { k: 'buy', id });
    if (id === 'kit') bus.emit('kit', { who: 'player' });
    return '';
  }
  /** Devolve uma compra desta rodada; o servidor confirma. */
  function sell(id) {
    if (!active || !state.canBuy || !player.state.alive) return 'time';
    const why = refund(state, id); if (why) return why;
    buying++; up({ k: 'sell', id }); return '';
  }
  function buyKit() { const reason = buy('kit'); if (reason) bus.emit('noBuy', { reason, id: 'kit' }); return !reason; }

  // ---------- Itens no chão ----------
  /** O que weapons.js enxerga no lugar de drops: soltar e pegar passam pelo servidor. */
  const netDrops = {
    ...drops,
    spawn(id, at, vel, load) {
      const p = pack3(at), v = pack3(vel ?? { x: 0, y: 0, z: 0 }), it = drops.spawn(id, eye.set(...p), v1.set(...v), load);
      it.uid = 0; it.tag = ++tagN;
      up({ k: 'drop', id, m: Number.isFinite(load?.mag) ? load.mag : 1, r: Number.isFinite(load?.reserve) ? load.reserve : 0, p, v, t: it.tag, ...(load?.gift ? { x: 1 } : {}) });
      return it;
    },
    nearest: (at, reach, test) => drops.nearest(at, reach, (it) => !!it.uid && (!test || test(it))),
    take(it, by) { const u = it.uid, ok = drops.take(it, by); if (ok && by === 'player') { picked.set(u, it.id); if (picked.size > 40) picked.delete(picked.keys().next().value); up({ k: 'pick', u }); } return ok; },
  };
  function lay(m) {
    if (!isObject(m) || !weapon(m.id) || !slotOf(m.id) || !vec(m.p) || !vec(m.v, 25) || !num(m.u, 1, 1e9)) return;
    let it = m.by === self.id && m.t ? drops.items.find((i) => i.live && i.tag === m.t && !i.uid) : null;
    if (!it) { const cfg = CONFIG.weapons[m.id], n = (v, top) => (Number.isFinite(top) ? Math.min(num(v, 0, 1e4) ?? 0, top) : top); it = drops.spawn(m.id, eye.set(...m.p), v1.set(...m.v), { mag: n(m.m, cfg.mag ?? 1), reserve: n(m.r, cfg.reserve ?? 0) }); it.tag = 0; }
    it.uid = m.u;
    if (m.id === 'c4') { if (action.kind === 'plant') stopAction(); bomb.state = 'dropped'; bomb.carrier = null; bomb.position.copy(it.position); bus.emit('bombDrop', evAt); }
  }

  // ---------- C4 ----------
  function siteFor(p) { const s = world.siteAt?.(p.x, p.z) ?? null; return s && Math.abs(p.y - (world.info?.sites?.[s]?.y ?? 0)) < SITE_HIGH ? s : null; }
  function can(kind) { // o servidor confere de novo; aqui é só para o aviso na tela e para não pedir à toa
    if (!playing || !player.state.alive || !player.state.onGround) return false;
    const p = player.state.position;
    if (kind === 'plant') return state.phase === 'live' && bomb.state === 'carried' && bomb.carrier === 'player' && !!siteFor(p);
    if (state.phase !== 'planted' || state.side !== 'ct') return false;
    const b = bomb.position, d = Math.hypot(p.x - b.x, p.z - b.z); if (d > M.defuseReach || Math.abs(p.y - b.y) > 1.4) return false;
    if (d < 0.5) return true;
    eye.set(p.x, p.y + 1.1, p.z); dir.set(b.x, b.y + 0.12, b.z).sub(eye); const l = dir.length();
    return !world.raycast(eye, dir.multiplyScalar(1 / l), l - 0.12, ray, true);
  }
  function stopAction(done = false) {
    if (!state.action) return;
    const { who: w, kind } = action; state.action = null;
    if (w === 'player') { if (!done && kind === 'plant') weapons.plant(null); weapons.setRules({ locked: state.phase === 'freeze' || state.phase === 'end' || !player.state.alive }); }
    if (!done) bus.emit(kind === 'plant' ? 'plantStop' : 'defuseStop', { who: w });
  }
  function ask(dt) {
    askIn -= dt;
    const mine = state.action && action.who === 'player', kind = state.phase === 'planted' ? 'defuse' : 'plant';
    const now = player.state.alive && fighting() && (input.isDown('use') || asked === kind) && (mine || (!state.action && can(kind))) ? kind : ''; asked = '';
    if ((wantIn -= dt) > 0 || now === want || (now && askIn > 0)) return;
    want = now; askIn = 0.2; up({ k: 'use', a: now });
  }
  let asked = '';
  function hold(w, kind) { if (active && w?.crew) { w.crew.want = kind; return true; } if (!active || w !== 'player' || !fighting()) return false; asked = kind; return can(kind); }
  function beep(dt) { tick -= dt; if (tick > 0) return; evTick.left = bomb.left; bus.emit('bombTick', evTick); tick = Math.max(tick, -0.05) + 0.1 + 0.9 * Math.min(1, bomb.left / M.bomb); }

  // ---------- Posições ----------
  function sendPose() {
    const p = player.state, w = weapons.state, flags = (p.crouch > 0.5 ? F.crouch : 0) | (p.onGround ? F.ground : 0) | (w.ads > 0.3 || w.shotAge < 0.6 ? F.aim : 0) | seen(p, w) | F.alive;
    const yaw = p.yaw, same = Math.abs(p.position.x - sent.x) < 0.004 && Math.abs(p.position.y - sent.y) < 0.004 && Math.abs(p.position.z - sent.z) < 0.004 && Math.abs(yaw - sent.yaw) < 0.002 && Math.abs(p.pitch - sent.pitch) < 0.01 && flags === sent.flags && w.id === sent.gun && !acts.length;
    stillFor = same ? stillFor + 1 : 0;
    if (stillFor > 1 && clock - poseAt < 1) return; // parado: só um sinal de vida por segundo
    poseAt = clock; Object.assign(sent, { x: p.position.x, y: p.position.y, z: p.position.z, yaw, pitch: p.pitch, flags, gun: w.id });
    up(packUp(state.round & 255, { ...sent, time: Math.round(clock * 1000) & 0xffff, acts: acts.length ? acts.splice(0) : null }), true);
  }
  function onPoses(b) {
    const m = readDown(b); if (!m || m.round !== (state.round & 255)) return;
    for (const { slot, pose } of m.list) {
      const c = chars.get(slots.get(slot)); if (!c?.alive || !c.net) continue;
      characters.pose(c, pose); if (pose.gun !== 'none') c.weapon = pose.gun;
      if (pose.acts) for (const a of pose.acts) showAct(c, a);
    }
  }
  function showAct(c, a) {
    if (a.kind === ACT.reload) { bus.emit('botReload', { character: c, weapon: a.gun }); return; }
    c.net.shot = 0.6;
    if (a.kind > ACT.body || weapon(a.gun).kind !== 'gun') return;
    characters.muzzle(c, evShot.origin); evShot.end.set(a.x, a.y, a.z); evShot.character = c; evShot.weapon = a.gun; evShot.moving = c.gait !== 'idle';
    dir.subVectors(evShot.end, evShot.origin); const l = dir.length(); if (l < 1e-3) return; dir.multiplyScalar(1 / l);
    evShot.hit = a.kind === ACT.body ? 'character' : null; evShot.surface = '';
    if (a.kind === ACT.world && world.raycast(eye.copy(evShot.end).addScaledVector(dir, -0.4), dir, 0.8, ray)) { evShot.hit = 'world'; evShot.surface = ray.surface; } // material e lado da parede: calculados aqui, não viajam
    bus.emit('botShot', evShot);
  }

  // ---------- Quadro ----------
  /** Entrega o que chegou. Um pacote ruim é contado e jogado fora. */
  function drain() {
    for (let i = 0; i < inbox.length && active; i++) {
      const [from, m] = inbox[i];
      try {
        if (server && from !== self.id) { server.receive(from, m); continue; }
        if (m instanceof Uint8Array) { if (welcomed) onPoses(m); continue; }
        if (!isObject(m)) { stats.bad++; continue; }
        if (!welcomed && m.k !== 'hi' && m.k !== 'save' && m.k !== 'kick') continue;
        own(ON, m.k)?.(m);
      } catch (e) { if (++stats.bad <= 3) console.warn('Rede: mensagem ignorada', e); }
    }
    inbox.length = 0;
  }
  function update(dt) {
    if (!active) return;
    clock += dt;
    drain(); if (!active) return;
    if (server) { driveBots(dt); server.update(dt); }
    drain(); if (!active) return;
    if (!welcomed && !down && (helloIn -= dt) <= 0) hello();
    if ((pingIn -= dt) <= 0) {
      pingIn = PING; state.me.ping = server ? 0 : transport.rtt(owner);
      if (server) { server.ping(self.id, 0); for (const m of members) if (m.id !== self.id) server.ping(m.id, transport.rtt(m.id)); }
    }
    for (const [n, p] of pending) if (clock - p.t > 2) { pending.delete(n); if (p.c.alive) p.c.health = Math.min(100, p.c.health + p.d); }
    if (welcomed && !down) advance(dt);
    if (playing && player.state.alive && welcomed && state.phase !== 'end' && (poseIn -= dt) <= 0) { poseIn = Math.max(poseIn + 1 / transport.rate, 0); sendPose(); }
    if (server && (flushIn -= dt) <= 0) { flushIn = Math.max(flushIn + 1 / transport.rate, 0); poseBots(); server.flush(); }
    transport.tick?.(dt);
    const mine = state.action && action.who === 'player';
    state.hint = !fighting() || state.action ? null : can('plant') ? 'plant' : can('defuse') ? 'defuse' : null;
    weapons.setRules(state.hint || mine ? NO_USE : USE);
    spectator.update(dt, playing);
  }
  const USE = { use: true }, NO_USE = { use: false };
  function advance(dt) {
    if (bomb.state === 'carried' && bomb.carrier) bomb.position.copy(placeOf(bomb.carrier)); else if (bomb.state === 'dropped') bomb.position.copy(drops.bomb.position);
    if (state.phase === 'end') return;
    if (!(state.phase === 'freeze' && state.empty)) state.time = Math.max(0, state.time - dt);
    if (state.phase === 'freeze') state.buy.left = state.time; else if (state.buy.phase === 'late' && (state.buy.left -= dt) <= 0) closeShop();
    openIf();
    if (state.penalty > 0 && (state.penalty -= dt) <= 0) { state.penalty = 0; if (fighting()) player.setFrozen(false); }
    if (bomb.state === 'planted' && bomb.left > 0) { bomb.left = Math.max(0, bomb.left - dt); if (bomb.left > 0) beep(dt); }
    ask(dt);
    if (state.action) { action.progress = Math.min(1, action.progress + dt / action.time); if (action.who === 'player' && action.kind === 'plant') weapons.plant(action.progress); }
  }

  const defuseTime = (w) => ((w === 'player' ? state.kit : w?.kit) ? M.defuseKit : M.defuse);
  return {
    /** Cabeça dos bots da sala, e o tiro deles em mim. */
    setBrains(b) { brains = b; }, hurtMe(amount, info) { if (info.by?.crew) botHit(info.by, self.id, amount, info); }, get withBots() { return withBots; },
    state, start() {}, stop, update, watch: spectator.show, hold, buy, buyKit, defuseTime, join, room, chat, stats,
    /** O dono encerra; só ele tem o servidor. */
    get server() { return server; }, get hosting() { return hosting(); }, get transport() { return transport; }, get owner() { return owner; }, person: (id) => chars.get(id),
    /** O servidor já respondeu a esta ligação? */
    get linked() { return welcomed; }, get active() { return active; }, get buyLeft() { return state.buy.left; }, get planter() { return planter; },
  };
}
