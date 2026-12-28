// Telas por cima do jogo: slots com inventário (tela inicial e compra no B), placar (Tab) e chat (Y e T).
// Na compra o mouse continua preso ao jogo: o cursor é desenhado aqui, e nada precisa ser recapturado ao fechar.
import { CONFIG } from './config.js';
import { createInfo } from './info.js';

const $ = (id) => document.getElementById(id);
const SLOTS = Object.keys(CONFIG.slots);
const NAMES = { primary: 'Principal', pistol: 'Pistola', knife: 'Faca', he: 'Explosiva', flash: 'Flashbang' };
const CHAT_TIME = 9, CHAT_MAX = 6;

function describe(id) {
  const w = CONFIG.weapons[id];
  if (w.kind === 'gun') return `Tronco ${w.torso} · ${w.mag} balas · ${w.auto ? 'automática' : w.boltTime ? 'ferrolho' : 'tiro a tiro'}`;
  if (w.kind === 'knife') return `Rápido ${w.quick.damage} · Forte ${w.heavy.damage}`;
  const count = CONFIG.training.infinite ? 'Infinita no treino' : `${w.count} unidades`;
  return `${count} · ${id === 'he' ? 'dano em área' : 'cega quem olhar'}`;
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function createOverlays({ bus, input, weapons, characters, settings, save, drawIcon, openGear }) {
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
      b.append(el('kbd', '', i + 1), icon(id), el('strong', '', CONFIG.weapons[id].name), el('small', '', describe(id)));
      items.append(b); itemEls[id] = { s, b };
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
      preview(b) { info.show(b?.dataset.id ?? loadout[slot]); }, // compra: passar o cursor mostra a ficha antes de escolher
      icons() { for (const c of items.querySelectorAll('canvas')) drawIcon(c.dataset.icon, c); },
    };
  }
  const menuKit = createKit($('kitMenu'), () => { menuKit.paint(); buyKit.paint(); });
  const buyKit = createKit($('kitBuy'), (id) => { weapons.buy(id); menuKit.paint(); buyKit.paint(); close(); });
  $('kitMenu').addEventListener('click', (e) => { if (e.target.closest('[data-slot]')) openGear(); menuKit.act(e.target); });

  // ---------- Abrir e fechar ----------
  let shown = null; // null | 'buy' | 'chat'
  let digits = 0, team = false;
  const pointer = { x: 0, y: 0 }, cursor = $('cursor');
  let hovered = null;
  function movePointer(dx, dy) {
    pointer.x = Math.min(Math.max(pointer.x + dx, 0), innerWidth - 1);
    pointer.y = Math.min(Math.max(pointer.y + dy, 0), innerHeight - 1);
    cursor.style.transform = `translate(${pointer.x}px,${pointer.y}px)`;
    const b = document.elementFromPoint(pointer.x, pointer.y)?.closest('#buy button') ?? null;
    if (b === hovered) return;
    hovered?.classList.remove('hover'); b?.classList.add('hover'); hovered = b;
    buyKit.preview(b);
  }
  function openBuy() {
    shown = 'buy'; digits = 0;
    $('buy').hidden = false; cursor.removeAttribute('hidden'); // SVG não tem a propriedade hidden
    buyKit.pickSlot(weapons.state.slot);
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
    else { $('buy').hidden = true; cursor.setAttribute('hidden', ''); hovered?.classList.remove('hover'); hovered = null; }
    shown = null;
    input.setUi(null);
    if (!silent) bus.emit('ui', { kind: 'close' });
  }
  bus.on('uiMove', (e) => movePointer(e.x, e.y));
  bus.on('uiClick', () => { if (shown === 'buy') buyKit.act(document.elementFromPoint(pointer.x, pointer.y)); });
  // Números: primeiro o slot, depois a arma, como nos CS antigos. Slot de um item só compra direto.
  bus.on('uiDigit', ({ n }) => {
    if (shown !== 'buy') return;
    if (digits === 0) {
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
  const harm = new Map(); // personagem -> dano recebido
  bus.on('shot', () => { me.shots++; });
  bus.on('hit', (h) => {
    if (!h.blast && CONFIG.weapons[weapons.state.id].kind === 'gun') me.hits++;
    harm.set(h.character, (harm.get(h.character) || 0) + h.damage);
    if (h.character.team === 'ally') return;
    me.damage += h.damage;
    if (h.killed) { me.kills++; if (h.part === 'head') me.heads++; }
  });
  let scoreOn = false, scoreAge = 0;
  function row(cells, cls) { const tr = el('tr', cls); for (const c of cells) tr.append(el('td', '', c)); return tr; }
  function paintScore() {
    const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
    const ally = $('scoreAlly'), enemy = $('scoreEnemy');
    ally.replaceChildren(row(['Você', me.kills, 0, me.heads, Math.round(me.damage)], 'me'));
    enemy.replaceChildren();
    for (const c of characters.list) (c.team === 'ally' ? ally : enemy).append(row([c.name, 0, c.deaths, 0, 0], c.alive ? '' : 'out'));
    $('scoreSum').textContent = `Precisão ${pct(me.hits, me.shots)} · Na cabeça ${pct(me.heads, me.kills)} das kills`;
  }

  return {
    me, menuKit,
    get shown() { return shown; },
    start() { menuKit.paint(); buyKit.paint(); menuKit.icons(); buyKit.icons(); },
    close,
    update(dt) {
      if (shown === 'buy' ? input.pressed('buy') : !shown && input.pressed('buy')) { if (shown) close(); else openBuy(); }
      else if (!shown && input.pressed('chatTeam')) openChat(true);
      else if (!shown && input.pressed('chatAll')) openChat(false);
      const want = input.isDown('score') && !shown;
      if (want !== scoreOn) { scoreOn = want; $('score').hidden = !want; scoreAge = 1; }
      if (scoreOn && (scoreAge += dt) > 0.25) { scoreAge = 0; paintScore(); }
      for (let i = lines.length - 1; i >= 0; i--) {
        const l = lines[i]; if (l.t <= 0) continue;
        l.t -= dt; if (l.t <= 0) l.li.classList.add('old');
      }
    },
    reset() {
      close(true);
      me.kills = me.heads = me.damage = me.shots = me.hits = 0; harm.clear();
      scoreOn = false; $('score').hidden = true;
    },
  };
}
