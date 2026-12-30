import { buildFabrica } from './maps/fabrica.js';
// Minimapa: gira com o jogador, ou fica parado e a seta gira. A planta é desenhada uma vez fora da tela; a cada redesenho ela só é girada por baixo das marcas.
const SPAN = 46; // metros de lado a lado com zoom 1
const RATE = 1 / 30, EDGE = 11, TAU = Math.PI * 2;
const ALLY = '#4d9dff', ENEMY = '#ff3b30', C4 = '#ffb02e', INK = '#15171a', PAPER = '#e6e4dc';

/** Desenha a planta inteira em `plan`, k pixels por metro. Devolve o canto dela em metros. */
function paintPlan(plan, info, k, dpr) {
  const p = plan.getContext('2d'), floor = info?.plan?.floor ?? [], solids = info?.plan?.solids ?? [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const poly of floor) for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
  if (!(x1 > x0)) { plan.width = plan.height = 1; return [0, 0]; }
  const left = x0 - 1, top = z0 - 1;
  const each = (list, paint) => { for (const poly of list) { p.beginPath(); poly.forEach((q, i) => (i ? p.lineTo((q[0] - left) * k, (q[1] - top) * k) : p.moveTo((q[0] - left) * k, (q[1] - top) * k))); p.closePath(); paint(); } };
  plan.width = Math.ceil((x1 - x0 + 2) * k); plan.height = Math.ceil((z1 - z0 + 2) * k);
  // Contorno antes do piso: some onde uma área emenda na outra e sobra só a parede de fora.
  p.lineJoin = 'round'; p.strokeStyle = '#c9c8c0'; p.lineWidth = 3 * dpr; each(floor, () => p.stroke());
  p.fillStyle = '#565c62'; let i = 0; each(floor, () => { if (info.plan.tone) p.fillStyle = info.plan.tone[i++]; p.fill(); }); // tom mais claro = andar mais alto
  p.fillStyle = 'rgb(210 59 42/.5)'; if (info.sites) for (const s in info.sites) if (info.sites[s].poly) each([info.sites[s].poly], () => p.fill());
  p.fillStyle = '#2b2f33'; each(solids, () => p.fill());
  return [left, top];
}
function arrow(g, dpr, x, y, angle, r, color) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.78, r * 0.8); g.lineTo(0, r * 0.42); g.lineTo(-r * 0.78, r * 0.8); g.closePath();
  g.lineWidth = 2.5 * dpr; g.strokeStyle = INK; g.stroke(); g.fillStyle = color; g.fill(); g.restore();
}

/** Exemplo ao lado do zoom, nas configurações: A Fábrica com o mesmo zoom do jogo e um jogador girando devagar. */
export function createMapDemo(canvas) {
  const g = canvas.getContext('2d'), plan = document.createElement('canvas'), dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.width = canvas.height = Math.round(128 * dpr);
  let info = null, zoom = 1, turning = true, k = 1, at = [0, 0], dirty = true, next = 0;
  return {
    setView(z, turn) { if (z !== zoom) dirty = true; zoom = z; turning = turn; next = 0; },
    update(now) { // ms; vale também na pausa, com o jogo parado
      if (now < next || !canvas.offsetParent) return;
      next = now + RATE * 900;
      if (!info) info = buildFabrica().info; // só quando alguém abre as configurações
      if (dirty) { dirty = false; k = w / SPAN * zoom; at = paintPlan(plan, info, k, dpr); }
      const yaw = Math.sin(now * 0.0007) * 0.9, turn = turning ? yaw : 0, low = w * (turning ? 0.58 : 0.5), room = info.sites.B;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, w); g.translate(w / 2, low); g.rotate(turn); g.drawImage(plan, (at[0] - room.x) * k, (at[1] - room.z) * k);
      g.setTransform(1, 0, 0, 1, 0, 0); arrow(g, dpr, w / 2, low, turn - yaw, 7 * dpr, '#fff');
    },
  };
}

