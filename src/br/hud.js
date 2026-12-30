// Tela do Battle Royale: vivos, abates, relógio, minimapa, mapa grande, cura, lista de mortes, placar e fim de partida. Só lê o estado que a partida entrega.
import { CONFIG } from '../config.js';
import { keyName } from '../keys.js';
import { HALF } from './terreno.js';
import { PICTURES } from './mochila.js';
import { NADES, SUPPLIES, TIERS, VESTS, HELMETS, CALIBERS, caliber, POINTS } from './regras.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const clock = (t) => { const n = Math.max(0, Math.ceil(t)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
const SPAN = 170; // metros de lado a lado no minimapa

export function createRoyaleHud({ settings, figures, onAgain, onExit, onWatch }) {
  const root = el('div'); root.id = 'royale'; root.hidden = true; document.getElementById('hud').append(root);
  const add = (id, html = '') => { const e = el('div'); e.id = id; e.innerHTML = html; root.append(e); return e; };
  // Em cima, a bússola; à direita, vivos e abates; embaixo do minimapa, o relógio da zona; no pé da tela, vida, proteção e remédios.
  const compass = el('canvas'); compass.id = 'brCompass'; root.append(compass);
  const top = add('brTop', `<p title="Vivos"><svg viewBox="0 0 24 24"><path d="M12 3a4.2 4.2 0 1 1 0 8.4A4.2 4.2 0 0 1 12 3zM3.5 21c0-5 3.6-8 8.500-8s8.500 3 8.500 8z"/></svg><b data-t="alive"></b><span>vivos</span></p><p title="Equipes"><b data-t="teams"></b><span>equipes</span></p><p title="Abates"><svg viewBox="0 0 24 24"><use href="#skullShape"/></svg><b data-t="kills"></b><span>abates</span></p>`);
  const clockBox = add('brClock', '<p><span data-t="phase"></span><b data-t="time"></b></p><div><i></i></div>'), clockBar = clockBox.querySelector('i');
  const body = add('brBody', `<div class="wear" data-w="helmet"><svg viewBox="0 0 40 40">${PICTURES.helmet}</svg><i><u></u></i></div><div class="wear" data-w="vest"><svg viewBox="0 0 40 40">${PICTURES.vest}</svg><i><u></u></i></div><div class="hp"><em></em><u></u><i></i><b></b></div><p class="boost"><span></span><i><u></u></i></p>`);
  const hpBox = body.querySelector('.hp'), hpFill = hpBox.querySelector('i'), hpLag = hpBox.querySelector('u'), hpText = hpBox.querySelector('b'), boost = body.querySelector('.boost'), worn = Object.fromEntries([...body.querySelectorAll('.wear')].map((e) => [e.dataset.w, { e, bar: e.querySelector('u') }]));
  const mini = el('canvas'); mini.id = 'brMap'; root.append(mini);
  const big = el('canvas'); big.id = 'brBig'; root.append(big);
  const bag = add('brBag'), prompt = add('brPrompt', '<kbd></kbd><span></span>'), work = add('brWork', '<p><span></span><strong></strong></p><div><i></i></div>'), note = add('brNote', '<strong></strong><span></span>'), out = add('brOut'), feed = el('ul'); feed.id = 'brFeed'; root.append(feed); const gotList = el('ul'); gotList.id = 'brGot'; root.append(gotList); const gots = [];
  const codeBox = add('brCode', '<span>Código Nuclear</span><b></b>'), glare = add('brGlare'), zap = add('brZap', '<canvas width="480" height="270"></canvas>'), fallen = add('brFallen', '<b>Caído</b><span></span><div><i></i></div>'), team = add('brTeam'), marksBox = add('brMarks'), eye = add('brWatch'), tips = add('brTips', '<small></small><strong></strong><span></span><div><i></i></div>'), nuclear = add('brNuke', '<h2>VITÓRIA NUCLEAR</h2><p></p>');
  const table = add('brTable', '<h2>Placar</h2><p class="how"></p><table><thead><tr><th>Jogador</th><th>Abates</th><th>Assist.</th><th>Dano</th><th>Situação</th><th>Ping</th></tr></thead><tbody></tbody></table>');
  const end = el('section'); end.id = 'brEnd'; end.hidden = true; end.setAttribute('aria-label', 'Fim da partida');
  end.innerHTML = '<header><div><h2></h2><p class="sub"></p></div><div class="row"><button type="button" class="go">Jogar de novo</button><button type="button">Sair para a tela inicial</button><button type="button" class="see">Continuar assistindo</button></div><p class="wait"></p></header><dl></dl><div class="list" tabindex="-1"><table><thead><tr></tr></thead><tbody></tbody></table></div>'; // só a lista rola: resultado e botões ficam sempre à vista
  document.body.append(end); const [again, leave, see] = end.querySelectorAll('button'); see.addEventListener('click', onWatch); again.addEventListener('click', onAgain); leave.addEventListener('click', onExit);
  const T = Object.fromEntries([...root.querySelectorAll('[data-t]')].map((e) => [e.dataset.t, e])), old = new Map();
  const set = (e, v) => { if (old.get(e) !== v) { old.set(e, v); e.textContent = v; } }, on = (e, v) => { v = !!v; if (e._on !== v) { e._on = v; e.classList.toggle('on', v); } };
  const key = (a) => keyName(settings.keysBR[a]);
  const rows = {}; for (const id in SUPPLIES) { const e = el('p'), k = el('kbd'), n = el('b'); e.title = SUPPLIES[id].name; e.append(figures.of(id), n, k); bag.append(e); rows[id] = { e, k, n }; }
  for (const id in NADES) { const e = el('p'), k = el('kbd'), n = el('b'); e.title = CONFIG.weapons[id].name; e.append(figures.of(id), n, k); bag.append(e); rows[id] = { e, k, n }; }
  { const e = el('p'), n = el('b'), k = el('kbd'); e.title = 'Aparelho de ressurreição'; e.append(figures.of('device'), n, k); bag.append(e); rows.device = { e, k, n }; }
  /** Tutorial da primeira vez: 5 dicas de 6 s. */
  const TIPS = [() => ['Ache suas armas', `Você cai sem nada. As casas têm armas, munição, colete e cura. ${key('use')} pega, ${key('bag')} abre a mochila. Azul é raro, roxo é épico, dourado é lendário.`], () => ['Fuja da zona', `O círculo azul do mapa (${key('map')}) fecha sem parar até o fim. Ficar fora dele tira muita vida.`], () => ['Zona vermelha', 'O círculo vermelho do mapa anda pela ilha com bombas caindo do céu. Dentro de casa você está protegido.'], () => ['Drops e baús', 'Drops caem com fumaça vermelha e trazem as melhores coisas. Baús fazem barulho: quanto mais raro, mais baixinho.'], () => ['Um minuto de treino', `No primeiro minuto quem morre volta. Aliado caído: segure ${key('use')} ao lado dele por 10 segundos.`], () => ['A ilha tem segredos', 'Três ou quatro bunkers têm porta com código e guardam coletes, capacetes e armas lendárias. Aos 2 minutos, um computador surge dentro de alguma casa, e o código dele só aparece no avião.']];
  // ---------- Choque do raio ----------
  let zapT = 0, zapFull = 5, arcs = [], arcT = 0; const bits = [], zg = zap.firstElementChild.getContext('2d');
  function electric(dt) {
    const W = 480, H = 270, k = Math.max(0, (zapT -= dt) / zapFull); zg.clearRect(0, 0, W, H); if (zapT <= 0) { on(zap, false); return; }
    if ((arcT -= dt) <= 0) { // raiozinhos novos saindo das bordas, sem tapar o meio da tela
      arcT = 0.05 + 0.08 * (1 - k) * Math.random(); arcs = []; const n = Math.ceil(1 + 8 * k * Math.random());
      for (let i = 0; i < n; i++) { const side = Math.random() * 4 | 0, u = Math.random(); let x = side === 0 ? 0 : side === 1 ? W : u * W, y = side === 2 ? 0 : side === 3 ? H : u * H, to = Math.atan2(H / 2 - y, W / 2 - x) + (Math.random() - 0.5) * 1.7; const l = [[x, y]], steps = 4 + Math.random() * 6 * (0.5 + k); for (let j = 0; j < steps; j++) { to += (Math.random() - 0.5) * 1.5; const d = 5 + Math.random() * 11; x += Math.cos(to) * d; y += Math.sin(to) * d; l.push([x, y]); } arcs.push(l); for (let j = 0; j < 3; j++) if (bits.length < 90) bits.push({ x, y, vx: (Math.random() - 0.5) * 190, vy: (Math.random() - 0.7) * 150, t: 0.25 + Math.random() * 0.5 }); }
    }
    zg.globalCompositeOperation = 'lighter'; zg.lineCap = zg.lineJoin = 'round';
    for (const [w, c] of [[7, 'rgb(70 130 255/.22)'], [3, 'rgb(130 190 255/.6)'], [1.1, '#fff']]) { zg.lineWidth = w; zg.strokeStyle = c; zg.beginPath(); for (const l of arcs) l.forEach(([x, y], i) => (i ? zg.lineTo(x, y) : zg.moveTo(x, y))); zg.stroke(); }
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; if ((b.t -= dt) <= 0) { bits.splice(i, 1); continue; } b.vy += 420 * dt; const x = b.x, y = b.y; b.x += b.vx * dt; b.y += b.vy * dt; zg.strokeStyle = b.t > 0.3 ? '#fff' : '#ffd98a'; zg.lineWidth = 1.4; zg.beginPath(); zg.moveTo(x, y); zg.lineTo(x - b.vx * 0.03, y - b.vy * 0.03); zg.stroke(); }
    zg.globalCompositeOperation = 'source-over'; zap.style.opacity = Math.min(1, 0.35 + k * 1.3);
  }
  let tipT = -1; function tip(dt) { if (tipT < 0) return; const was = Math.floor(tipT / 6), first = tipT === 0; tipT += dt; const n = Math.floor(tipT / 6); if (n >= TIPS.length) { tipT = -1; on(tips, false); try { localStorage.setItem('headshot-protocol-br-dicas', '1'); } catch { /* sem armazenamento */ } return; } if (first || n !== was) { const [h, t] = TIPS[n](); tips.children[0].textContent = `Dica ${n + 1} de ${TIPS.length}`; tips.children[1].textContent = h; tips.children[2].textContent = t; on(tips, true); } tips.querySelector('i').style.transform = `scaleX(${tipT / 6 - n})`; }
  const lines = []; let noteT = 0, mapT = 0, tableT = 0, image = null, blips = [], size = 0, hpSeen = 100, hpSlow = 100, hitT = 0, facing = 99;

  function resize() { const d = Math.min(devicePixelRatio || 1, 2); size = Math.round(Math.min(Math.max(innerHeight * 0.26, 170), 260)); mini.width = mini.height = size * d; mini.style.width = mini.style.height = `${size}px`; root.style.setProperty('--map', `${size}px`); const cw = Math.round(Math.min(innerWidth * 0.34, 460)); compass.width = cw * d; compass.height = 40 * d; compass.style.width = `${cw}px`; compass.style.height = '40px'; facing = 99; const b = Math.round(Math.min(innerWidth, innerHeight) * 0.86); big.width = big.height = b * d; big.style.width = big.style.height = `${b}px`; }
  addEventListener('resize', resize); resize();
  function arrow(g, x, y, a, r, color) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.78, r * 0.8); g.lineTo(0, r * 0.42); g.lineTo(-r * 0.78, r * 0.8); g.closePath(); g.lineWidth = r * 0.3; g.strokeStyle = '#15171a'; g.stroke(); g.fillStyle = color; g.fill(); g.restore(); }
  const POINTS_OF = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  function drawCompass(yaw) { // 0 = norte; cresce para o leste
    const deg = ((-yaw * 180 / Math.PI) % 360 + 360) % 360; if (Math.abs(deg - facing) < 0.08) return; facing = deg;
    const g = compass.getContext('2d'), w = compass.width, h = compass.height, d = h / 40, k = w / 150; g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (let a = Math.ceil((deg - 75) / 5) * 5; a <= deg + 75; a += 5) {
      const x = w / 2 + (a - deg) * k, n = ((a % 360) + 360) % 360, fade = Math.min(1, (75 - Math.abs(a - deg)) / 22), main = n % 45 === 0, mid = n % 15 === 0; g.globalAlpha = Math.max(0, fade);
      g.fillStyle = 'rgb(21 23 26/.55)'; g.fillRect(x - 1.5 * d, 0, 3 * d, (main ? 10 : mid ? 7 : 4) * d + d); g.fillStyle = main ? '#fff' : 'rgb(255 255 255/.8)'; g.fillRect(x - 0.75 * d, 0, 1.5 * d, (main ? 10 : mid ? 7 : 4) * d);
      if (!mid) continue; const text = main ? POINTS_OF[n / 45] : String(n); g.font = `${main ? 800 : 700} ${(main ? 21 : 13) * d}px 'Saira Condensed',Impact,sans-serif`; g.lineWidth = 3 * d; g.strokeStyle = 'rgb(21 23 26/.8)'; g.strokeText(text, x, 22 * d); g.fillStyle = n === 0 ? '#ff6a55' : '#fff'; g.fillText(text, x, 22 * d);
    }
    g.globalAlpha = 1; g.fillStyle = '#ffe935'; g.beginPath(); g.moveTo(w / 2, 34 * d); g.lineTo(w / 2 - 5 * d, 40 * d); g.lineTo(w / 2 + 5 * d, 40 * d); g.fill();
  }
  /** k: pixels por metro; (ox, oz): metro no centro. */
  function draw(c, s, k, ox, oz, turn, names) {
    const g = c.getContext('2d'), w = c.width, mid = w / 2; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#3a6f88'; g.fillRect(0, 0, w, w); g.translate(mid, mid); g.rotate(turn); g.translate(-ox * k, -oz * k);
    g.drawImage(image, -HALF * k, -HALF * k, HALF * 2 * k, HALF * 2 * k);
    const u = w / 300;
    g.beginPath(); g.rect(-900 * k, -900 * k, 1800 * k, 1800 * k); g.moveTo((s.zone.x + s.zone.r) * k, s.zone.z * k); g.arc(s.zone.x * k, s.zone.z * k, s.zone.r * k, 0, 6.2832, true); g.fillStyle = 'rgb(30 90 200/.3)'; g.fill(); g.beginPath(); g.arc(s.zone.x * k, s.zone.z * k, s.zone.r * k, 0, 7); g.lineWidth = 1.6 * u; g.strokeStyle = '#4da3ff'; g.stroke();
    if (s.next && s.next.r < s.zone.r - 1) { g.beginPath(); g.arc(s.next.x * k, s.next.z * k, s.next.r * k, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1 * u; g.stroke(); }
    if (s.red?.on) { g.beginPath(); g.arc(s.red.x * k, s.red.z * k, s.red.r * k, 0, 7); g.fillStyle = 'rgb(255 50 30/.3)'; g.fill(); g.lineWidth = 1.4 * u; g.strokeStyle = '#ff4a34'; g.stroke(); }
    for (const c of s.crates) { const e = (names ? 3.4 : 6) * u; g.fillStyle = c.open ? '#8a8d90' : '#ff4a34'; g.strokeStyle = '#fff'; g.lineWidth = 1.2 * u; g.beginPath(); g.rect(c.x * k - e / 2, c.z * k - e / 2, e, e); g.fill(); g.stroke(); }
    if (s.flight) { const f = s.flight; g.setLineDash([5 * u, 5 * u]); g.beginPath(); g.moveTo(f.x * k, f.z * k); g.lineTo((f.x + f.dx * f.long) * k, (f.z + f.dz * f.long) * k); g.strokeStyle = '#fff'; g.lineWidth = 1.4 * u; g.stroke(); g.setLineDash([]); }
    const cos = Math.cos(turn), sin = Math.sin(turn), at = (x, z) => { x = (x - ox) * k; z = (z - oz) * k; return [mid + x * cos - z * sin, mid + x * sin + z * cos]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (names) for (const r of s.regions) { const [x, y] = at(r.x, r.z); g.font = `800 ${w / 42}px 'Saira Condensed',Impact,sans-serif`; g.lineWidth = w / 190; g.strokeStyle = '#15171a'; g.strokeText(r.name, x, y); g.fillStyle = '#fff'; g.fillText(r.name, x, y); }
    for (const b of blips) { let [x, y] = at(b.x, b.z); const e = 9 * u; x = Math.min(Math.max(x, e), w - e); y = Math.min(Math.max(y, e), w - e); g.beginPath(); g.arc(x, y, (names ? 2 : 5) * u, 0, 7); g.fillStyle = `rgb(255 70 50/${Math.min(1, b.t * 2)})`; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = '#15171a'; g.stroke(); }
    for (const m of s.mates) if (m.state !== 'out') { let [x, y] = at(m.pos.x, m.pos.z); const e = 9 * u; x = Math.min(Math.max(x, e), w - e); y = Math.min(Math.max(y, e), w - e); g.beginPath(); g.arc(x, y, (names ? 2.6 : 6) * u, 0, 7); g.fillStyle = m.state === 'down' ? '#ff5a48' : '#5cb6ff'; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = '#15171a'; g.stroke(); }
    for (const q of s.pings) { let [x, y] = at(q.x, q.z); const e = 9 * u, r = (names ? 3 : 7) * u; x = Math.min(Math.max(x, e), w - e); y = Math.min(Math.max(y, e), w - e); g.save(); g.translate(x, y); g.rotate(0.785); g.fillStyle = q.kind === 'inimigo' ? '#ff5a48' : '#ffe935'; g.strokeStyle = '#15171a'; g.lineWidth = 1.5 * u; g.fillRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4); g.strokeRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4); g.restore(); }
    const [x, y] = at(s.me.x, s.me.z); arrow(g, x, y, turn - s.yaw, (names ? 4 : 9) * u, '#ffe935');
  }
  function paintTable(list, me) {
    table.querySelector('tbody').replaceChildren(...list.map((p) => { const r = el('tr', p.id === me ? 'me' : ''); r.dataset.who = p.bot ? 'bot' : p.id; r.dataset.name = p.name; r.append(el('td', '', p.name), el('td', '', p.kills), el('td', '', p.assists), el('td', '', Math.round(p.damage)), el('td', '', p.state === 'down' ? 'Caído' : p.state === 'out' ? `${p.place || ''}º lugar` : p.state === 'air' || p.state === 'wait' ? 'Descendo' : 'Em jogo'), el('td', '', p.bot ? 'bot' : Number.isFinite(p.ping) ? `${p.ping} ms` : '')); return r; }));
  }

  return {
    show(v) { root.hidden = !v; end.hidden = true; if (v) { feed.replaceChildren(); lines.length = 0; gotList.replaceChildren(); gots.length = 0; blips = []; noteT = 0; zapT = 0; for (const e of [note, out, glare, nuclear, zap]) on(e, false); } },
    tips(v) { tipT = v ? 0 : -1; if (!v) on(tips, false); },
    /** Clarão branco que some devagar. */
    /** Faíscas elétricas nas bordas da tela por alguns segundos: quem levou um raio. */
    sparks(time) { zapT = zapFull = time; bits.length = 0; on(zap, true); },
    get sparking() { return zapT > 0; },
    flash() { on(glare, false); void glare.offsetWidth; on(glare, true); },
    nuclear(name) { nuclear.children[1].textContent = `${name} venceu a partida`; on(nuclear, true); },
    setMap(c) { image = c; },
    note(title, sub = '', time = 4) { note.children[0].textContent = title; note.children[1].textContent = sub; on(note, true); noteT = time; },
    /** Item que entrou sozinho na mochila. */
    got(name, tier) { const li = el('li', '', `Pegou ${name}`); li.style.borderColor = TIERS[tier].color; gotList.append(li); gots.push({ li, t: 2.6 }); if (gots.length > 5) gots.shift().li.remove(); },
    blip(x, z) { blips.push({ x, z, t: 1 }); if (blips.length > 12) blips.shift(); },
    kill(killer, weapon, victim, mine) { const li = el('li', mine ? 'me' : ''); if (killer) li.append(el('b', '', killer)); li.append(el('span', '', weapon), el('b', '', victim)); feed.append(li); lines.push({ li, t: 6 }); if (lines.length > 5) lines.shift().li.remove(); },
    /** s: retrato da partida neste quadro (ver partida.js). */
    update(dt, s) {
      tip(dt); if (zapT > 0) electric(dt);
      set(T.alive, s.alive); set(T.teams, s.teams); if (T.teams.parentNode.hidden !== !s.teams) T.teams.parentNode.hidden = !s.teams; set(T.kills, s.kills); set(T.time, clock(s.clock)); set(T.phase, s.phase); on(clockBox, s.clock < 10 && s.free); clockBar.style.transform = `scaleX(${Math.min(1, Math.max(0, s.part))})`; drawCompass(s.yaw);
      root.classList.toggle('flying', !!s.air); on(codeBox, !!s.code); if (s.code) set(codeBox.children[1], s.code);
      for (const id in SUPPLIES) { const r = rows[id], n = s.bag[id]; on(r.e, n > 0); set(r.n, n); set(r.k, key(SUPPLIES[id].key)); }
      for (const id in NADES) { const r = rows[id], n = s.nades?.[id] ?? 0; on(r.e, n > 0); set(r.n, n); set(r.k, key('nade')); }
      const v = s.vest, hp = Math.max(0, Math.round(s.hp)); if (hp < hpSeen) hitT = 0.45; if (hp > hpSlow) hpSlow = hp; hpSeen = hp; if ((hitT -= dt) < 0) hpSlow += (hp - hpSlow) * (1 - Math.exp(-7 * dt));
      set(hpText, hp); hpFill.style.transform = `scaleX(${hp / 100})`; hpLag.style.transform = `scaleX(${hpSlow / 100})`; on(hpBox, hp <= 30);
      const wear = (q, tier, left, name) => { on(q.e, tier !== null); if (tier !== null) { q.e.style.setProperty('--tier', TIERS[tier].color); q.bar.style.transform = `scaleX(${left})`; } if (q.e.title !== name) q.e.title = name; };
      wear(worn.vest, v ? VESTS[v.kind].tier : null, v ? Math.max(0.03, v.left / VESTS[v.kind].wear) : 0, v ? VESTS[v.kind].name : 'Sem colete'); wear(worn.helmet, s.helmet ? HELMETS[s.helmet].tier : null, 1, s.helmet ? HELMETS[s.helmet].name : 'Sem capacete');
      on(boost, s.boost > 0); if (s.boost > 0) { set(boost.children[0], `Energético ${Math.ceil(s.boost)} s`); boost.querySelector('u').style.transform = `scaleX(${Math.min(1, s.boost / s.boostOf)})`; }
      on(prompt, !!s.prompt && !s.map); if (s.prompt) { set(prompt.children[0], key(s.prompt.key)); set(prompt.children[1], s.prompt.text); prompt.style.setProperty('--tier', s.prompt.tier === undefined ? 'transparent' : TIERS[s.prompt.tier].color); }
      on(work, !!s.work); if (s.work) { set(work.querySelector('span'), s.work.text); set(work.querySelector('strong'), `${(s.work.time * (1 - s.work.k)).toFixed(1).replace('.', ',')} s`); work.querySelector('i').style.transform = `scaleX(${s.work.k})`; }
      on(fallen, !!s.down); if (s.down) { set(fallen.children[1], s.down.self ? 'O aparelho está trabalhando' : s.down.help ? 'Um aliado está levantando você' : `Você sai em ${Math.ceil(s.down.left)} s`); fallen.querySelector('i').style.transform = `scaleX(${Math.max(0, s.down.left / (s.down.full || 30))})`; }
      on(eye, !!s.watching); if (s.watching) set(eye, `Assistindo ${s.watching}${s.swap ? `. ${key('jump')}: ${s.third ? 'primeira' : 'terceira'} pessoa` : ''}${s.others ? `. Clique: próximo ${s.spy ? 'jogador' : 'aliado'}` : ''}. ${key('use')}: resultado e sair`); on(rows.device.e, s.device > 0); set(rows.device.n, s.device); set(rows.device.k, key('inspect'));
      while (team.children.length < s.mates.length) { const p = el('p'); p.append(el('b'), el('span'), el('i')); p.children[2].append(el('u')); team.append(p); } while (team.children.length > s.mates.length) team.lastChild.remove();
      s.mates.forEach((m, i) => { const p = team.children[i], st = m.state === 'down' ? 'Caído' : m.state === 'out' ? 'Fora' : m.state === 'play' || s.warm ? '' : 'Descendo'; set(p.children[0], m.name); set(p.children[1], st); p.children[2].firstChild.style.transform = `scaleX(${m.state === 'out' ? 0 : Math.max(0, m.hp) / 100})`; if (p.className !== m.state) p.className = m.state; });
      while (marksBox.children.length < s.marks.length) { const p = el('p'); p.append(el('i'), el('b'), el('span')); marksBox.append(p); } for (let i = 0; i < marksBox.children.length; i++) { const p = marksBox.children[i], m = s.marks[i]; if (p.hidden !== !m) p.hidden = !m; if (!m) continue; if (p.className !== m.kind) p.className = m.kind; set(p.children[1], m.text); set(p.children[2], `${m.far} m`); p.style.transform = `translate(${(m.x * innerWidth).toFixed(1)}px,${(m.y * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; }
      on(out, s.outside); if (s.outside) set(out, `Fora da zona: volte ${Math.ceil(s.away)} m`);
      if (noteT > 0 && (noteT -= dt) <= 0) on(note, false);
      for (let i = lines.length - 1; i >= 0; i--) if ((lines[i].t -= dt) <= 0) { lines[i].li.remove(); lines.splice(i, 1); }
      while (gots.length && gots[0].t <= dt) gots.shift().li.remove(); for (const q of gots) q.t -= dt;
      for (const b of blips) b.t -= dt; blips = blips.filter((b) => b.t > 0);
      on(big, s.map); on(table, s.table); if (s.table) table.querySelector('.how').textContent = s.pointer ? 'Passe o mouse num nome para ver o KD geral e clique para abrir o perfil. Botão direito ou Esc fecha.' : 'Botão direito: soltar o cursor e ver o KD geral';
      if ((mapT -= dt) <= 0 && image) { mapT = 1 / 30; if (s.map) draw(big, s, big.width / (HALF * 2), 0, 0, 0, true); else draw(mini, s, mini.width / SPAN * settings.mapZoom, s.me.x, s.me.z, settings.mapTurn ? s.yaw : 0, false); }
      if (s.table && (tableT -= dt) <= 0) { tableT = 0.4; paintTable(s.list(), s.id); }
    },
    finish(r) {
      const z = r.series?.games === 2 ? r.series : null, last = z?.game === 2, champ = last && z.rows[0], net = r.online; end.hidden = false; end.querySelector('h2').textContent = champ ? `Campeão dos campeões: ${champ.names.join(' e ')}` : r.place === 1 ? 'Vitória!' : `Você ficou em ${r.place}º lugar`; end.querySelector('.sub').textContent = z ? `${r.sub} ${last ? 'Soma das 2 partidas.' : 'Fim da partida 1 de 2.'}`.trim() : r.sub;
      end.querySelector('dl').replaceChildren(...[['Abates', r.kills], ['Dano', Math.round(r.damage)], ['Sobreviveu', clock(r.lived)], ['Pontos', (POINTS[r.place - 1] ?? 1) + r.kills]].flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)]));
      const row = (cells, me) => { const t = el('tr', me ? 'me' : ''); t.append(...cells.map((x) => el('td', '', x))); return t; }, head = (l) => end.querySelector('thead tr').replaceChildren(...l.map((x) => el('th', '', x)));
      end.querySelector('.list').hidden = !r.table;
      if (r.table && z) { // série: pontos por colocação mais abates
        head(['Pos.', 'Jogador ou equipe', 'Partida 1', 'Partida 2', 'Abates', 'Soma']); const cell = (g) => (g ? `${g.place}º, ${g.points} pts` : ''), rows = z.rows.map((t, i) => row([`${i + 1}º`, t.names.join(', '), cell(t.games[0]), cell(t.games[1]), t.kills, t.points], t.ids.includes(r.id)));
        end.querySelector('tbody').replaceChildren(...rows);
      } else if (r.table) { head(['Pos.', 'Jogador', 'Abates', 'Assist.', 'Dano', 'Sobreviveu', 'Pontos']); end.querySelector('tbody').replaceChildren(...[...r.table].sort((a, b) => a.place - b.place || b.kills - a.kills).map((p) => row([`${p.place}º`, p.name, p.kills, p.assists, p.damage, clock(p.lived), p.points], p.id === r.id))); }
      see.hidden = !r.live; const wait = end.querySelector('.wait'); again.hidden = !!net && !(net.boss && net.over); again.textContent = z && !last ? 'Começar a 2ª partida' : 'Jogar de novo'; leave.textContent = !net ? 'Sair para a tela inicial' : net.boss ? 'Encerrar e voltar para a sala' : 'Sair da partida';
      wait.hidden = !net || (net.boss && net.over); wait.textContent = !net ? '' : !net.over ? 'A partida ainda está rolando para os outros. O resultado aparece aqui no fim.' : `Esperando ${net.owner} começar a próxima.`; (again.hidden ? leave : again).focus({ preventScroll: true });
      { const list = end.querySelector('.list'), mine = list.querySelector('.me'); list.scrollTop = mine ? Math.max(0, mine.offsetTop - list.clientHeight / 2) : 0; } // abre a lista na minha linha
    },
    closeEnd() { end.hidden = true; },
    get ended() { return !end.hidden; },
  };
}
