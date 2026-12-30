// Mochila do Battle Royale (Tab): o que está perto, o que eu levo e o que eu visto. Arrasta de um lado para o outro, como no PUBG.
// O mouse continua preso ao jogo: o cursor é desenhado aqui, e dá para andar com ela aberta.
import { CONFIG } from '../config.js';
import { NADES, SUPPLIES, TIERS, VESTS, HELMETS, CALIBERS, caliber, itemName, itemTier, weigh, kilos } from './regras.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const COLORS = { mm9: '#d6c25a', c556: '#6fae5a', c762: '#cf6a3a', c50: '#e0523f' };
export const PICTURES = { // desenhos simples, 40 × 40
  ammo: (c) => `<rect x="6" y="14" width="28" height="19" rx="2" fill="#4d5440"/><rect x="6" y="19" width="28" height="6" fill="${c}"/><path d="M12 14V8l2-3 2 3v6zm6 0V8l2-3 2 3v6zm6 0V8l2-3 2 3v6z" fill="#d9b45c"/>`,
  bandagem: '<rect x="7" y="11" width="26" height="18" rx="8" fill="#e6e4dc"/><path d="M18 14h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#d23b2a"/>', avancada: '<rect x="5" y="10" width="30" height="21" rx="3" fill="#e6e4dc"/><path d="M17 13h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#2f7dd6"/>',
  kit: '<path d="M14 11V7h12v4" fill="none" stroke="#e6e4dc" stroke-width="2.5"/><rect x="4" y="11" width="32" height="22" rx="3" fill="#c4301f"/><path d="M17 14h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#fff"/>', energetico: '<rect x="13" y="5" width="14" height="30" rx="3" fill="#2fb56a"/><path d="M22 10l-7 11h5l-2 9 8-12h-5z" fill="#ffe935"/>',
  he: '<path d="M16 6h8v5h-8z" fill="#9aa1a7"/><path d="M23 7l8 4-2 8" fill="none" stroke="#c9ced3" stroke-width="2.5"/><circle cx="20" cy="23" r="11.5" fill="#6d8049"/><path d="M9 23h22M20 12v23M12 16q8 5 16 0M12 30q8-5 16 0" stroke="#465530" stroke-width="1.6" fill="none"/>',
  flash: '<path d="M16 4h8v5h-8z" fill="#9aa1a7"/><path d="M23 5l7 4-1 8" fill="none" stroke="#c9ced3" stroke-width="2.5"/><rect x="13" y="9" width="14" height="26" rx="3" fill="#c9ced3"/><path d="M13 15h14v3H13zM13 27h14v3H13z" fill="#3f9bff"/>',
  smoke: '<path d="M16 4h8v5h-8z" fill="#9aa1a7"/><path d="M23 5l7 4-1 8" fill="none" stroke="#c9ced3" stroke-width="2.5"/><rect x="12" y="9" width="16" height="26" rx="3" fill="#7d8b80"/><path d="M12 17h16v5H12z" fill="#e6e4dc"/>',
  vest: '<path d="M10 6l5 2q5 4 10 0l5-2 4 9-4 3v16H10V18l-4-3z" fill="currentColor"/><path d="M14 22h12v7H14z" fill="#0005"/>', helmet: '<path d="M5 26q0-17 15-17t15 17l-5 1v5h-4v-5H9z" fill="currentColor"/>',
};