export function createMinimap(canvas) {
  const g = canvas.getContext('2d'), plan = document.createElement('canvas');
  let match = null, world = null, characters = null, player = null;
  let zoom = 1, turning = true, size = 0, dpr = 1, k = 1, wait = 0, dirty = true, drawn = null, clock = 0; // k: pixels por metro
  let left = 0, top = 0; // canto da planta em metros
  // De onde o mapa é visto neste redesenho, e o ponto calculado por place().
  let ox = 0, oz = 0, cos = 1, sin = 0, px = 0, py = 0, mid = 0, low = 0;

  function resize() {
    size = Math.round(Math.min(Math.max(innerHeight * 0.26, 170), 260)); dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(size * dpr);
    document.documentElement.style.setProperty('--map', `${size}px`);
    dirty = true; wait = 0;
  }
  function build() { dirty = false; drawn = world.info; k = size * dpr / SPAN * zoom; [left, top] = paintPlan(plan, world.info, k, dpr); }

  /** Metros do mapa para pixels do minimapa. hold: prende na borda quem está fora. Devolve se cabe na tela. */
  function place(x, z, hold) {
    const dx = (x - ox) * k, dz = (z - oz) * k, m = EDGE * dpr, w = canvas.width;
    px = mid + dx * cos - dz * sin; py = low + dx * sin + dz * cos;
    if (px >= m && px <= w - m && py >= m && py <= w - m) return true;
    if (hold) {
      const vx = px - mid, vy = py - low;
      const t = Math.min(vx > 0 ? (w - m - mid) / vx : vx < 0 ? (m - mid) / vx : 1, vy > 0 ? (w - m - low) / vy : vy < 0 ? (m - low) / vy : 1);
      px = mid + vx * t; py = low + vy * t;
    }
    return false;
  }
  function dot(r, color) { g.beginPath(); g.arc(px, py, r * dpr, 0, TAU); g.lineWidth = 2 * dpr; g.strokeStyle = INK; g.stroke(); g.fillStyle = color; g.fill(); }
  /** C4 plantada: círculo vermelho pequeno, com um anel que cresce e some a cada segundo. */
  function pulse() {
    const t = clock % 1; g.beginPath(); g.arc(px, py, (4 + 9 * t) * dpr, 0, TAU); g.lineWidth = 2 * dpr; g.strokeStyle = ENEMY; g.globalAlpha = 1 - t; g.stroke(); g.globalAlpha = 1;
    dot(4 + 1.2 * Math.cos(t * TAU), ENEMY);
  }
  function word(s, px1, color) { g.font = `800 ${px1 * dpr}px 'Saira Condensed',Impact,sans-serif`; g.lineWidth = 3 * dpr; g.strokeStyle = INK; g.strokeText(s, px, py); g.fillStyle = color; g.fillText(s, px, py); }

  function draw() {
    const s = match.state, who = s.watching, w = canvas.width, info = world.info, bomb = s.bomb;
    const at = who ? who.position : player.state.position, yaw = who ? who.yaw : player.state.yaw, turn = turning ? yaw : 0; // turn: quanto o mapa gira; parado, quem gira é a seta
    ox = at.x; oz = at.z; cos = Math.cos(turn); sin = Math.sin(turn); mid = w / 2; low = w * (turning ? 0.58 : 0.5);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, w);
    g.save(); g.translate(mid, low); g.rotate(turn); g.translate((left - ox) * k, (top - oz) * k); g.drawImage(plan, 0, 0); g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (info?.rooms) for (const r of info.rooms) if (!r.name.startsWith('Bomb') && place(r.x, r.z, false) && Math.abs(px - w / 2) < w / 2 - r.name.length * 2.7 * dpr) { // nome cortado na borda não aparece
      g.globalAlpha = 0.62; word(r.name, 11, PAPER); g.globalAlpha = 1; }
    if (info?.sites) for (const n in info.sites) if (bomb.state !== 'planted' || bomb.site !== n) { place(info.sites[n].x, info.sites[n].z, true); word(n, 21, '#fff'); }
    const list = characters.list;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], ally = c.team === 'ally';
      if (c === who || (!ally && !(c.seen && c.alive))) continue;
      const inside = place(c.position.x, c.position.z, ally && c.alive);
      if (!c.alive) { if (inside) { const r = 3.5 * dpr; g.lineWidth = 2 * dpr; g.strokeStyle = ALLY; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(px - r, py - r); g.lineTo(px + r, py + r); g.moveTo(px + r, py - r); g.lineTo(px - r, py + r); g.stroke(); g.globalAlpha = 1; } continue; }
      if (!ally) { if (inside) dot(4.5, ENEMY); continue; }
      if (inside) arrow(g, dpr, px, py, turn - c.yaw, 7 * dpr, ALLY); else dot(3, ALLY);
      if (bomb.carrier === c) { px += 7 * dpr; py -= 7 * dpr; dot(3, C4); }
    }
    // C4 no chão só o TR sabe onde está; plantada, todo mundo vê.
    if (bomb.position && (bomb.state === 'planted' || (bomb.state === 'dropped' && s.side === 'tr'))) { place(bomb.position.x, bomb.position.z, true); if (bomb.state === 'planted') pulse(); else dot(5.5, C4); }
    arrow(g, dpr, mid, low, turn - yaw, 9 * dpr, who ? ALLY : '#fff');
  }

  addEventListener('resize', resize);
  resize();
  return {
    set(m, w, c, pl) { match = m; world = w; characters = c; player = pl; dirty = true; },
    setView(z, turn) { if (z !== zoom) dirty = true; zoom = z; turning = turn; },
    /** Redesenha no máximo 30 vezes por segundo. */
    update(dt) {
      clock += dt;
      if ((wait -= dt) > 0) return;
      wait = Math.max(wait + RATE, 0);
      if (dirty || drawn !== world.info) build();
      draw();
    },
  };
}
