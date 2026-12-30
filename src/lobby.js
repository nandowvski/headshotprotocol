// Menu online: conta, sala, amigos e convites. A rede fica em src/net/account.js; aqui é estado da sala e tela.
// Nome e mensagem de outra pessoa entram sempre por textContent. Durante a partida nada disto é desenhado.
const $ = (id) => document.getElementById(id);
const SIDES = { tr: 'TR', ct: 'CT' };
const ROYALE = 'ilha', SQUAD = { solo: 1, dupla: 2, esquadrao: 4 };
export const ROYALE_ROOMS = true; // salas do Battle Royale (rooms.opts, room_members.squad)
const optsOf = (r) => ({ size: r.opts?.size === 'mini' ? 'mini' : 'big', team: SQUAD[r.opts?.team] ? r.opts.team : 'solo', games: r.opts?.games === 2 ? 2 : 1 });
// Bots da Destruição online. O banco (set_opts) só guarda size, team e games, os campos do Battle Royale; numa sala de Destruição eles não têm
// outro uso, então cada dificuldade é uma combinação deles, e sala sem opção nenhuma (big, solo) é sala sem bots.
const BOTS = { facil: { size: 'mini', team: 'solo' }, medio: { size: 'big', team: 'dupla' }, dificil: { size: 'mini', team: 'dupla' }, tryhard: { size: 'big', team: 'esquadrao' } };
const LEVEL = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil', tryhard: 'Tryhard' };
/** Dificuldade dos bots que completam esta sala, ou '' sem bots. */
export const botsOf = (r) => { if (r.map === ROYALE) return ''; const o = optsOf(r); return Object.keys(BOTS).find((k) => BOTS[k].size === o.size && BOTS[k].team === o.team) ?? ''; };
const go = (screen) => document.dispatchEvent(new CustomEvent('goto', { detail: screen }));
const screenNow = () => document.body.dataset.screen;
const playing = () => document.body.dataset.mode === 'playing';

function make(tag, text, cls) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; }
function button(text, key, fn, cls) { const b = make('button', text, cls); b.type = 'button'; b.dataset.k = key; b.addEventListener('click', () => fn(b)); return b; }
/** Refaz a lista só se algo mudou, sem perder o foco do teclado. */
const drawn = new WeakMap();
function fill(el, sign, build) {
  sign = JSON.stringify(sign);
  if (drawn.get(el) === sign) return;
  drawn.set(el, sign);
  const k = el.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  el.replaceChildren(...build());
  if (k) [...el.querySelectorAll('[data-k]')].find((x) => x.dataset.k === k)?.focus({ preventScroll: true });
}

/**
 * onMatch({ code, matchNo, map, self, owner, members, client, clicked }): a partida começou, a pessoa entrou no meio,
 * ou clicou em "Entrar na partida" (clicked: true; pode vir de novo para o mesmo matchNo).
 * onLeave(): a pessoa não está mais na sala (saiu, caiu por tempo, trocou de sala ou de conta).
 * gate: sem conta aberta, o menu mostra só o login, e depois só a escolha do nick (body data-gate).
 */
