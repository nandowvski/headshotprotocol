// Conta, amigos e conversa com o Supabase. Sem tela: quem desenha é src/lobby.js. Nada vai à rede antes de alguém entrar.
import { createClient } from '@supabase/supabase-js';

export const URL_BASE = 'https://gjmkhgwgczbnsuqwyifc.supabase.co';
const PUBLIC_KEY = 'sb_publishable_MDvr6AYpQLFmghUhmw961Q_tnbyEwe-';
const PULSE = 20000, SLOW = 12000; // ms: batimento e quanto esperar uma resposta
const EMAIL = (name) => `${name.toLowerCase()}@jogador.headshotprotocol.example`;

const SAY = {
  sem_login: 'Sua sessão acabou. Entre de novo.', sem_perfil: 'Sua conta não tem perfil. Crie outra conta.',
  sala_nao_existe: 'Não achei essa sala. Confira o código.', sala_cheia: 'A sala está cheia.', equipe_cheia: 'Essa equipe já está cheia.', lado_cheio: 'Esse lado já tem 5 jogadores.',
  lado_invalido: 'Escolha TR ou CT.', partida_andando: 'A partida já começou, não dá para trocar de lado.', fora_da_sala: 'Você não está mais nessa sala.',
  so_o_dono: 'Só o dono da sala pode fazer isso.', jogador_nao_existe: 'Não existe jogador com esse nome.', e_voce: 'Esse é o seu próprio nome.',
  muitos_pedidos: 'Você já tem muitos pedidos esperando resposta.', nao_e_amigo: 'Vocês não são mais amigos.', devagar: 'Calma, espere alguns segundos.',
  sala_privada: 'A sala é privada. Peça o código ou um convite.',
  nome_invalido: 'Use de 3 a 16 letras sem acento, números ou _ no nome.', senha_curta: 'A senha precisa ter 6 caracteres ou mais.', nome_usado: 'Esse nome já está em uso. Escolha outro.',
  nome_igual: 'Esse já é o seu nick.', sem_trocas: 'Você já usou as 2 trocas de nick.', saia_da_sala: 'Saia da sala para trocar o nick.',
  muitas_contas: 'Muitas contas novas nesta internet. Tente daqui a uma hora.', falhou: 'Não deu para criar a conta. Tente de novo.',
  login_errado: 'Usuário ou senha errados.', conexao: 'A conexão caiu. Confira a internet e tente de novo.', erro: 'Algo deu errado. Tente de novo.',
};
/** Erro com .code (chave acima) e .message em português. */
export function fail(code) { const e = new Error(SAY[code] ?? SAY.erro); e.code = SAY[code] ? code : 'erro'; return e; }
function read(error) { // erro do supabase-js → fail()
  if (SAY[error?.message]) return fail(error.message);
  const text = `${error?.name} ${error?.code} ${error?.message}`;
  if (/invalid_credentials|Invalid login/i.test(text)) return fail('login_errado');
  if (/rate_limit|429/.test(text)) return fail('devagar');
  if (/PGRST30|JWT|refresh_token|session/i.test(text)) return fail('sem_login');
  if (error?.status === 0 || /fetch|network|abort|timeout|Load failed/i.test(text)) return fail('conexao');
  return fail('erro');
}