const P = PICTURES;
/** act: { near() → itens ao alcance, take(it, slot), wield(slot), swap(), drop(what), use(id), slots() → { primary, pistol, knife }, ammo, pool, bag, me() } */
export function createBackpack({ bus, input, act, drawIcon, keys }) {
  const root = el('section'); root.id = 'brPack'; root.hidden = true; root.setAttribute('aria-label', 'Mochila');
  root.innerHTML = '<div class="near" data-zone="near"><h2>Perto de você</h2><div class="list"></div></div><div class="mine" data-zone="bag"><h2>Mochila</h2><p class="kg"><span>Peso</span><b></b></p><div class="bar"><i></i></div><div class="list"></div></div><div class="worn"><h2>Em uso</h2><div class="gun" data-zone="primary"></div><div class="gun" data-zone="pistol"></div><div class="row"><div data-zone="knife"></div><div data-zone="vest"></div><div data-zone="helmet"></div></div></div><p class="how"></p><div class="menu" role="menu" hidden></div>';
  const mouse = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); mouse.setAttribute('viewBox', '0 0 24 24'); mouse.id = 'brCursor'; mouse.innerHTML = '<path d="M2 1v18l5-4.6L10.4 22l3.4-1.5-3.4-7.3H17z"/>'; mouse.style.display = 'none';
  const ghost = el('div'); ghost.id = 'brGhost'; ghost.hidden = true; document.body.append(root, ghost, mouse);
  const kg = root.querySelector('.kg b'), bar = root.querySelector('.bar i'); const [near, mine] = root.querySelectorAll('.list'), zones = Object.fromEntries([...root.querySelectorAll('.worn [data-zone]')].map((e) => [e.dataset.zone, e]));
  const how = root.querySelector('.how'), menu = root.querySelector('.menu'); let busy = false, sayT = 0, picked = null;
  let open = false, x = 0, y = 0, held = null, moved = 0, was = '', again = 0;
  const icons = new Map(); // as armas são desenhadas uma vez só e copiadas
  function picture(it) {
    if (it.kind === 'gun' || it.kind === 'knife') { let c = icons.get(it.what); if (!c || it.kind === 'knife') { c = el('canvas'); c.width = 260; c.height = 104; drawIcon(it.what, c); icons.set(it.what, c); } const d = el('canvas'); d.width = 260; d.height = 104; d.getContext('2d').drawImage(c, 0, 0); return d; }
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 40 40'); s.innerHTML = it.kind === 'ammo' ? P.ammo(COLORS[it.what]) : P[it.kind] ?? P[it.what] ?? ''; s.style.color = TIERS[itemTier(it)].color; return s;
  }
  function card(it, from, sub = '', data = {}) {
    const b = el('div', 'it'); b._it = it; b._from = from; Object.assign(b, data); b.style.setProperty('--tier', TIERS[itemTier(it)].color);
    const t = el('p'); t.append(el('b', '', it.kind === 'ammo' ? `Munição ${CALIBERS[it.what]}` : itemName(it)), el('span', '', sub)); b.append(picture(it), t); return b;
  }
  const tag = (it) => (it.kind === 'ammo' ? `${it.n} balas, ${kilos(weigh(it))}` : it.kind === 'med' ? `${TIERS[itemTier(it)].name}, ${kilos(weigh(it))}` : it.kind === 'nade' ? `${TIERS[itemTier(it)].name}, ${kilos(weigh(it))}` : it.kind === 'gun' ? `${TIERS[itemTier(it)].name}, usa ${CALIBERS[caliber(it.what)]}` : it.kind === 'vest' && it.left ? `${Math.round(it.left / VESTS[it.what].wear * 100)}%` : TIERS[itemTier(it)].name);
  function paint(force) {
    const list = act.near(), own = act.slots(), me = act.me(), hand = act.hand();
    const key = JSON.stringify([list.map((i) => i.id), own, act.pool, act.bag, act.nades(), me.vest, me.helmet, hand, own.primary && act.ammo[own.primary].mag, own.pistol && act.ammo[own.pistol].mag]); if (!force && key === was) return; was = key;
    { const w = act.weight(), l = act.limit(); kg.textContent = `${kilos(w)} de ${kilos(l)}`; bar.style.transform = `scaleX(${Math.min(1, w / l)})`; bar.classList.toggle('full', w > l * 0.92); }
    near.replaceChildren(...list.map((it) => card(it, 'near', tag(it)))); if (!list.length) near.append(el('p', 'none', 'Nada por perto. Chegue mais perto dos itens.'));
    const got = [...Object.keys(act.pool).filter((k) => act.pool[k] > 0).map((k) => card({ kind: 'ammo', what: k, n: act.pool[k] }, 'bag', `${act.pool[k]} balas, ${kilos(weigh({ kind: 'ammo', what: k, n: act.pool[k] }))}`)), ...Object.keys(act.bag).filter((k) => act.bag[k] > 0).map((k) => card({ kind: 'med', what: k }, 'bag', `${act.bag[k]} de ${SUPPLIES[k].max}, ${kilos(act.bag[k] * weigh({ kind: 'med', what: k }))}`)), ...Object.entries(act.nades()).filter(([, n]) => n > 0).map(([k, n]) => card({ kind: 'nade', what: k }, 'bag', `${n} de ${NADES[k].max}, ${kilos(n * NADES[k].kg)}`))];
    mine.replaceChildren(...got); if (!got.length) mine.append(el('p', 'none', 'Vazia. Arraste os itens para cá.'));
    const put = (z, name, it, sub) => { zones[z].classList.toggle('hand', !!it && hand === z); zones[z].replaceChildren(el('small', '', name)); if (it) zones[z].append(card(it, z, sub)); };
    for (const [z, name] of [['primary', 'Arma 1'], ['pistol', 'Arma 2']]) { const id = own[z]; put(z, name, id && { kind: 'gun', what: id }, id && `${act.ammo[id].mag} no pente, ${act.pool[caliber(id)]} de ${CALIBERS[caliber(id)]}`); }
    put('knife', 'Faca', own.knife && { kind: 'knife', what: own.knife }, ''); put('vest', 'Colete', me.vest && { kind: 'vest', what: me.vest.kind, left: me.vest.left }, me.vest && `${Math.max(1, Math.round(me.vest.left / VESTS[me.vest.kind].wear * 100))}%`); put('helmet', 'Capacete', me.helmet && { kind: 'helmet', what: me.helmet }, '');
  }
  const at = () => { ghost.style.visibility = 'hidden'; const e = document.elementFromPoint(x, y); ghost.style.visibility = ''; return e; };
  let lit = null, over = null;
  function hover() { const e = at(), i = e?.closest?.('#brPack .opt') ?? e?.closest?.('#brPack .it') ?? null, z = held ? e?.closest?.('#brPack [data-zone]') ?? null : null; if (i !== lit) { lit?.classList.remove('hover'); i?.classList.add('hover'); lit = i; } if (z !== over) { over?.classList.remove('over'); z?.classList.add('over'); over = z; } }
  function letGo() { held = null; ghost.hidden = true; ghost.replaceChildren(); hover(); }
  /** Botão direito: o que dá para fazer com o item, igual ao PUBG. A primeira opção é usar. */
  function choices({ _it: it, _from: from }) {
    const what = from === 'bag' ? it : { kind: from };
    if (from === 'bag' && it.kind === 'med') return [[`Usar (${SUPPLIES[it.what].time} s)`, () => act.use(it.what)], ['Soltar no chão', () => act.drop(it)]];
    if (from === 'bag' && it.kind === 'nade') return [['Pôr na mão', () => act.arm(it.what)], ['Soltar uma no chão', () => act.drop(it)]];
    if (from === 'bag') return [['Soltar um pacote', () => act.drop(it, true)], ['Soltar tudo', () => act.drop(it)]];
    if (from === 'primary' || from === 'pistol' || from === 'knife') return [['Usar', () => act.wield(from)], ['Soltar no chão', () => act.drop(what)]];
    return [['Soltar no chão', () => act.drop(what)]];
  }
  function shut() { picked = null; menu.hidden = true; menu.replaceChildren(); }
  function offer(card) {
    shut(); if (card._from === 'near') { act.take(card._it); return; } picked = card;
    menu.append(...choices(card).map(([text, fn]) => { const b = el('div', 'opt', text); b.setAttribute('role', 'menuitem'); b._do = fn; return b; })); menu.hidden = false;
    menu.style.transform = `translate(${Math.min(x + 6, innerWidth - menu.offsetWidth - 8)}px,${Math.min(y + 4, innerHeight - menu.offsetHeight - 8)}px)`;
  }
  /** Clique sem arrastar: a ação mais óbvia de cada lugar. */
  function tap({ _it: it, _from: from }) {
    if (from === 'near') act.take(it); else if (from === 'bag') { if (it.kind === 'med') act.use(it.what); else if (it.kind === 'nade') act.arm(it.what); } else if (from === 'primary' || from === 'pistol' || from === 'knife') act.wield(from);
  }
  function release(zone) {
    const { _it: it, _from: from } = held;
    if (from === 'near') { if (!zone || zone === 'near') return; act.take(it, it.kind === 'gun' && (zone === 'primary' || zone === 'pistol') ? zone : null, zone !== 'bag'); return; }
    if (!zone || zone === 'near') { act.drop(from === 'bag' ? it : { kind: from }); return; }
    if ((from === 'primary' && zone === 'pistol') || (from === 'pistol' && zone === 'primary')) act.swap(); else if (it.kind === 'med' && from === 'bag' && zone !== 'bag') act.use(it.what);
  }
  bus.on('uiMove', (e) => { if (!open) return; x = Math.min(Math.max(x + e.x, 0), innerWidth - 1); y = Math.min(Math.max(y + e.y, 0), innerHeight - 1); mouse.style.transform = `translate(${x}px,${y}px)`; if (held) { moved += Math.abs(e.x) + Math.abs(e.y); if (moved > 6 && ghost.hidden) { ghost.hidden = false; ghost.replaceChildren(picture(held._it)); } ghost.style.transform = `translate(${x + 8}px,${y + 8}px)`; } hover(); });
  bus.on('uiClick', (e) => { if (!open) return; const t = at(), o = t?.closest?.('#brPack .opt'); if (o) { shut(); o._do(); paint(); return; } const i = t?.closest?.('#brPack .it'), was = picked; shut(); if (!i) return; if (e.right) { offer(i); paint(); return; } if (was) return; held = i; moved = 0; });
  bus.on('uiRelease', () => { if (!open || !held) return; if (moved <= 6) tap(held); else release(at()?.closest?.('#brPack [data-zone]')?.dataset.zone); letGo(); if (open) paint(); });
  bus.on('uiEsc', (e) => { if (open) { if (picked) shut(); else toggle(false); e.handled = true; } });
  const help = () => { sayT = 0; how.classList.remove('say', 'work'); how.textContent = `Arraste para pegar, equipar ou soltar. Botão direito num item mostra Usar e Soltar. ${keys('bag')} fecha.`; };
  function toggle(v) {
    if (v === open) return; open = v; root.hidden = !v; mouse.style.display = v ? '' : 'none'; document.getElementById('hud').classList.toggle('packed', v); shut(); letGo(); input.setUi(v ? 'bag' : null);
    if (v) { x = innerWidth / 2; y = innerHeight / 2; mouse.style.transform = `translate(${x}px,${y}px)`; help(); paint(true); }
  }
  return { toggle, say(text) { how.textContent = text; how.classList.remove('work'); how.classList.add('say'); sayT = 2.2; }, get open() { return open; }, update(dt, work = null) { if (open && work) { busy = true; sayT = 0; how.textContent = `Usando ${work.name}: ${work.left.toFixed(1).replace('.', ',')} s`; how.classList.add('say', 'work'); how.style.setProperty('--k', `${work.k * 100}%`); } else if (busy) { busy = false; help(); } if (sayT > 0 && (sayT -= dt) <= 0) help(); if (open && !held && (again -= dt) <= 0) { again = 0.12; paint(); } } };
}
