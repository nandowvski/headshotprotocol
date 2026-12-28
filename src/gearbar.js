// Quadro embaixo à direita: o que o jogador está levando agora, com a tecla de cada coisa e a arma na mão em destaque.
import { CONFIG } from './config.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const GUNS = [['primary', 'slot1'], ['pistol', 'slot2'], ['knife', 'slot3']], NADES = ['he', 'flash', 'smoke'];

export function createGearbar({ weapons, drawIcon }) {
  const root = document.getElementById('gearbar'), rows = {}, state = weapons.state; let seen = '';
  const picture = () => { const c = el('canvas'); c.width = 260; c.height = 104; return c; };
  const kbd = (action) => { const k = el('kbd'); k.dataset.key = action; return k; };
  for (const [slot, action] of GUNS) { const e = el('p'), pic = picture(), name = el('span'); e.append(name, pic, kbd(action)); root.append(e); rows[slot] = { e, pic, name, id: '' }; }
  const bag = el('p', 'nades'), box = el('span'); bag.append(box, kbd('slot4')); root.append(bag);
  for (const id of NADES) { const e = el('i'), pic = picture(), n = el('b'); e.title = CONFIG.weapons[id].name; e.append(pic, n); box.append(e); rows[id] = { e, pic, n, id: '' }; }

  function paint(r, id) { if (r.id === id) return; r.id = id; drawIcon(id, r.pic); }
  return {
    update() {
      const own = state.owned, n = weapons.counts(), now = `${own.primary}|${own.pistol}|${own.knife}|${n.he}|${n.flash}|${n.smoke}|${state.id}`;
      if (now === seen) return;
      seen = now;
      for (const [slot] of GUNS) { const r = rows[slot], id = own[slot]; r.e.hidden = !id; if (!id) continue; paint(r, id); r.name.textContent = CONFIG.weapons[id].name; r.e.className = state.id === id ? 'on' : ''; }
      let any = false;
      for (const id of NADES) { const r = rows[id]; r.e.hidden = !n[id]; if (!n[id]) continue; any = true; paint(r, id); r.n.textContent = state.infinite || n[id] < 2 ? '' : `x${n[id]}`; r.e.className = state.id === id ? 'on' : ''; }
      bag.hidden = !any; bag.classList.toggle('on', NADES.includes(state.id));
    },
  };
}
