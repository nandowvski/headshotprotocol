// Telas por cima do jogo: equipamento da tela inicial, loja (B), placar (Tab) e chat (Y e T).
// Na compra o mouse continua preso ao jogo: o cursor é desenhado aqui, e nada precisa ser recapturado ao fechar.
import { CONFIG } from './config.js';
import { EXTRAS, allowedFor, carryMax, priceOf, refusal } from './economy.js';
import { cash, createInfo, itemName } from './info.js';
import { kd } from './perfil.js';
import { SKINS, skinOf } from './skins.js';

const $ = (id) => document.getElementById(id);
const SLOTS = Object.keys(CONFIG.slots);
const isNade = (id) => CONFIG.weapons[id]?.kind === 'grenade';
const NAMES = { primary: 'Principal', pistol: 'Pistola', knife: 'Faca', he: 'Explosiva', flash: 'Flashbang', smoke: 'Fumaça' };
const CHAT_TIME = 9, CHAT_MAX = 6;
// Loja: tipos na ordem dos números do teclado, em quatro colunas.
const kindOf = (id) => CONFIG.weapons[id].category, sold = Object.values(CONFIG.slots).flat();
const TYPES = [['Submetralhadoras', 'smg'], ['Rifles', 'rifle'], ['Snipers', 'sniper'], ['Pistolas', 'pistol'], ['Facas', 'knife'], ['Granadas', 'grenade'], ['Equipamento', '']].map(([name, kind]) => ({ name, items: kind ? sold.filter((id) => kindOf(id) === kind) : EXTRAS }));
const COLUMNS = [[0, 1], [2, 3], [4], [5, 6]];
const slotFor = (id) => SLOTS.find((s) => CONFIG.slots[s].includes(id));

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function createOverlays({ bus, input, weapons, characters, settings, save, drawIcon, onSkins, openGear, onRestart, onExit }) {
  // ---------- Slots e inventário ----------
  const loadout = {};
  for (const s of SLOTS) loadout[s] = CONFIG.slots[s].includes(settings.loadout?.[s]) ? settings.loadout[s] : CONFIG.slots[s][0];
  settings.loadout = loadout;
  const skins = settings.skins = Object.fromEntries(CONFIG.slots.knife.map((id) => [id, skinOf(settings.skins, id)]));
  onSkins(skins);
  weapons.setLoadout(loadout);

  function createKit(root, onPick) {
    let slot = 'primary';
    const list = el('div', 'slots'), bag = el('div', 'bag'), title = el('h3'), items = el('div', 'items'), sheet = el('aside', 'sheet'), chest = el('div', 'case');
    bag.append(title, items); chest.append(bag, sheet); root.append(list, chest);
    const info = createInfo(sheet);
    const icon = (id) => { const c = el('canvas'); c.width = 260; c.height = 104; c.dataset.icon = id; return c; };
    // Quadradinhos de cor das facas: aparecem ao passar o mouse, só aqui no menu. Sem id, vale a faca escolhida. O botão não cabe dentro de outro: vai ao lado, na mesma moldura.
    const dyes = [];
    function dyed(b, id = '') {
      const box = el('div', 'dyed'), row = el('div', 'dyes'); row.dataset.knife = id;
      for (const k in SKINS) { const d = el('button', '', SKINS[k].name); d.type = 'button'; d.dataset.skin = k; d.style.setProperty('--dye', `#${SKINS[k].mid.toString(16).padStart(6, '0')}`); row.append(d); }
      box.append(b, row); dyes.push({ id, row }); return box;
    }
    const slotEls = SLOTS.map((s, i) => {
      const b = el('button'); b.type = 'button'; b.dataset.slot = s;
      const name = el('strong'), pic = el('span', 'pic');
      b.append(el('kbd', '', isNade(CONFIG.slots[s][0]) ? 4 : i + 1), el('small', '', NAMES[s]), name, pic); list.append(s === 'knife' ? dyed(b) : b);
      return { s, b, name, pic, id: '' };
    });
    const itemEls = {};
    for (const s of SLOTS) CONFIG.slots[s].forEach((id, i) => {
      const b = el('button'); b.type = 'button'; b.dataset.id = id;
      const w = CONFIG.weapons[id];
      b.append(icon(id), el('strong', '', w.name)); if (w.side) b.append(el('em', w.side, w.side.toUpperCase()));
      const box = s === 'knife' ? dyed(b, id) : b; items.append(box); itemEls[id] = { s, b, box };
    });
    /** Troca a cor da faca. Clicar na cor que já está volta para a original. */
    function pickSkin(id, skin) {
      skins[id] = skins[id] === skin ? '' : skin; save(); onSkins(skins);
      drawIcon(id, itemEls[id].b.querySelector('canvas')); shop.icons(); slotEls.find((e) => e.s === 'knife').id = ''; paint();
    }
    function paint() {
      for (const d of dyes) { const id = d.id || loadout.knife; for (const b of d.row.children) { const on = skins[id] === b.dataset.skin; b.setAttribute('aria-pressed', on); b.title = on ? 'Clique para voltar à original' : `${CONFIG.weapons[id].name} ${b.textContent}`; } }
      for (const e of slotEls) {
        e.b.setAttribute('aria-pressed', e.s === slot);
        if (e.id !== loadout[e.s]) { e.id = loadout[e.s]; e.name.textContent = CONFIG.weapons[e.id].name; const c = icon(e.id); e.pic.replaceChildren(c); drawIcon(e.id, c); }
      }
      title.textContent = `Inventário: ${NAMES[slot].toLowerCase()}`;
      for (const id in itemEls) { const e = itemEls[id]; e.box.hidden = e.s !== slot; e.b.setAttribute('aria-pressed', loadout[e.s] === id); }
      info.show(loadout[slot]);
    }
    function pickSlot(s) { slot = s; paint(); }
    function pickItem(id) { loadout[itemEls[id].s] = id; save(); weapons.setLoadout(loadout); onPick(id); }
    return {
      paint, pickSlot,
      get slot() { return slot; },
      act(target) {
        const b = target?.closest?.('[data-slot],[data-id],[data-skin]');
        if (!b || !root.contains(b)) return;
        if (b.dataset.skin) pickSkin(b.parentNode.dataset.knife || loadout.knife, b.dataset.skin); else if (b.dataset.slot) pickSlot(b.dataset.slot); else pickItem(b.dataset.id);
      },
      pickItem,
      icons() { for (const c of items.querySelectorAll('canvas')) drawIcon(c.dataset.icon, c); },
    };
  }
  const menuKit = createKit($('kitMenu'), () => menuKit.paint());

  // ---------- Loja ----------
  const shop = createShop();
  function createShop() {
    const root = $('shopCols'), info = createInfo($('shopSheet')), cards = {}, groups = [];
    for (const list of COLUMNS) {
      const col = el('div', 'colShop'); root.append(col);
      for (const t of list) {
        const g = el('section'), items = el('div', 'wares'); g.append(el('h3', '', TYPES[t].name), items); g.firstChild.prepend(el('kbd', '', t + 1)); col.append(g);
        groups[t] = { g, ids: TYPES[t].items, now: [] };
        for (const id of TYPES[t].items) {
          const b = el('button'), key = el('kbd'), price = el('b'), note = el('small'), pic = EXTRAS.includes(id) ? picture(id) : el('canvas'); b.type = 'button'; b.dataset.id = id;
          if (pic.tagName === 'CANVAS') { pic.width = 260; pic.height = 104; }
          b.append(key, pic, el('strong', '', itemName(id)), price, note); items.append(b); cards[id] = { b, key, price, note, pic, was: '' };
        }
      }
    }
    function picture(id) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('viewBox', '0 0 24 24'); u.setAttribute('href', `#${id}Shape`); s.append(u); return s; }
    let type = -1, look = '', head = '';
    const owned = (id) => { const s = slotFor(id); return !!s && weapons.state.owned[s] === id; };
    function paint() {
      const m = fighting() ? match.state : null;
      groups.forEach((G, t) => {
        G.now = G.ids.filter((id) => !m || allowedFor(id, m.side)); G.g.hidden = !G.now.length; G.g.classList.toggle('on', t === type);
        for (const id of G.ids) {
          const c = cards[id], at = G.now.indexOf(id), side = CONFIG.weapons[id]?.side, extra = EXTRAS.includes(id), price = priceOf(id, m);
          const why = !m ? (extra ? 'free' : owned(id) && !isNade(id) ? 'have' : '') : owned(id) && !isNade(id) ? 'have' : refusal(id, m, m.pistol);
          const tag = !m ? (extra ? '' : 'grátis') : price ? cash(price) : 'grátis';
          const many = m && carryMax(id) > 1 ? `${Math.min(m.given[id], carryMax(id))} de ${carryMax(id)}` : '';
          const worn = id === 'vest' && m?.vest > 0 && m.vest < 100 ? `o seu está em ${Math.ceil(m.vest)}%` : '', back = !!m?.bought?.[id]?.length;
          const note = many && (!why || why === 'have') ? many : why === 'have' ? 'você já tem' : why === 'pistol' ? `libera na ${m.round + 1}ª rodada` : why === 'money' ? `faltam ${cash(price - m.money)}` : !m && extra ? 'só vale na partida' : !m && side ? `só ${side.toUpperCase()}` : worn;
          const is = `${at}|${why}|${tag}|${note}|${back}`; if (c.was === is) continue;
          c.was = is; c.b.hidden = at < 0; c.key.textContent = at + 1; c.price.textContent = tag; c.note.textContent = note;
          c.b.className = why === 'have' ? (extra ? 'have lock' : 'have') : why ? 'off' : ''; c.b.classList.toggle('back', back); if (c.b === hovered) c.b.classList.add('hover');
        }
      });
      const buying = m?.buy ?? { phase: 'open', left: 0 }, left = Math.ceil(buying.left - 1e-3), text = !m ? 'Treino: tudo grátis, dos dois lados' : buying.phase === 'closed' ? 'Fechada' : buying.phase === 'late' ? `Rodada valendo: fecha em ${left} s` : `Aberta: a rodada começa em ${left} s`;
      const h = `${text}|${m?.money}`; if (h === head) return;
      head = h; $('shopState').textContent = text; $('shopState').className = m ? buying.phase : 'open'; $('money').textContent = m ? cash(m.money) : ''; $('money').hidden = !m;
    }
    return {
      paint,
      open() { type = -1; look = ''; info.setFree(!fighting()); paint(); this.preview(null); },
      preview(b) { const id = b?.dataset.id ?? (look || weapons.state.id); look = id in cards ? id : CONFIG.slots.pistol[0]; info.show(look); }, // passar o cursor mostra a ficha; sair deixa a última
      /** Números: primeiro o tipo, depois a arma. Tipo com um item só compra direto; 0 volta. */
      digit(n, ctrl = false) {
        if (type < 0 || n === 0) { type = n && groups[n - 1]?.now.length ? n - 1 : -1; if (type >= 0 && groups[type].now.length === 1) { const id = groups[type].now[0]; type = -1; take(id, ctrl); return; } paint(); return; }
        const id = groups[type].now[n - 1]; if (!id) return;
        type = -1; paint(); take(id, ctrl);
      },
      act(at, e) { const b = at?.closest?.('#shopCols [data-id]'); if (!b) return; if (e?.right) giveBack(b.dataset.id); else take(b.dataset.id, !!e?.ctrl); },
      icons() { for (const id in cards) if (cards[id].pic.tagName === 'CANVAS') drawIcon(id, cards[id].pic); },
    };
  }
  /** Compra do item. No treino a escolha também vira o equipamento salvo; na partida, só a faca. */
  function take(id, gift = false) {
    const ok = weapons.buy(id, gift), slot = slotFor(id), train = !fighting();
    if (gift && !EXTRAS.includes(id)) { if (shown === 'buy') { shop.paint(); if (!ok) shake(id); } return; }
    if (ok && slot && (train || slot === 'knife')) { loadout[slot] = id; save(); weapons.setLoadout(loadout); menuKit.paint(); }
    if (ok && train) { close(); return; }
    if (shown === 'buy') { shop.paint(); shop.preview(hovered?.dataset.id ? hovered : { dataset: { id } }); if (!ok) shake(id); }
  }
  /** Botão direito: devolve o que foi comprado nesta rodada. No treino é tudo grátis e não há o que devolver. */
  function giveBack(id) { if (!fighting()) return; const ok = weapons.sell(id); if (shown === 'buy') { shop.paint(); if (!ok) shake(id); } }
  function shake(id) { const b = document.querySelector(`#shopCols [data-id=${id}]`); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); }
  $('kitMenu').addEventListener('click', (e) => { if (e.target.closest('[data-slot]')) openGear(); menuKit.act(e.target); });

  // ---------- Abrir e fechar ----------
  let match = null; // Destruição; no treino fica parado
  const fighting = () => !!match?.active;
  const canBuy = () => !fighting() || (match.state.canBuy && alive('player'));
  let shown = null; // null | 'buy' | 'chat' | 'end' | 'score' (placar com cursor)
  let people = null, card = null; // perfis (src/perfil.js), só com conta
  let team = false, shopAge = 0;
  const pointer = { x: 0, y: 0 }, cursor = $('cursor');
  let hovered = null;
  function movePointer(dx, dy) {
    pointer.x = Math.min(Math.max(pointer.x + dx, 0), innerWidth - 1);
    pointer.y = Math.min(Math.max(pointer.y + dy, 0), innerHeight - 1);
    cursor.style.transform = `translate(${pointer.x}px,${pointer.y}px)`;
    const b = document.elementFromPoint(pointer.x, pointer.y)?.closest('#shopCols button,#end button,#scoreCard button,#scoreTables tr[data-who],#brTable tr[data-who]') ?? null;
    if (shown === 'score' || shown === 'end') tip(b?.dataset.who ? b : null);
    if (b === hovered) return;
    hovered?.classList.remove('hover'); b?.classList.add('hover'); hovered = b;
    if (shown === 'buy' && b) shop.preview(b);
    if (b && !b.dataset.who) bus.emit('button', { el: b, click: false });
  }
  // ---------- Placar com cursor: quem é quem ----------
  let tipFor = null; // { id, name } da linha debaixo do cursor
  const idOf = (tr) => (tr.dataset.who === 'eu' ? people?.self?.() ?? 'bot' : tr.dataset.who); // 'eu': a própria pessoa no Battle Royale contra bots
  function tip(tr) {
    const box = $('scoreTip'); tipFor = tr ? { id: idOf(tr), name: tr.dataset.name } : null;
    box.hidden = !tr || !!card?.id; if (box.hidden) return;
    const { id, name } = tipFor, who = id !== 'bot' && people ? people.ask(id, () => { if (tipFor?.id === id && !box.hidden) write(); }) : null;
    function write() {
      const c = who?.card; box.replaceChildren(el('b', '', c?.name ?? name), c ? `KD geral ${kd(c)}` : who && !who.error ? 'Carregando...' : 'Indisponível');
      if (c) box.append(el('small', '', `${c.kills} kills e ${c.deaths} mortes em ${c.matches} ${c.matches === 1 ? 'partida' : 'partidas'}`));
      const w = box.offsetWidth, h = box.offsetHeight; box.style.transform = `translate(${Math.min(pointer.x + 22, innerWidth - w - 8)}px,${Math.min(pointer.y + 14, innerHeight - h - 8)}px)`;
    }
    write();
  }
  function clickRow(at) {
    if (card?.act(at)) return;
    const tr = at?.closest('#scoreTables tr[data-who],#brTable tr[data-who]'); if (!tr || idOf(tr) === 'bot' || !card) return;
    $(match?.royale ? 'hud' : shown).append($('scoreCard')); card.open(idOf(tr), tr.dataset.name); tip(null); bus.emit('button', { el: tr, click: true });
  }
  bus.on('scoreCursor', () => { if (!shown && scoreOn) openCursor('score'); });
  function openBuy() {
    if (!canBuy()) { bus.emit('noBuy', { reason: alive('player') ? 'time' : 'dead', id: '' }); return; }
    shop.open();
    openCursor('buy');
  }
  /** Aviso no meio da tela não fica aparecendo por trás do painel. */
  const cover = (name, on) => $('hud').classList.toggle(name, on);
  const panel = (what) => (what === 'score' && match?.royale ? 'brTable' : what); // o Battle Royale tem o próprio placar
  function openCursor(what) {
    shown = what; cover(what === 'end' ? 'ended' : 'covered', true);
    $(panel(what)).hidden = false; cursor.removeAttribute('hidden'); // SVG não tem a propriedade hidden
    pointer.x = innerWidth / 2; pointer.y = innerHeight / 2; movePointer(0, 0);
    input.setUi('cursor');
    bus.emit('ui', { kind: 'open' });
  }
  function openChat(forTeam) {
    shown = 'chat'; team = forTeam;
    $('chatTo').textContent = team ? 'Equipe' : 'Todos';
    $('chatForm').hidden = false; $('chat').classList.add('on');
    input.setUi('typing');
    $('chatText').value = ''; $('chatText').focus({ preventScroll: true });
    bus.emit('ui', { kind: 'open' });
  }
  function close(silent = false) {
    if (!shown) return;
    card?.close(); tip(null);
    if (shown === 'chat') { $('chatText').blur(); $('chatForm').hidden = true; $('chat').classList.remove('on'); }
    else { if (panel(shown) === shown) $(shown).hidden = true; cover('covered', false); cover('ended', false); cursor.setAttribute('hidden', ''); hovered?.classList.remove('hover'); hovered = null; }
    shown = null;
    input.setUi(null);
    if (!silent) bus.emit('ui', { kind: 'close' });
  }
  bus.on('uiMove', (e) => movePointer(e.x, e.y));
  bus.on('uiEsc', (e) => { if (shown === 'buy' || shown === 'chat' || shown === 'score') { close(); e.handled = true; } });
  bus.on('uiClick', (e) => {
    const at = document.elementFromPoint(pointer.x, pointer.y);
    if (shown === 'buy') shop.act(at, e);
    else if (shown === 'score') { if (e?.right) close(); else clickRow(at); }
    else if (shown === 'end' && !e?.right && at?.closest('#scoreTables,#scoreCard')) clickRow(at);
    else if (shown === 'end' && !e?.right && at?.closest('#end button')) { bus.emit('button', { el: at.closest('button'), click: true }); choose(at.closest('button').id); }
  });
  bus.on('uiDigit', ({ n, ctrl }) => { if (shown === 'buy') shop.digit(n, ctrl); });

  // ---------- Chat ----------
  // O que se escreve sai em `chat { text, team }`; o dos outros chega em `chatIn { name, text, team, side }`. É texto de estranhos: só textContent.
  const lines = [];
  function line(name, text, forTeam, side) {
    const li = el('li', `${forTeam ? 'team ' : ''}${side ?? ''}`);
    li.append(el('b', '', `${forTeam ? '[Equipe] ' : ''}${name}: `), text);
    $('chatLog').append(li);
    lines.push({ li, t: CHAT_TIME });
    if (lines.length > CHAT_MAX) lines.shift().li.remove();
  }
  function say(text, forTeam) {
    line('Você', text, forTeam);
    bus.emit('chat', { text, team: forTeam });
  }
  bus.on('chatIn', (e) => { const text = String(e.text ?? '').slice(0, 120).trim(); if (text) line(String(e.name ?? 'Jogador').slice(0, 24), text, !!e.team, e.side === 'tr' || e.side === 'ct' ? e.side : ''); });
  $('chatText').addEventListener('keydown', (e) => {
    if (e.isComposing || (e.code !== 'Enter' && e.code !== 'NumpadEnter')) return;
    e.preventDefault();
    const text = $('chatText').value.trim();
    if (text) say(text, team);
    close(!!text);
  });
  $('chatForm').addEventListener('submit', (e) => e.preventDefault());

  // ---------- Placar ----------
  const me = { kills: 0, heads: 0, damage: 0, shots: 0, hits: 0 };
  const alive = (who) => (who === 'player' ? player?.state.alive !== false : who.alive);
  let player = null;
  bus.on('shot', () => { me.shots++; });
  bus.on('hit', (h) => {
    const by = h.by === undefined ? 'player' : h.by;
    if (!by) return; // a C4 não é de ninguém
    if (by !== 'player') return;
    if (!h.blast && CONFIG.weapons[weapons.state.id]?.kind === 'gun') me.hits++;
    if (h.character.team === 'ally') return;
    me.damage += h.damage;
    if (h.killed) { me.kills++; if (h.part === 'head') me.heads++; }
  });
  let scoreOn = false, scoreAge = 0;
  function row(cells, cls, who, name) { const tr = el('tr', cls); tr.dataset.who = who; tr.dataset.name = name; if (tipFor && shown && who !== 'bot' && tipFor.id === who) { tr.classList.add('hover'); hovered = tr; } for (const c of cells) tr.append(el('td', '', c)); return tr; }
  function paintScore() {
    const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–'), m = fighting() ? match.state : null;
    const ally = $('scoreAlly'), enemy = $('scoreEnemy'), foeSide = m?.side === 'tr' ? 'ct' : 'tr';
    $('allyHead').textContent = m ? `${m.side.toUpperCase()}, seu time` : 'Aliados'; $('enemyHead').textContent = m ? `${foeSide.toUpperCase()}, inimigos` : 'Inimigos';
    $('scoreTitle').textContent = m ? `Placar: ${m.score[m.side]} a ${m.score[foeSide]}` : 'Placar';
    $('scoreTables').classList.toggle('train', !m); $('scoreTop').hidden = !m;
    if (m) for (const [id, v] of [['topUs', `${m.side.toUpperCase()} · seu time`], ['topThem', `${foeSide.toUpperCase()} · inimigos`], ['topUsScore', m.score[m.side]], ['topThemScore', m.score[foeSide]], ['topRound', `Rodada ${m.round}`]]) $(id).textContent = v;
    const done = m && (m.phase === 'over' || m.phase === 'end'); // no fim da rodada o dinheiro do inimigo aparece
    const cells = (name, k, money, ping) => [name, k.kills || 0, k.assists || 0, k.deaths || 0, money, ping];
    const mine = m?.selfName ? `${m.selfName} (você)` : 'Você', ms = (p) => (p == null ? '–' : `${Math.round(p)} ms`);
    const rows = [[me, row(cells(mine, m ? m.me : me, m ? cash(m.money) : '', m ? ms(m.me.ping) : ''), `me${alive('player') || m?.phase === 'end' ? '' : ' out'}`, m?.selfId || people?.self() || 'bot', m?.selfName || 'Você'), m ? m.me.kills : 0]], foes = [];
    for (const c of characters.list) {
      const near = c.team === 'ally', money = !m || c.money === undefined ? '–' : near || done ? cash(c.money) : 'oculto';
      (near ? rows : foes).push([c, row(cells(c.name, m ? c : { deaths: c.deaths }, money, c.ping == null ? 'bot' : ms(c.ping)), c.alive || m?.phase === 'end' ? '' : 'out', c.net && !c.bot ? c.id : 'bot', c.name), c.kills || 0]);
    }
    const order = (list) => (m ? list.sort((a, b) => b[2] - a[2]) : list).map((r) => r[1]);
    ally.replaceChildren(...order(rows)); enemy.replaceChildren(...order(foes));
    if (m && m.phase !== 'end') for (const body of [ally, enemy]) for (const tr of body.children) if (tr.classList.contains('out')) tr.firstChild.append(el('small', '', 'morto'));
    $('scoreHow').textContent = shown === 'score' ? 'Clique num nome para ver o perfil. Botão direito, Esc ou Tab fecha.' : 'Botão direito: soltar o cursor';
    $('scoreSum').textContent = `${m ? `Rodada ${m.round}, vence quem fizer ${m.need} · ` : ''}Dano ${Math.round(me.damage)} · Precisão ${pct(me.hits, me.shots)} · Na cabeça ${pct(me.heads, m ? m.me.kills : me.kills)} das kills`;
  }

  // ---------- Fim de partida: usa as mesmas tabelas do placar e o cursor desenhado ----------
  function openEnd() {
    const s = match.state, won = !s.expelled && s.score[s.side] > s.score[s.side === 'tr' ? 'ct' : 'tr'];
    paintScore();
    $('end').className = won ? 'win' : 'lose';
    $('endTitle').textContent = s.expelled ? 'Expulso' : won ? 'Vitória' : 'Derrota';
    $('endScore').textContent = `${s.score[s.side]} a ${s.score[s.side === 'tr' ? 'ct' : 'tr']}`;
    if (s.expelled) $('scoreSum').textContent = 'Você matou 4 aliados e saiu desta partida.';
    $('endBody').append($('scoreTables'));
    for (const id of ['again', 'leave']) $(id).hidden = !!s.online; $('backRoom').hidden = !s.online; // online a partida é da sala: só se volta para ela
    openCursor('end');
  }
  function choose(id) { // o clique já foi consumido pela captura do mouse: chama a ação direto
    if (id === 'leave' || id === 'backRoom') { close(true); input.release(); onExit?.(); } else { close(true); onRestart?.(); }
  }

  function fade(dt) { for (const l of lines) if (l.t > 0 && (l.t -= dt) <= 0) l.li.classList.add('old'); }
  return {
    me, menuKit,
    get shown() { return shown; },
    start() { menuKit.paint(); menuKit.icons(); shop.icons(); },
    close,
    setMatch(m, pl) { match = m; player = pl; },
    setPeople(p) { people = p; card = p.panel($('scoreCard')); },
    update(dt) {
      const ended = fighting() && match.state.phase === 'end';
      if (ended ? shown !== 'end' : shown === 'end') { close(true); if (ended) openEnd(); }
      if (shown === 'end') return;
      if (match?.royale) { if (shown === 'score' && (input.pressed('score') || !$('brEnd').hidden)) close(); scoreOn = shown === 'score' || (input.isDown('score') && !shown); if (shown === 'score' && hovered && !hovered.isConnected) movePointer(0, 0); if (!shown && input.pressed('chatAll')) openChat(false); fade(dt); return; } // Battle Royale: sem loja, e o placar é o dele
      if (shown === 'buy' && !canBuy()) close();
      if (shown === 'buy' && (shopAge += dt) > 0.1) { shopAge = 0; shop.paint(); }
      if (shown === 'buy' ? input.pressed('buy') : !shown && input.pressed('buy')) { if (shown) close(); else openBuy(); }
      else if (!shown && input.pressed('chatTeam')) openChat(true);
      else if (!shown && input.pressed('chatAll')) openChat(false);
      if (shown === 'score' && input.pressed('score')) close();
      const want = shown === 'score' || (input.isDown('score') && !shown);
      if (want !== scoreOn) { tip(null); scoreOn = want; if (want) $('score').prepend($('scoreTitle'), $('scoreTables')); $('score').hidden = !want; cover('covered', want || shown === 'buy'); scoreAge = 1; }
      if (scoreOn && (scoreAge += dt) > 0.25) { scoreAge = 0; paintScore(); }
      fade(dt);
    },
    reset() {
      close(true);
      me.kills = me.heads = me.damage = me.shots = me.hits = 0;
      scoreOn = false; $('score').hidden = true; cover('covered', false);
    },
  };
}
