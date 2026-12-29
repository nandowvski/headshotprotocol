// Tela do Battle Royale: vivos, abates, relógio, minimapa, mapa grande, cura, lista de mortes, placar e fim de partida. Só lê o estado que a partida entrega.
import { CONFIG } from '../config.js';
import { keyName } from '../keys.js';
import { HALF } from './terreno.js';
import { SUPPLIES, TIERS, VESTS, HELMETS, CALIBERS, caliber, POINTS } from './regras.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const clock = (t) => { const n = Math.max(0, Math.ceil(t)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
const SPAN = 170; // metros de lado a lado no minimapa

export function createRoyaleHud({ settings, onAgain, onExit }) {
  const root = el('div'); root.id = 'royale'; root.hidden = true; document.getElementById('hud').append(root);
  const add = (id, html = '') => { const e = el('div'); e.id = id; e.innerHTML = html; root.append(e); return e; };
  const top = add('brTop', '<p><b data-t="alive"></b><span>vivos</span></p><p><b data-t="kills"></b><span>abates</span></p><p class="wide"><b data-t="time"></b><span data-t="phase"></span></p>');
  const mini = el('canvas'); mini.id = 'brMap'; root.append(mini);
  const big = el('canvas'); big.id = 'brBig'; root.append(big);
  const bag = add('brBag'), gear = add('brGear'), prompt = add('brPrompt', '<kbd></kbd><span></span>'), work = add('brWork', '<p><span></span><strong></strong></p><div><i></i></div>'), note = add('brNote', '<strong></strong><span></span>'), out = add('brOut'), feed = el('ul'); feed.id = 'brFeed'; root.append(feed); const gotList = el('ul'); gotList.id = 'brGot'; root.append(gotList); const gots = [];
  const table = add('brTable', '<h2>Placar</h2><table><thead><tr><th>Jogador</th><th>Abates</th><th>Dano</th><th>Situação</th></tr></thead><tbody></tbody></table>');
  const end = el('section'); end.id = 'brEnd'; end.hidden = true; end.setAttribute('aria-label', 'Fim da partida');
  end.innerHTML = '<h2></h2><p class="sub"></p><dl></dl><table><thead><tr><th>Pos.</th><th>Jogador</th><th>Abates</th><th>Dano</th><th>Sobreviveu</th><th>Pontos</th></tr></thead><tbody></tbody></table><div class="row"><button type="button" class="go">Jogar de novo</button><button type="button">Sair para a tela inicial</button></div>';
  document.body.append(end); const [again, leave] = end.querySelectorAll('button'); again.addEventListener('click', onAgain); leave.addEventListener('click', onExit);
  const T = Object.fromEntries([...top.querySelectorAll('[data-t]')].map((e) => [e.dataset.t, e])), old = new Map();
  const set = (e, v) => { if (old.get(e) !== v) { old.set(e, v); e.textContent = v; } }, on = (e, v) => { v = !!v; if (e._on !== v) { e._on = v; e.classList.toggle('on', v); } };
  const key = (a) => keyName(settings.keysBR[a]);
  const rows = {}; for (const id in SUPPLIES) { const e = el('p'), k = el('kbd'), n = el('b'); e.append(k, el('span', '', SUPPLIES[id].name), n); bag.append(e); rows[id] = { e, k, n }; }
  const lines = []; let noteT = 0, mapT = 0, tableT = 0, image = null, blips = [], size = 0;

  function resize() { const d = Math.min(devicePixelRatio || 1, 2); size = Math.round(Math.min(Math.max(innerHeight * 0.26, 170), 260)); mini.width = mini.height = size * d; mini.style.width = mini.style.height = `${size}px`; const b = Math.round(Math.min(innerWidth, innerHeight) * 0.86); big.width = big.height = b * d; big.style.width = big.style.height = `${b}px`; }
  addEventListener('resize', resize); resize();
  function arrow(g, x, y, a, r, color) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.78, r * 0.8); g.lineTo(0, r * 0.42); g.lineTo(-r * 0.78, r * 0.8); g.closePath(); g.lineWidth = r * 0.3; g.strokeStyle = '#15171a'; g.stroke(); g.fillStyle = color; g.fill(); g.restore(); }
  /** k: pixels por metro; (ox, oz): metro no centro. */
  function draw(c, s, k, ox, oz, turn, names) {
    const g = c.getContext('2d'), w = c.width, mid = w / 2; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#3a6f88'; g.fillRect(0, 0, w, w); g.translate(mid, mid); g.rotate(turn); g.translate(-ox * k, -oz * k);
    g.drawImage(image, -HALF * k, -HALF * k, HALF * 2 * k, HALF * 2 * k);
    const u = w / 300;
    g.beginPath(); g.rect(-900 * k, -900 * k, 1800 * k, 1800 * k); g.moveTo((s.zone.x + s.zone.r) * k, s.zone.z * k); g.arc(s.zone.x * k, s.zone.z * k, s.zone.r * k, 0, 6.2832, true); g.fillStyle = 'rgb(30 90 200/.3)'; g.fill(); g.beginPath(); g.arc(s.zone.x * k, s.zone.z * k, s.zone.r * k, 0, 7); g.lineWidth = 1.6 * u; g.strokeStyle = '#4da3ff'; g.stroke();
    if (s.next && s.next.r < s.zone.r - 1) { g.beginPath(); g.arc(s.next.x * k, s.next.z * k, s.next.r * k, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1 * u; g.stroke(); }
    for (const c of s.crates) { const e = (names ? 3.4 : 6) * u; g.fillStyle = c.open ? '#8a8d90' : '#ff4a34'; g.strokeStyle = '#fff'; g.lineWidth = 1.2 * u; g.beginPath(); g.rect(c.x * k - e / 2, c.z * k - e / 2, e, e); g.fill(); g.stroke(); }
    if (s.flight) { const f = s.flight; g.setLineDash([5 * u, 5 * u]); g.beginPath(); g.moveTo(f.x * k, f.z * k); g.lineTo((f.x + f.dx * f.long) * k, (f.z + f.dz * f.long) * k); g.strokeStyle = '#fff'; g.lineWidth = 1.4 * u; g.stroke(); g.setLineDash([]); }
    const cos = Math.cos(turn), sin = Math.sin(turn), at = (x, z) => { x = (x - ox) * k; z = (z - oz) * k; return [mid + x * cos - z * sin, mid + x * sin + z * cos]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (names) for (const r of s.regions) { const [x, y] = at(r.x, r.z); g.font = `800 ${w / 42}px 'Saira Condensed',Impact,sans-serif`; g.lineWidth = w / 190; g.strokeStyle = '#15171a'; g.strokeText(r.name, x, y); g.fillStyle = '#fff'; g.fillText(r.name, x, y); }
    for (const b of blips) { let [x, y] = at(b.x, b.z); const e = 9 * u; x = Math.min(Math.max(x, e), w - e); y = Math.min(Math.max(y, e), w - e); g.beginPath(); g.arc(x, y, (names ? 2 : 5) * u, 0, 7); g.fillStyle = `rgb(255 70 50/${Math.min(1, b.t * 2)})`; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = '#15171a'; g.stroke(); }
    const [x, y] = at(s.me.x, s.me.z); arrow(g, x, y, turn - s.yaw, (names ? 4 : 9) * u, '#ffe935');
  }
  function paintTable(list, me) {
    table.querySelector('tbody').replaceChildren(...list.map((p) => { const r = el('tr', p.id === me ? 'me' : ''); r.append(el('td', '', p.name), el('td', '', p.kills), el('td', '', Math.round(p.damage)), el('td', '', p.state === 'out' ? `${p.place || ''}º lugar` : p.state === 'air' || p.state === 'wait' ? 'Descendo' : 'Em jogo')); return r; }));
  }

  return {
    show(v) { root.hidden = !v; end.hidden = true; if (v) { feed.replaceChildren(); lines.length = 0; gotList.replaceChildren(); gots.length = 0; blips = []; noteT = 0; on(note, false); on(out, false); } },
    setMap(c) { image = c; },
    note(title, sub = '', time = 4) { note.children[0].textContent = title; note.children[1].textContent = sub; on(note, true); noteT = time; },
    /** Item que entrou sozinho na mochila. */
    got(name, tier) { const li = el('li', '', `Pegou ${name}`); li.style.borderColor = TIERS[tier].color; gotList.append(li); gots.push({ li, t: 2.6 }); if (gots.length > 5) gots.shift().li.remove(); },
    blip(x, z) { blips.push({ x, z, t: 1 }); if (blips.length > 12) blips.shift(); },
    kill(killer, weapon, victim, mine) { const li = el('li', mine ? 'me' : ''); if (killer) li.append(el('b', '', killer)); li.append(el('span', '', weapon), el('b', '', victim)); feed.append(li); lines.push({ li, t: 6 }); if (lines.length > 5) lines.shift().li.remove(); },
    /** s: retrato da partida neste quadro (ver partida.js). */
    update(dt, s) {
      set(T.alive, s.alive); set(T.kills, s.kills); set(T.time, clock(s.clock)); set(T.phase, s.phase); top.classList.toggle('hot', s.clock < 10 && s.free);
      for (const id in rows) { const r = rows[id], n = s.bag[id]; on(r.e, n > 0); set(r.n, n); set(r.k, key(SUPPLIES[id].key)); }
      const v = s.vest, cal = caliber(s.weapon), text = `${v ? `${VESTS[v.kind].name}: ${Math.max(1, Math.round(v.left / VESTS[v.kind].wear * 100))}%` : 'Sem colete'}|${s.helmet ? HELMETS[s.helmet].name : 'Sem capacete'}|${cal ? `Calibre ${CALIBERS[cal]}` : ''}|${s.boost > 0 ? `Energético: ${Math.ceil(s.boost)} s` : ''}`;
      if (old.get(gear) !== text) { old.set(gear, text); gear.replaceChildren(...text.split('|').filter(Boolean).map((t) => el('span', '', t))); }
      on(prompt, !!s.prompt && !s.map); if (s.prompt) { set(prompt.children[0], key(s.prompt.key)); set(prompt.children[1], s.prompt.text); prompt.style.setProperty('--tier', s.prompt.tier === undefined ? 'transparent' : TIERS[s.prompt.tier].color); }
      on(work, !!s.work); if (s.work) { set(work.querySelector('span'), s.work.text); set(work.querySelector('strong'), `${(s.work.time * (1 - s.work.k)).toFixed(1).replace('.', ',')} s`); work.querySelector('i').style.transform = `scaleX(${s.work.k})`; }
      on(out, s.outside); if (s.outside) set(out, `Fora da zona: volte ${Math.ceil(s.away)} m`);
      if (noteT > 0 && (noteT -= dt) <= 0) on(note, false);
      for (let i = lines.length - 1; i >= 0; i--) if ((lines[i].t -= dt) <= 0) { lines[i].li.remove(); lines.splice(i, 1); }
      while (gots.length && gots[0].t <= dt) gots.shift().li.remove(); for (const q of gots) q.t -= dt;
      for (const b of blips) b.t -= dt; blips = blips.filter((b) => b.t > 0);
      on(big, s.map); on(table, s.table);
      if ((mapT -= dt) <= 0 && image) { mapT = 1 / 30; if (s.map) draw(big, s, big.width / (HALF * 2), 0, 0, 0, true); else draw(mini, s, mini.width / SPAN * settings.mapZoom, s.me.x, s.me.z, settings.mapTurn ? s.yaw : 0, false); }
      if (s.table && (tableT -= dt) <= 0) { tableT = 0.4; paintTable(s.list(), s.id); }
    },
    finish(r) {
      end.hidden = false; end.querySelector('h2').textContent = r.place === 1 ? 'Vitória!' : `Você ficou em ${r.place}º lugar`; end.querySelector('.sub').textContent = r.sub;
      end.querySelector('dl').replaceChildren(...[['Abates', r.kills], ['Dano', Math.round(r.damage)], ['Sobreviveu', clock(r.lived)], ['Pontos', (POINTS[r.place - 1] ?? 1) + r.kills]].flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)]));
      end.querySelector('table').hidden = !r.table; if (r.table) end.querySelector('tbody').replaceChildren(...[...r.table].sort((a, b) => a.place - b.place || b.kills - a.kills).map((p) => { const t = el('tr', p.id === r.id ? 'me' : ''); t.append(...[`${p.place}º`, p.name, p.kills, p.damage, clock(p.lived), p.points].map((x) => el('td', '', x))); return t; }));
      again.focus({ preventScroll: true });
    },
    closeEnd() { end.hidden = true; },
    get ended() { return !end.hidden; },
  };
}
