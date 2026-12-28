// Telas por cima do jogo: slots com inventário (tela inicial e compra no B), placar (Tab) e chat (Y e T).
// Na compra o mouse continua preso ao jogo: o cursor é desenhado aqui, e nada precisa ser recapturado ao fechar.
import { CONFIG } from './config.js';
import { createInfo } from './info.js';

const $ = (id) => document.getElementById(id);
const SLOTS = Object.keys(CONFIG.slots);
const NAMES = { primary: 'Principal', pistol: 'Pistola', knife: 'Faca', he: 'Explosiva', flash: 'Flashbang' };
const CHAT_TIME = 9, CHAT_MAX = 6;

function describe(id, free = CONFIG.training.infinite) {
  const w = CONFIG.weapons[id];
  if (w.kind === 'gun') return `Tronco ${w.torso} · ${w.mag} balas · ${w.auto ? 'automática' : w.boltTime ? 'ferrolho' : 'tiro a tiro'}`;
  if (w.kind === 'knife') return `Rápido ${w.quick.damage} · Forte ${w.heavy.damage}`;
  const count = free ? 'Infinita no treino' : `$ ${CONFIG.modes.destruicao.prices[id]}`;
  return `${count} · ${id === 'he' ? 'dano em área' : 'cega quem olhar'}`;
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function createOverlays({ bus, input, weapons, characters, settings, save, drawIcon, openGear, onRestart, onExit }) {
  // ---------- Slots e inventário ----------
  const loadout = {};
  for (const s of SLOTS) loadout[s] = CONFIG.slots[s].includes(settings.loadout?.[s]) ? settings.loadout[s] : CONFIG.slots[s][0];
  settings.loadout = loadout;
  weapons.setLoadout(loadout);

  function createKit(root, onPick) {
    let slot = 'primary';
    const list = el('div', 'slots'), bag = el('div', 'bag'), title = el('h3'), items = el('div', 'items'), sheet = el('aside', 'sheet'), chest = el('div', 'case');
    bag.append(title, items); chest.append(bag, sheet); root.append(list, chest);
    const info = createInfo(sheet);
    const icon = (id) => { const c = el('canvas'); c.width = 260; c.height = 104; c.dataset.icon = id; return c; };
    const slotEls = SLOTS.map((s, i) => {
      const b = el('button'); b.type = 'button'; b.dataset.slot = s;
      const name = el('strong'), pic = el('span', 'pic');
      b.append(el('kbd', '', i + 1), el('small', '', NAMES[s]), name, pic); list.append(b);
      return { s, b, name, pic, id: '' };
    });
    const itemEls = {};
    for (const s of SLOTS) CONFIG.slots[s].forEach((id, i) => {
      const b = el('button'); b.type = 'button'; b.dataset.id = id;
      const note = el('small', '', describe(id));
      b.append(el('kbd', '', i + 1), icon(id), el('strong', '', CONFIG.weapons[id].name), note);
      items.append(b); itemEls[id] = { s, b, note };
    });
    function paint() {
      for (const e of slotEls) {
        e.b.setAttribute('aria-pressed', e.s === slot);
        if (e.id !== loadout[e.s]) { e.id = loadout[e.s]; e.name.textContent = CONFIG.weapons[e.id].name; const c = icon(e.id); e.pic.replaceChildren(c); drawIcon(e.id, c); }
      }
      title.textContent = `Inventário: ${NAMES[slot].toLowerCase()}`;
      for (const id in itemEls) { const e = itemEls[id]; e.b.hidden = e.s !== slot; e.b.setAttribute('aria-pressed', loadout[e.s] === id); }
      info.show(loadout[slot]);
    }
    function pickSlot(s) { slot = s; paint(); }
    function pickItem(id) { loadout[itemEls[id].s] = id; save(); weapons.setLoadout(loadout); onPick(id); }
    return {
      paint, pickSlot,
      get slot() { return slot; },
      act(target) {
        const b = target?.closest?.('[data-slot],[data-id]');
        if (!b || !root.contains(b)) return;
        if (b.dataset.slot) pickSlot(b.dataset.slot); else pickItem(b.dataset.id);
      },
      pickItem,
      /** Treino: granada e reserva infinitas. Partida: contadas. */
      setFree(free) { for (const id in itemEls) itemEls[id].note.textContent = describe(id, free); info.setFree(free); },
      preview(b) { info.show(b?.dataset.id ?? loadout[slot]); }, // compra: passar o cursor mostra a ficha antes de escolher
      icons() { for (const c of items.querySelectorAll('canvas')) drawIcon(c.dataset.icon, c); },
    };
  }
  const menuKit = createKit($('kitMenu'), () => { menuKit.paint(); buyKit.paint(); });
  const buyKit = createKit($('kitBuy'), (id) => {
    const ok = weapons.buy(id), stay = fighting() && (id === 'he' || id === 'flash' || !ok);
    menuKit.paint(); buyKit.paint(); purse();
    if (!stay) close(); // na partida ainda dá para gastar o resto
  });
  $('buyKit').addEventListener('click', buyDefuse);
  function buyDefuse() { match.buyKit(); purse(); }
  /** Dinheiro, kit e motivo do que não dá para comprar. */
  function purse() {
    const m = fighting() ? match.state : null;
    $('purse').hidden = !m;
    if (!m) return;
    $('money').textContent = `$ ${m.money}`;
    $('buyKit').hidden = m.side !== 'ct';
    $('buyKit').disabled = m.kit || m.money < m.prices.kit;
    $('buyKitText').textContent = m.kit ? 'Kit de desarme comprado' : `Kit de desarme, $ ${m.prices.kit}: desarma em 4 s em vez de 8`;
  }
  $('kitMenu').addEventListener('click', (e) => { if (e.target.closest('[data-slot]')) openGear(); menuKit.act(e.target); });

  // ---------- Abrir e fechar ----------
  let match = null; // Destruição; no treino fica parado
  const fighting = () => !!match?.active;
  const canBuy = () => !fighting() || (match.state.canBuy && alive('player'));
  let shown = null; // null | 'buy' | 'chat' | 'end'
  let digits = 0, team = false;
  const pointer = { x: 0, y: 0 }, cursor = $('cursor');
  let hovered = null;
  function movePointer(dx, dy) {
    pointer.x = Math.min(Math.max(pointer.x + dx, 0), innerWidth - 1);
    pointer.y = Math.min(Math.max(pointer.y + dy, 0), innerHeight - 1);
    cursor.style.transform = `translate(${pointer.x}px,${pointer.y}px)`;
    const b = document.elementFromPoint(pointer.x, pointer.y)?.closest('#buy button,#end button') ?? null;
    if (b === hovered) return;
    hovered?.classList.remove('hover'); b?.classList.add('hover'); hovered = b;
    if (shown === 'buy') buyKit.preview(b);
  }
  function openBuy() {
    if (!canBuy()) { bus.emit('noBuy'); return; }
    digits = 0; buyRules(); purse();
    buyKit.pickSlot(SLOTS.includes(weapons.state.slot) ? weapons.state.slot : 'primary');
    openCursor('buy');
  }
  function buyRules() {
    const m = fighting();
    if (m === buyRules.last) return;
    buyRules.last = m;
    $('buyRule').textContent = m ? 'Armas grátis; granadas e kit custam dinheiro. Só no começo da rodada.' : 'No treino é tudo grátis.';
    buyKit.setFree(!m);
  }
  /** Aviso no meio da tela não fica aparecendo por trás do painel. */
  const cover = (name, on) => $('hud').classList.toggle(name, on);
  function openCursor(what) {
    shown = what; cover(what === 'end' ? 'ended' : 'covered', true);
    $(what).hidden = false; cursor.removeAttribute('hidden'); // SVG não tem a propriedade hidden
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
    if (shown === 'chat') { $('chatText').blur(); $('chatForm').hidden = true; $('chat').classList.remove('on'); }
    else { $(shown).hidden = true; cover('covered', false); cover('ended', false); cursor.setAttribute('hidden', ''); hovered?.classList.remove('hover'); hovered = null; }
    shown = null;
    input.setUi(null);
    if (!silent) bus.emit('ui', { kind: 'close' });
  }
  bus.on('uiMove', (e) => movePointer(e.x, e.y));
  bus.on('uiClick', () => {
    const at = document.elementFromPoint(pointer.x, pointer.y);
    if (shown === 'buy') { if (at?.closest('#buyKit')) buyDefuse(); else buyKit.act(at); }
    else if (shown === 'end' && at?.closest('#end button')) choose(at.closest('button').id);
  });
  // Números: primeiro o slot, depois a arma, como nos CS antigos. Slot de um item só compra direto.
  bus.on('uiDigit', ({ n }) => {
    if (shown !== 'buy') return;
    if (digits === 0) {
      if (n === 6 && fighting() && match.state.side === 'ct') { buyDefuse(); return; }
      if (!SLOTS[n - 1]) return;
      buyKit.pickSlot(SLOTS[n - 1]);
      if (CONFIG.slots[SLOTS[n - 1]].length === 1) buyKit.pickItem(CONFIG.slots[SLOTS[n - 1]][0]); else digits = 1;
    } else { const id = CONFIG.slots[buyKit.slot][n - 1]; if (id) buyKit.pickItem(id); }
  });

  // ---------- Chat (só nesta tela: ainda não existe partida online) ----------
  const lines = [];
  function say(text, forTeam) {
    const li = el('li', forTeam ? 'team' : '');
    li.append(el('b', '', forTeam ? '[Equipe] Você: ' : 'Você: '), text);
    $('chatLog').append(li);
    lines.push({ li, t: CHAT_TIME });
    if (lines.length > CHAT_MAX) lines.shift().li.remove();
    bus.emit('chat', { team: forTeam });
  }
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
  const others = new Map(); // nome do bot (o corpo muda na troca de lado) -> { heads, damage } que ele fez (só na partida)
  const alive = (who) => (who === 'player' ? player?.state.alive !== false : who.alive);
  let player = null;
  bus.on('shot', () => { me.shots++; });
  bus.on('hit', (h) => {
    const by = h.by === undefined ? 'player' : h.by;
    if (!by) return; // a C4 não é de ninguém
    const foe = by === 'player' ? h.character.team !== 'ally' : by.team !== h.character.team;
    if (by !== 'player') {
      if (!foe) return;
      let o = others.get(by.name); if (!o) others.set(by.name, o = { heads: 0, damage: 0 });
      o.damage += h.damage; if (h.killed && h.part === 'head') o.heads++;
      return;
    }
    if (!h.blast && CONFIG.weapons[weapons.state.id]?.kind === 'gun') me.hits++;
    if (!foe) return;
    me.damage += h.damage;
    if (h.killed) { me.kills++; if (h.part === 'head') me.heads++; }
  });
  bus.on('playerHurt', (h) => { // dano dos bots no jogador
    if (!h.by || h.by === 'player' || h.by.team === 'ally') return;
    let o = others.get(h.by.name); if (!o) others.set(h.by.name, o = { heads: 0, damage: 0 });
    o.damage += h.amount; if (h.health <= 0 && h.part === 'head') o.heads++;
  });
  let scoreOn = false, scoreAge = 0;
  function row(cells, cls) { const tr = el('tr', cls); for (const c of cells) tr.append(el('td', '', c)); return tr; }
  function paintScore() {
    const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–'), m = fighting() ? match.state : null;
    const ally = $('scoreAlly'), enemy = $('scoreEnemy'), foeSide = m?.side === 'tr' ? 'ct' : 'tr';
    $('allyHead').textContent = m ? `${m.side.toUpperCase()}, seu time` : 'Aliados'; $('enemyHead').textContent = m ? `${foeSide.toUpperCase()}, inimigos` : 'Inimigos';
    $('scoreTitle').textContent = m ? `Placar: ${m.score[m.side]} a ${m.score[foeSide]}` : 'Placar';
    ally.replaceChildren(row(['Você', m ? m.me.kills : me.kills, m ? m.me.deaths : 0, me.heads, Math.round(me.damage)], alive('player') || m?.phase === 'end' ? 'me' : 'me out'));
    enemy.replaceChildren();
    const list = m ? [...characters.list].sort((a, b) => (b.kills || 0) - (a.kills || 0)) : characters.list;
    for (const c of list) { const o = others.get(c.name); (c.team === 'ally' ? ally : enemy).append(row([c.name, m ? c.kills || 0 : 0, c.deaths, o?.heads ?? 0, Math.round(o?.damage ?? 0)], c.alive || m?.phase === 'end' ? '' : 'out')); }
    if (m && m.phase !== 'end') for (const body of [ally, enemy]) for (const tr of body.children) if (tr.classList.contains('out')) tr.firstChild.append(el('small', '', 'morto'));
    $('scoreSum').textContent = `${m ? `Rodada ${m.round}, vence quem fizer ${m.need} · ` : ''}Precisão ${pct(me.hits, me.shots)} · Na cabeça ${pct(me.heads, m ? m.me.kills : me.kills)} das kills`;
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
    openCursor('end');
  }
  function choose(id) { // o clique já foi consumido pela captura do mouse: chama a ação direto
    if (id === 'leave') { close(true); input.release(); onExit?.(); } else { close(true); onRestart?.(); }
  }

  return {
    me, menuKit,
    get shown() { return shown; },
    start() { menuKit.paint(); buyKit.paint(); menuKit.icons(); buyKit.icons(); },
    close,
    setMatch(m, pl) { match = m; player = pl; },
    update(dt) {
      const ended = fighting() && match.state.phase === 'end';
      if (ended ? shown !== 'end' : shown === 'end') { close(true); if (ended) openEnd(); }
      if (shown === 'end') return;
      if (shown === 'buy' && !canBuy()) close();
      if (shown === 'buy' ? input.pressed('buy') : !shown && input.pressed('buy')) { if (shown) close(); else openBuy(); }
      else if (!shown && input.pressed('chatTeam')) openChat(true);
      else if (!shown && input.pressed('chatAll')) openChat(false);
      const want = input.isDown('score') && !shown;
      if (want !== scoreOn) { scoreOn = want; if (want) $('score').prepend($('scoreTitle'), $('scoreTables')); $('score').hidden = !want; cover('covered', want || shown === 'buy'); scoreAge = 1; }
      if (scoreOn && (scoreAge += dt) > 0.25) { scoreAge = 0; paintScore(); }
      for (let i = lines.length - 1; i >= 0; i--) {
        const l = lines[i]; if (l.t <= 0) continue;
        l.t -= dt; if (l.t <= 0) l.li.classList.add('old');
      }
    },
    reset() {
      close(true);
      me.kills = me.heads = me.damage = me.shots = me.hits = 0; others.clear();
      scoreOn = false; $('score').hidden = true; cover('covered', false);
    },
  };
}