export function createAccount({ url = URL_BASE, key = PUBLIC_KEY, storage, transport } = {}) {
  const slowFetch = (u, o = {}) => fetch(u, { ...o, signal: o.signal ?? AbortSignal.timeout(SLOW) });
  const client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'headshot-protocol-conta', ...(storage && { storage }) },
    global: { fetch: slowFetch },
    realtime: { worker: typeof window !== 'undefined' && !!window.Worker, ...(transport && { transport }) }, // aba escondida continua conectada
  });
  const map = new Map();
  const emit = (name, data) => map.get(name)?.forEach((fn) => fn(data));
  let known = false; // já sabemos se há alguém com a conta aberta
  let user = null, friends = [], invites = [], online = true, ticker = null, me = null, room = null, epoch = 0, asked = 0, soonT = 0;

  /** Chama uma função do banco. Devolve o resultado ou lança fail(). */
  async function call(name, args) {
    let r;
    try { r = await client.rpc(name, args); } catch (e) { throw read(e); }
    if (!r.error) return r.data;
    const e = read(r.error);
    if (e.code === 'sem_login' && user) client.auth.signOut({ scope: 'local' }).catch(() => {});
    throw e;
  }
  function setOnline(v) { if (online !== v) { online = v; emit('online', v); } }

  // ---------- Batimento ----------
  /** Diz ao banco que a pessoa está aqui e lê sala, amigos e convites. */
  async function pulse() {
    if (!user) return;
    const n = ++asked, at = epoch, who = user.id;
    try {
      const p = await call('pulse');
      if (user?.id !== who || n !== asked) return; // chegou depois de uma resposta mais nova
      setOnline(true);
      friends = p.friends; invites = p.invites;
      emit('friends', friends); emit('invites', invites);
      if (at === epoch) emit('pulse', p.room); // entrou ou saiu de sala no meio: esta resposta já é velha
    } catch (e) { if (e.code === 'conexao') setOnline(false); }
  }
  const soon = () => { clearTimeout(soonT); soonT = setTimeout(pulse, 150); }; // vários avisos juntos viram uma leitura
  function startTicker() { // num Worker: o navegador segura o relógio de aba escondida e a pessoa cairia da sala
    const tick = () => { pulse(); for (const c of [me, room]) c?.check(); };
    try {
      const src = window.URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${PULSE})`], { type: 'text/javascript' }));
      const w = new Worker(src); w.onmessage = tick; ticker = () => { w.terminate(); window.URL.revokeObjectURL(src); };
    } catch { const t = setInterval(tick, PULSE); ticker = () => clearInterval(t); }
  }

  // ---------- Avisos na hora ----------
  /** Canal que se refaz sozinho; onSync roda sempre que a escuta (re)começa, para reler o que se perdeu. */
  function listen(name, list, onSync) {
    let ch = null, dead = false;
    function open() {
      const c = ch = client.channel(name);
      for (const [filter, fn] of list) c.on('postgres_changes', { schema: 'public', ...filter }, fn);
      c.on('system', {}, (m) => { if (!dead && m.extension === 'postgres_changes' && m.status === 'ok') onSync(); });
      c.subscribe((s) => { if (dead || c !== ch) return; if (s === 'SUBSCRIBED') { setOnline(true); onSync(); } });
    }
    open();
    return {
      check() { if (!dead && ch.state !== 'joined' && ch.state !== 'joining') { client.removeChannel(ch); open(); } },
      close() { dead = true; client.removeChannel(ch); },
    };
  }
  function listenMe(id) {
    const mine = (p) => p.new?.a === id || p.new?.b === id || p.old?.a === id || p.old?.b === id;
    const friend = (p) => { if (mine(p)) soon(); };
    const f = { table: 'friendships' }, i = { table: 'invites', filter: `receiver=eq.${id}` };
    return listen(`social:${id}`, [
      [{ event: 'INSERT', ...f, filter: `b=eq.${id}` }, friend], [{ event: 'UPDATE', ...f, filter: `a=eq.${id}` }, friend],
      [{ event: 'DELETE', ...f }, friend], // apagar não aceita filtro: chega de todo mundo e só a chave
      [{ event: 'INSERT', ...i }, soon], [{ event: 'UPDATE', ...i }, soon],
      [{ event: 'INSERT', table: 'messages', filter: `receiver=eq.${id}` }, (p) => emit('message', p.new)],
    ], soon);
  }
  /** Acompanha uma sala: onChange() quando algo que aparece na tela mudou ou a escuta voltou. `known` devolve a última leitura. */
  function watchRoom(code, known, onChange) {
    room?.close();
    const filter = `code=eq.${code}`, differs = (a, b, keys) => !a || keys.some((k) => a[k] !== b[k]);
    room = listen(`sala:${code}`, [
      [{ event: 'UPDATE', table: 'rooms', filter }, (p) => { const r = known(); if (!r || differs({ owner: r.owner, private: r.private, phase: r.phase, match_no: r.matchNo, map: r.map }, p.new, ['owner', 'private', 'phase', 'match_no', 'map']) || JSON.stringify(r.opts ?? {}) !== JSON.stringify(p.new.opts ?? {})) onChange(); }],
      [{ event: 'INSERT', table: 'room_members', filter }, onChange],
      [{ event: 'UPDATE', table: 'room_members', filter }, (p) => { if (differs(known()?.members.find((m) => m.id === p.new.player), { ...p.new, squad: p.new.squad ?? 0 }, ['side', 'ready', 'squad'])) onChange(); }], // batimento também muda a linha: ignora
      [{ event: 'DELETE', table: 'room_members' }, (p) => { if (known()?.members.some((m) => m.id === p.old.player)) onChange(); }],
    ], onChange);
    const mineNow = room;
    return () => { mineNow.close(); if (room === mineNow) room = null; };
  }
  async function readRoom(code) {
    const [r, m] = await Promise.all([client.from('rooms').select('*').eq('code', code).maybeSingle(), client.from('room_members').select('*').eq('code', code).order('joined_at').order('player')]);
    if (r.error || m.error) throw read(r.error || m.error);
    if (!r.data || !m.data.some((x) => x.player === user?.id)) return null; // a pessoa não está mais nela
    const { owner, phase, map: place, match_no } = r.data;
    return { code, owner, private: r.data.private, map: place, opts: r.data.opts ?? {}, phase, matchNo: match_no, members: m.data.map((x) => ({ id: x.player, name: x.name, side: x.side, ready: x.ready, squad: x.squad ?? 0 })) };
  }

  // ---------- Entrar e sair ----------
  function setUser(session) {
    const id = session?.user?.id ?? null;
    if (known && id === (user?.id ?? null)) return;
    known = true;
    epoch++; clearTimeout(soonT); ticker?.(); ticker = null; me?.close(); room?.close(); me = room = null; friends = []; invites = [];
    user = id ? { id, name: session.user.user_metadata?.name || session.user.email?.split('@')[0] || '' } : null;
    emit('user', user); emit('friends', friends); emit('invites', invites);
    if (!user) return;
    me = listenMe(id); startTicker(); pulse();
    client.from('profiles').select('name,renames').eq('id', id).maybeSingle().then(({ data }) => { if (user?.id === id) { user = { id, name: data?.name ?? user.name, renames: data?.renames ?? 0 }; emit('user', user); } });
  }
  client.auth.onAuthStateChange((_, session) => { setTimeout(() => setUser(session)); }); // fora do aviso: chamar o cliente aqui dentro trava

  function check(name, password) {
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw fail('nome_invalido');
    if (password.length < 6) throw fail('senha_curta');
  }
  async function signIn(name, password) {
    name = name.trim(); check(name, password);
    let r;
    try { r = await client.auth.signInWithPassword({ email: EMAIL(name), password }); } catch (e) { throw read(e); }
    if (r.error) throw read(r.error);
    setUser(r.data.session);
  }
  async function signUp(name, password) {
    name = name.trim(); check(name, password);
    let out;
    try {
      const r = await slowFetch(`${url}/functions/v1/cadastro`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: key }, body: JSON.stringify({ name, password }) });
      out = await r.json().catch(() => ({}));
    } catch (e) { throw read(e); }
    if (!out.ok) throw fail(out.error ?? 'falhou');
    await signIn(name, password);
  }
  /** Escolhe o nick (a primeira vez não conta) ou gasta uma das 2 trocas. */
  async function rename(name) {
    name = name.trim(); if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw fail('nome_invalido');
    const r = await call('rename_me', { new_name: name });
    user = { ...user, name: r.name, renames: 2 - r.left }; emit('user', user);
  }
  async function signOut() { await client.auth.signOut({ scope: 'local' }).catch(() => {}); setUser(null); }

  if (typeof addEventListener === 'function') {
    addEventListener('online', () => { pulse(); me?.check(); room?.check(); });
    addEventListener('offline', () => { if (user) setOnline(false); });
  }

  return {
    client, call, pulse, signIn, signUp, signOut, rename, watchRoom, readRoom,
    /** null ou { id, name, renames }. renames: -1 = ainda não escolheu o nick, 0 a 2 = trocas usadas, undefined = lendo. */
    get user() { return user; }, get known() { return known; }, get friends() { return friends; }, get invites() { return invites; }, get online() { return online; },
    /** Chame ao entrar ou sair de sala: descarta respostas do batimento que já estavam a caminho. */
    moved() { epoch++; },
    /** Eventos: user, friends, invites, message (linha da tabela), pulse (código da sala ou null), online (bool). */
    on(name, fn) { if (!map.has(name)) map.set(name, new Set()); map.get(name).add(fn); return () => map.get(name).delete(fn); },
    async talk(friend) { // últimas 50, da mais antiga para a mais nova
      const id = user?.id, r = await client.from('messages').select('id,sender,receiver,body,created_at').or(`and(sender.eq.${id},receiver.eq.${friend}),and(sender.eq.${friend},receiver.eq.${id})`).order('id', { ascending: false }).limit(50);
      if (r.error) throw read(r.error);
      return r.data.reverse();
    },
  };
}