export function createLobby({ account, people, gate = false, onMatch = () => {}, onLeave = () => {} }) {
  let room = null, stop = null, called = 0; // sala atual, parar de escutar, última partida entregue a onMatch
  let offer = null, note = '', after = ''; // sala deixada para trás, aviso solto, tela pedida antes do login
  let sel = null, log = [], asking = false; // conversa aberta
  const listeners = new Set();

  // ---------- Sala ----------
  const self = () => account.user && { id: account.user.id, name: account.user.name };
  const me = () => room?.members.find((m) => m.id === account.user?.id);
  const isOwner = () => !!room && room.owner === account.user?.id;
  function deliver(clicked) {
    called = room.matchNo;
    onMatch({ code: room.code, matchNo: room.matchNo, map: room.map, self: self(), owner: room.owner, opts: room.map === ROYALE ? optsOf(room) : { bots: botsOf(room) }, members: room.members.map(({ id, name, side, squad }) => ({ id, name, side, squad })), client: account.client, clicked });
  }
  function apply(next) {
    const old = room; room = next;
    const same = old?.code === next.code;
    document.body.dataset.room = next.code;
    if (same && old.owner !== next.owner) note = isOwner() ? 'O dono saiu. Agora o dono da sala é você.' : `O novo dono da sala é ${next.members.find((m) => m.id === next.owner)?.name ?? 'outro jogador'}.`;
    if (same && old.phase === 'match' && next.phase === 'lobby') called = 0;
    if (JSON.stringify(old) !== JSON.stringify(next)) listeners.forEach((fn) => fn(next));
    if (room === next && next.phase === 'match' && called !== next.matchNo) deliver(false);
    paint();
  }
  let reading = false, again = false;
  async function reload() { // o banco é quem manda: os avisos só dizem a hora de reler
    if (!room) return;
    if (reading) { again = true; return; }
    reading = true;
    const code = room.code;
    try {
      const next = await account.readRoom(code);
      if (room?.code === code) { if (next) apply(next); else lost('Você não está mais na sala. Entre de novo com o código.'); }
    } catch { /* sem conexão: o próximo batimento relê */ }
    reading = false;
    if (again) { again = false; reload(); }
  }
  function drop() { // esquece a sala aqui
    if (!room) return;
    stop?.(); stop = null; room = null; called = 0; account.moved(); delete document.body.dataset.room;
    onLeave();
  }
  const homeOf = () => (document.body.classList.contains('brRoom') ? 'royale' : 'maps');
  function lost(text) { drop(); note = text; if (screenNow() === 'room') go(homeOf()); paint(); }
  async function enter(ask) { // ask: chama o banco e devolve o código
    const code = await ask();
    account.moved(); offer = null; note = '';
    if (room && room.code !== code) drop();
    const next = await account.readRoom(code);
    if (!next) throw new Error('Não achei essa sala. Confira o código.');
    if (!stop) stop = account.watchRoom(code, () => room, reload);
    apply(next);
    if (!playing()) go('room');
  }
  async function leave() {
    const had = room; offer = null; drop();
    if (had && screenNow() === 'room') go(homeOf());
    paint();
    account.moved();
    try { await account.call('leave_room'); } catch (e) { if (e.code !== 'sem_login') { note = e.message; } }
    account.moved(); if (!room) offer = null; paint();
  }
  async function finish() { if (isOwner()) await account.call('end_match'); await reload(); }

  // ---------- Botões ----------
  /** Um clique por vez; o erro aparece em `say`. */
  const busy = new WeakSet();
  async function act(el, say, fn) {
    if (busy.has(el)) return;
    busy.add(el); el.setAttribute('aria-busy', 'true'); tell(say, '');
    try { await fn(); } catch (e) { tell(say, e.message, true); }
    busy.delete(el); el.removeAttribute('aria-busy'); paint();
  }
  function tell(id, text, bad = false) { const el = $(id); el.textContent = text; el.classList.toggle('bad', bad); }
  const on = (id, fn, event = 'click') => $(id).addEventListener(event, (e) => { if (event === 'submit') e.preventDefault(); fn(e); });
  function logged(screen) { if (account.user) return true; after = screen; go('login'); tell('loginSay', 'Entre na sua conta para jogar online.'); return false; }

  // ---------- Conta ----------
  let creating = false;
  function tab(up) {
    creating = up;
    $('tabIn').setAttribute('aria-pressed', !up); $('tabUp').setAttribute('aria-pressed', up);
    $('loginTitle').textContent = up ? 'Criar conta' : 'Entrar'; $('loginGo').textContent = up ? 'Criar conta e entrar' : 'Entrar';
    for (const id of ['nameRule', 'passRule', 'keepPass']) $(id).hidden = !up;
    $('loginPass').autocomplete = up ? 'new-password' : 'current-password'; tell('loginSay', '');
  }
  on('tabIn', () => tab(false)); on('tabUp', () => tab(true));
  on('seePass', () => { const show = $('loginPass').type === 'password'; $('loginPass').type = show ? 'text' : 'password'; $('seePass').textContent = show ? 'Esconder' : 'Mostrar'; $('seePass').setAttribute('aria-pressed', show); });
  on('toLogin', () => { after = ''; go('login'); });
  on('loginForm', () => act($('loginGo'), 'loginSay', async () => {
    tell('loginSay', creating ? 'Criando a conta...' : 'Entrando...'); $('offlineGo').hidden = true;
    try { await account[creating ? 'signUp' : 'signIn']($('loginName').value, $('loginPass').value); }
    catch (e) { $('offlineGo').hidden = !(gate && e.code === 'conexao'); throw e; }
    $('loginPass').value = ''; tab(false); if (!gate) go(after || 'home'); after = '';
  }), 'submit');
  on('signOut', () => act($('signOut'), 'loginSay', async () => { if (room || offer) await leave(); await account.signOut(); }));
  /** A porta: sem conta só há o login; conta nova só passa depois de escolher o nick. */
  function guard() {
    if (!gate) { delete document.body.dataset.gate; return; }
    const { known, user } = account, had = document.body.dataset.gate;
    if (!known || (user && user.renames === undefined)) return; // ainda lendo
    const need = !user ? 'login' : user.renames < 0 ? 'nick' : '';
    if (need) { document.body.dataset.gate = need; if (need === 'login' && had !== 'login') tab(!hadAccount()); go(need); return; }
    try { localStorage.setItem('headshot-protocol-tem-conta', '1'); } catch { /* sem armazenamento */ }
    if (had) { delete document.body.dataset.gate; go(after || 'home'); after = ''; }
  }
  const hadAccount = () => { try { return !!localStorage.getItem('headshot-protocol-tem-conta'); } catch { return false; } };
  on('offlineGo', () => { gate = false; guard(); go('home'); });
  on('toNick', () => go('nick'));
  on('nickForm', () => act($('nickGo'), 'nickSay', async () => { await account.rename($('nickName').value); if (screenNow() === 'nick') go('home'); }), 'submit');
  account.on('user', (user) => {
    if (!user) { drop(); offer = null; note = ''; sel = null; log = []; if (['room', 'friends', 'nick'].includes(screenNow())) go('home'); }
    guard(); paint();
  });

  // ---------- Sala: botões ----------
  on('makeRoom', () => { if (logged('maps')) act($('makeRoom'), 'mapsSay', () => enter(async () => { const c = await account.call('create_room', { is_private: true }), place = document.querySelector('input[name=place]:checked')?.value; if (place) await account.call('set_map', { place }); return c; })); });
  for (const [form, field, say, screen] of [['codeForm', 'codeText', 'mapsSay', 'maps'], ['codeFormBR', 'codeTextBR', 'royaleSay', 'royale']]) on(form, () => {
    if (!logged(screen)) return;
    act($(form), say, async () => {
      const code = $(field).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) { $(field).focus(); throw new Error('O código tem 6 letras e números.'); }
      await enter(() => account.call('join_room', { room: code })); $(field).value = '';
    });
  }, 'submit');
  $('brOnline').hidden = !ROYALE_ROOMS;
  const checked = (name) => document.querySelector(`input[name=${name}]:checked`)?.value;
  on('makeRoyale', () => { if (logged('royale')) act($('makeRoyale'), 'royaleSay', () => enter(async () => { const c = await account.call('create_room', { is_private: true }); await account.call('set_map', { place: ROYALE }); await account.call('set_opts', { options: { size: checked('brSize'), team: checked('brTeam'), games: 1 } }); return c; })); });
  for (const name of ['roomSize', 'roomTeam', 'roomGames']) for (const el of document.querySelectorAll(`input[name=${name}]`)) el.addEventListener('change', () => act(el, 'roomSay', async () => { try { await account.call('set_opts', { options: { size: checked('roomSize'), team: checked('roomTeam'), games: Number(checked('roomGames')) } }); } finally { await reload(); } }));
  const setBots = (el, level) => act(el, 'roomSay', async () => { try { await account.call('set_opts', { options: { ...(BOTS[level] ?? { size: 'big', team: 'solo' }), games: 1 } }); } finally { await reload(); } });
  on('roomBots', () => setBots($('roomBots'), $('roomBots').checked ? checked('level') ?? 'medio' : ''), 'change'); // começa na dificuldade que a pessoa usa contra bots
  for (const el of document.querySelectorAll('input[name=roomLevel]')) el.addEventListener('change', () => setBots(el, el.value));
  const pickSquad = (el, n) => act(el, 'roomSay', async () => { await account.call('set_squad', { to_squad: n }); await reload(); });
  on('copyCode', async () => {
    try { await navigator.clipboard.writeText(room.code); tell('roomSay', 'Código copiado. Mande para seus amigos.'); }
    catch { getSelection().selectAllChildren($('roomCode')); tell('roomSay', 'Código marcado: aperte Ctrl+C para copiar.'); }
  });
  on('leaveRoom', leave);
  for (const el of document.querySelectorAll('[data-team]')) el.addEventListener('click', () => {
    const side = el.dataset.team;
    if (room?.phase === 'lobby' && me()?.side !== side) act(el, 'roomSay', async () => { await account.call('set_side', { to_side: side }); await reload(); });
  });
  on('ready', () => act($('ready'), 'roomSay', async () => { await account.call('set_ready', { is_ready: !me()?.ready }); await reload(); }));
  on('roomPrivate', () => act($('roomPrivate'), 'roomSay', async () => { try { await account.call('set_private', { is_private: $('roomPrivate').checked }); } finally { await reload(); } }), 'change');
  document.querySelectorAll('input[name=roomPlace]').forEach((el) => el.addEventListener('change', () => act(el, 'roomSay', async () => { try { await account.call('set_map', { place: el.value }); } finally { await reload(); } })));
  on('startRoom', () => act($('startRoom'), 'roomSay', async () => { await account.call('start_match'); await reload(); }));
  on('roomFriends', () => go('friends'));
  const card = people?.panel($('menuCard'));
  $('menuCard').addEventListener('click', (e) => card?.act(e.target));
  on('toProfile', () => { card?.open(account.user.id, account.user.name); $('menuCard').querySelector('button')?.focus(); });

  // ---------- Amigos ----------
  on('toFriends', () => { if (logged('friends')) go('friends'); });
  on('friendsBack', () => go(room ? 'room' : 'home'));
  on('addForm', () => act($('addForm'), 'friendsSay', async () => {
    const name = $('addName').value.trim();
    if (!name) { $('addName').focus(); throw new Error('Escreva o nome do jogador.'); }
    const r = await account.call('add_friend', { friend_name: name });
    $('addName').value = '';
    tell('friendsSay', { pedido: `Pedido enviado para ${name}.`, aceito: `Agora você e ${name} são amigos.`, ja_amigo: `Você e ${name} já são amigos.`, ja_pedido: `Seu pedido para ${name} ainda espera resposta.` }[r] ?? '');
    account.pulse();
  }), 'submit');
  const answer = (el, id, accept) => act(el, 'friendsSay', async () => { await account.call('answer_friend', { friend: id, accept }); if (!accept && sel === id) { sel = null; asking = false; } await account.pulse(); });
  const invite = (el, id, say) => act(el, say, async () => { await account.call('invite_friend', { friend: id }); tell(say, `Convite enviado para ${pal(id)?.name}.`); });
  const follow = (el, id) => act(el, 'talkSay', () => enter(() => account.call('follow_friend', { friend: id })));
  const pal = (id) => account.friends.find((f) => f.id === id);
  const state = (f) => (!f.online ? 'Offline' : f.playing ? 'Jogando' : 'Online');
  const here = (id) => room?.members.some((m) => m.id === id);
  const watching = () => screenNow() === 'friends' && document.body.dataset.mode === 'menu' && !document.hidden;

  async function openTalk(id, focus) {
    if (sel !== id) { log = []; asking = false; tell('talkSay', ''); $('talkText').value = ''; }
    sel = id; paint(); if (focus) $('talkText').focus();
    try {
      const list = await account.talk(id);
      if (sel !== id) return;
      const last = list.at(-1)?.id ?? 0;
      log = list.concat(log.filter((m) => m.id > last)); paint(); seen();
    } catch (e) { tell('talkSay', e.message, true); }
  }
  function seen() { const f = pal(sel); if (!f?.unread || !watching()) return; f.unread = 0; account.call('read_messages', { friend: sel }).catch(() => {}); paint(); }
  account.on('message', (m) => {
    const f = pal(m.sender); if (f) f.unread++; else account.pulse();
    if (m.sender === sel && !log.some((x) => x.id === m.id)) log.push(m);
    seen(); paint();
  });
  on('talkForm', () => act($('talkForm'), 'talkSay', async () => {
    const to = sel, text = $('talkText').value.trim().slice(0, 300);
    if (!text) return;
    const id = await account.call('send_message', { friend: to, text_body: text });
    if ($('talkText').value.trim().slice(0, 300) === text) $('talkText').value = '';
    if (sel === to && !log.some((m) => m.id === id)) { log.push({ id, sender: account.user.id, receiver: to, body: text }); log.sort((a, b) => a.id - b.id); }
  }), 'submit');

  // ---------- Faixa do alto: uma coisa por vez, a mais urgente ----------
  function news() {
    if (!account.user) return null;
    if (!account.online) return { text: 'Sem conexão. Tentando de novo sozinho...' };
    const i = account.invites.find((x) => x.code !== room?.code);
    if (i) return { text: `${i.name} chamou você para jogar.`, yes: 'Aceitar', no: 'Recusar', onYes: async () => { await enter(() => account.call('join_room', { room: i.code })); }, onNo: () => gone(i), fix: () => gone(i) };
    if (note) return { text: note, no: 'Certo', onNo: () => { note = ''; } };
    if (room?.phase === 'match') return { text: 'A partida já começou.', yes: 'Entrar na partida', onYes: () => deliver(true) };
    const code = room ? room.code : offer;
    if (!code || (room && ['room', 'friends'].includes(screenNow()))) return null;
    return { text: `Você ${room ? '' : 'ainda '}está na sala ${code}.`, yes: 'Voltar para a sala', no: 'Sair da sala', onYes: () => (room ? go('room') : enter(() => account.call('join_room', { room: code }))), onNo: leave };
  }
  async function gone(i) { account.invites.splice(account.invites.indexOf(i), 1); paint(); await account.call('drop_invite', { friend: i.from }); }
  let item = null;
  const press = async (fn) => { const at = item; if (!at || busy.has($('news'))) return; busy.add($('news')); try { await fn(at); } catch (e) { note = e.message; at.fix?.().catch(() => {}); } busy.delete($('news')); paint(); };
  on('newsYes', () => press((n) => n.onYes())); on('newsNo', () => press((n) => n.onNo()));

  // ---------- Desenho ----------
  const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  function paint() {
    if (playing()) return; // na partida o menu está escondido: redesenha quando voltar
    const user = account.user;
    $('toLogin').hidden = !!user; $('whoIn').hidden = !user; set('whoName', user?.name ?? '');
    const left = 2 - Math.max(user?.renames ?? 0, 0), first = user?.renames < 0;
    $('toNick').hidden = !left; set('nickTitle', first ? 'Escolha seu nick' : 'Trocar nick'); set('nickGo', first ? 'Confirmar nick' : `Trocar nick (${left === 1 ? 'resta 1' : `restam ${left}`})`);
    set('nickRule', first ? 'Escolha com calma: o nick fica para sempre, e depois só dá para trocar mais 2 vezes.' : left === 1 ? 'Esta é a sua última troca. Depois dela o nick não muda mais.' : 'Você ainda pode trocar 2 vezes. Depois disso o nick não muda mais.');
    // Pedidos de amizade esperando resposta (vermelho) e mensagens não lidas (azul) têm cada um a sua etiqueta.
    const asks = account.friends.filter((f) => !f.accepted && !f.mine).length, mail = account.friends.reduce((n, f) => n + (f.accepted ? f.unread : 0), 0);
    const askText = `${asks} ${asks === 1 ? 'pedido' : 'pedidos'}`, mailText = `${mail} ${mail === 1 ? 'mensagem' : 'mensagens'}`;
    $('palCount').hidden = !asks; if (asks) set('palCount', askText); $('palMail').hidden = !mail; if (mail) set('palMail', String(mail)); $('palMail').title = mail ? mailText : '';
    $('toFriends').setAttribute('aria-label', ['Amigos', asks && `${askText} de amizade`, mail && mailText].filter(Boolean).join(', '));
    item = news();
    if (!item && $('news').contains(document.activeElement)) $('toModes').focus({ preventScroll: true });
    $('news').hidden = !item; document.body.classList.toggle('hasNews', !!item);
    set('newsText', item?.text ?? '');
    for (const [id, t] of [['newsYes', item?.yes], ['newsNo', item?.no]]) { $(id).hidden = !t; set(id, t ?? ''); }
    if (room) paintRoom();
    if (user) paintFriends();
  }
  function paintRoom() {
    const mine = me(), lobby = room.phase === 'lobby', owner = isOwner(), count = { tr: 0, ct: 0 };
    for (const m of room.members) count[m.side]++;
    const br = room.map === ROYALE; document.body.classList.toggle('brRoom', br);
    set('roomCode', room.code); if (br) paintRoyale(mine, lobby, owner);
    const bots = botsOf(room); $('roomBots').checked = !!bots; $('roomBots').disabled = !owner || !lobby; $('roomLevels').hidden = !bots;
    document.querySelectorAll('input[name=roomLevel]').forEach((el) => { el.checked = el.value === bots; el.disabled = !owner || !lobby; });
    for (const s in SIDES) {
      const b = document.querySelector(`[data-side=${s}]`), inIt = mine?.side === s, full = count[s] >= 5;
      b.setAttribute('aria-pressed', inIt); b.disabled = !lobby || (!inIt && full); b.parentElement.classList.toggle('mine', inIt);
      set(`${s}Go`, inIt ? `Seu lado, ${count[s]} de 5` : !lobby ? `${count[s]} de 5` : full ? 'Cheio' : `Ir para o ${SIDES[s]}, ${count[s]} de 5`);
      const list = room.members.filter((m) => m.side === s);
      fill($(`${s}List`), [list, room.owner, mine?.id, bots], () => Array.from({ length: 5 }, (_, i) => {
        const m = list[i], li = make('li', undefined, m ? '' : 'free');
        if (!m) { li.textContent = bots ? 'Vaga livre, ou bot' : 'Vaga livre'; return li; }
        li.append(make('b', m.name));
        if (m.id === mine?.id) li.append(make('span', 'você'));
        if (m.id === room.owner) li.append(make('span', 'dono'));
        li.append(make('em', m.ready ? 'Pronto' : 'Esperando', m.ready ? 'yes' : ''));
        return li;
      }));
    }
    const free = account.friends.filter((f) => f.accepted && f.online && !here(f.id));
    fill($('callList'), free.map((f) => [f.id, f.name, state(f)]), () => (free.length ? free.map((f) => { const li = make('li'); li.append(make('b', f.name), button('Convidar', f.id, (b) => invite(b, f.id, 'roomSay'))); li.lastChild.setAttribute('aria-label', `Convidar ${f.name}`); return li; }) : [make('li', 'Nenhum outro amigo online agora.', 'free')]));
    $('roomPrivate').checked = room.private; $('roomPrivate').disabled = !owner;
    document.querySelectorAll('input[name=roomPlace]').forEach((el) => { el.checked = el.value === room.map; el.disabled = !owner || !lobby; });
    set('privateRule', room.private ? 'Entra quem tem o código, um convite ou é amigo do dono.' : 'Amigos de qualquer um da sala também entram direto.');
    $('ready').hidden = !lobby; $('ready').setAttribute('aria-pressed', !!mine?.ready); set('ready', mine?.ready ? 'Pronto, clique para cancelar' : 'Estou pronto');
    const none = bots ? '' : !count.tr ? 'TR' : !count.ct ? 'CT' : '';
    $('startRoom').hidden = !owner || !lobby; $('startRoom').disabled = !br && !!none;
    const ok = room.members.filter((m) => m.ready).length;
    set('startWhy', !lobby ? 'A partida está acontecendo agora.' : !owner ? `${ok} de ${room.members.length} prontos. Quem começa é ${room.members.find((m) => m.id === room.owner)?.name ?? 'o dono da sala'}.`
      : br ? `${ok} de ${room.members.length} prontos. Bots completam as vagas que faltarem.`
      : none ? `Para começar, falta pelo menos 1 jogador no ${none}. Ou marque Completar com bots.` : bots ? `${ok} de ${room.members.length} prontos. Bots no nível ${LEVEL[bots]} completam os dois times até 5.` : `${ok} de ${room.members.length} prontos. Você pode começar quando quiser.`);
  }
  /** Sala do Battle Royale: opções do dono e equipes. */
  function paintRoyale(mine, lobby, owner) {
    $('roomBrBots').hidden = !owner; const o = optsOf(room), cap = SQUAD[o.team]; for (const [name, v] of [['roomSize', o.size], ['roomTeam', o.team], ['roomGames', String(o.games)]]) for (const el of document.querySelectorAll(`input[name=${name}]`)) { el.checked = el.value === v; el.disabled = !owner || !lobby; }
    const card = (m) => { const li = make('li', undefined, m ? '' : 'free'); if (!m) { li.textContent = cap > 1 ? 'Vaga livre, ou bot' : 'Vaga livre'; return li; } li.append(make('b', m.name)); if (m.id === mine?.id) li.append(make('span', 'você')); if (m.id === room.owner) li.append(make('span', 'dono')); li.append(make('em', m.ready ? 'Pronto' : 'Esperando', m.ready ? 'yes' : '')); return li; };
    fill($('squads'), [room.members, room.owner, cap, lobby, mine?.id], () => {
      if (cap === 1) { const ul = make('ul'), box = make('section', undefined, 'squad all'); ul.append(...Array.from({ length: 8 }, (_, i) => card(room.members[i]))); box.append(make('h3', 'Jogadores'), ul); return [box]; }
      const loose = room.members.filter((m) => !m.squad), out = Array.from({ length: cap === 2 ? 6 : 4 }, (_, i) => {
        const n = i + 1, list = room.members.filter((m) => m.squad === n), box = make('section', undefined, `squad${mine?.squad === n ? ' mine' : ''}`), h = make('h3', `Equipe ${n}`), ul = make('ul'), b = button(mine?.squad === n ? 'Sair' : list.length >= cap ? 'Cheia' : 'Entrar', `sq${n}`, (el) => pickSquad(el, mine?.squad === n ? 0 : n)); b.disabled = !lobby || (mine?.squad !== n && list.length >= cap); b.setAttribute('aria-label', `${b.textContent}: equipe ${n}`);
        const top = make('header'); top.append(h, b); ul.append(...Array.from({ length: cap }, (_, k) => card(list[k]))); box.append(top, ul); return box;
      });
      if (loose.length) out.push(make('p', `Sem equipe: ${loose.map((m) => m.name).join(', ')}. Quem não escolher joga com bots aliados.`, 'loose')); return out;
    });
  }
  function paintFriends() {
    const all = account.friends, rank = (f) => (!f.accepted ? (f.mine ? 4 : 0) : f.online ? 1 : 2), list = [...all].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    fill($('palList'), [list.map((f) => [f.id, f.name, f.accepted, f.mine, state(f), f.unread]), sel], () => (list.length ? list.map((f) => {
      const li = make('li');
      if (f.accepted) {
        const b = button('', f.id, () => openTalk(f.id, true), 'pal'); b.setAttribute('aria-pressed', f.id === sel); b.classList.toggle('on', f.online);
        b.append(make('b', f.name), make('span', state(f))); if (f.unread) { const n = make('em', String(f.unread)); n.setAttribute('aria-label', `${f.unread} não lidas`); b.append(n); }
        li.append(b);
      } else {
        li.className = 'ask'; li.append(make('b', f.name), make('span', f.mine ? 'Pedido enviado' : 'Quer ser seu amigo'));
        if (!f.mine) li.append(button('Aceitar', `${f.id}+`, (b) => answer(b, f.id, true), 'go'));
        li.append(button(f.mine ? 'Cancelar' : 'Recusar', `${f.id}-`, (b) => answer(b, f.id, false)));
        for (const b of li.querySelectorAll('button')) b.setAttribute('aria-label', `${b.textContent} ${f.name}`);
      }
      return li;
    }) : [make('li', 'Nenhum amigo ainda. Peça o nome de jogador e adicione acima.', 'free')]));
    const f = pal(sel);
    if (sel && !f?.accepted) { sel = null; log = []; asking = false; }
    $('talkNone').hidden = !!sel; $('talkBox').hidden = !sel;
    set('talkNone', list.some((x) => x.accepted) ? 'Escolha um amigo para conversar.' : 'Quando você tiver amigos, a conversa aparece aqui.');
    if (!sel) return;
    set('talkName', f.name); set('talkState', state(f));
    const can = [f.online && !!room && !here(f.id), f.online && f.open && !here(f.id)];
    fill($('talkDo'), [f.id, can, asking], () => (asking ? [make('span', `Desfazer a amizade com ${f.name}?`), button('Desfazer', 'yes', (b) => answer(b, f.id, false), 'go'), button('Cancelar', 'no', () => { asking = false; paint(); $('talkDo').querySelector('[data-k=end]').focus(); })] : [
      can[1] && button('Entrar na partida dele', 'follow', (b) => follow(b, f.id), 'go'), can[0] && button('Convidar para a sala', 'invite', (b) => invite(b, f.id, 'talkSay')),
      button('Ver perfil', 'card', () => { card?.open(f.id, f.name); $('menuCard').querySelector('button')?.focus(); }),
      button('Desfazer amizade', 'end', () => { asking = true; paint(); $('talkDo').querySelector('[data-k=no]').focus(); })].filter(Boolean)));
    const box = $('talkLog'), sign = drawn.get(box);
    fill(box, [sel, log.map((m) => m.id)], () => (log.length ? log.map((m) => { const li = make('li', undefined, m.sender === sel ? '' : 'own'); li.append(make('span', m.sender === sel ? `${f.name}: ` : 'Você: ', 'unseen'), m.body); return li; }) : [make('li', 'Nenhuma mensagem ainda.', 'free')]));
    if (sign !== drawn.get(box)) box.scrollTop = box.scrollHeight;
  }

  // ---------- Ligações ----------
  account.on('pulse', (code) => {
    if (!room) { offer = code; paint(); } else if (code === room.code) reload();
    else { lost(code ? 'Você entrou em outra sala por outro aparelho.' : 'Você ficou tempo demais sem conexão e saiu da sala.'); offer = code; paint(); }
  });
  for (const e of ['friends', 'invites', 'online']) account.on(e, paint);
  document.addEventListener('screen', ({ detail: { name, from } }) => {
    if (name === 'room' && !room) { go('home'); return; }
    paint();
    if (name === from) return;
    card?.close();
    if (name === 'login') $('loginName').focus({ preventScroll: true });
    if (name === 'nick') { $('nickName').value = account.user?.renames < 0 ? '' : account.user?.name ?? ''; tell('nickSay', ''); $('nickName').focus({ preventScroll: true }); }
    if (name === 'room') { tell('roomSay', ''); $('copyCode').focus({ preventScroll: true }); }
    if (name === 'friends') { tell('friendsSay', ''); $('addName').focus({ preventScroll: true }); account.pulse(); if (sel) openTalk(sel); }
    if (name !== 'login') tell('loginSay', '');
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && account.user) { account.pulse(); seen(); } });
  guard(); paint();

  return {
    account, leave, finish, reload,
    /** Sala atual ou null: { code, owner, private, map, phase, matchNo, members: [{ id, name, side, ready }] } */
    get room() { return room; },
    /** on('room', fn(room)): qualquer mudança de membros, dono, lado, pronto ou fase. Devolve a função que desliga. */
    on(name, fn) { if (name !== 'room') return () => {}; listeners.add(fn); return () => listeners.delete(fn); },
  };
}
