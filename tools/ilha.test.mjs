// Testes da ilha do Battle Royale, sem navegador: node tools/ilha.test.mjs. Entra e sai de cada lugar com loot e procura onde o corpo fica preso.
import * as THREE from 'three';
import { createWorld } from '../src/world.js';
import { createBus } from '../src/bus.js';
import { CONFIG } from '../src/config.js';
const world = createWorld({ scene: new THREE.Scene(), renderer: null, bus: createBus() }), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), P = CONFIG.player;
let fails = 0; const check = (n, ok, i = '') => { if (!ok) fails++; console.log(ok ? 'ok   ' : 'FALHA', n, i); };
world.load('ilha'); const I = world.info, DT = 1 / 60, SPEED = 5.4, body = { radius: P.radius, height: P.standHeight, stepHeight: P.stepHeight, wasOnGround: true }, m = V();
/** Anda como o jogador (gravidade, degrau, pulo e escada de mão) por alguns quadros. Para quando completa um passo com o pé no chão. */
function walk(from, a, jump, frames, long = 0.7) {
  const p = V(from.x, from.y, from.z); let vy = 0, on = true, air = false; const cx = Math.cos(a) * SPEED, cz = Math.sin(a) * SPEED;
  for (let i = 0; i < frames || (!on && i < 240); i++) { // caindo de alto, espera pousar
    if (jump && i === 0) { vy = P.jumpSpeed; on = false; }
    body.stepHeight = on ? P.stepHeight : 0.12; body.wasOnGround = on; m.set(cx, on ? -0.5 : vy - P.gravity * DT / 2, cz);
    const y0 = p.y, r = world.moveBody(p, m, DT, body); if (r.onGround && (on || vy <= 0)) { on = true; vy = 0; } else { on = false; vy = r.hitCeiling ? 0 : vy - P.gravity * DT; } if (r.climbing) vy = 0;
    if (on && (!jump || i > 6) && Math.hypot(p.x - from.x, p.z - from.z) > long) return p;
    if (r.climbing && p.y - from.y > 0.7) return p; if (!Number.isFinite(p.y) || p.y < -30) return null;
  }
  return on || p.y - from.y > 0.5 ? p : null;
}
const key = (p) => `${Math.round(p.x / 0.45)},${Math.round(p.y / 0.6)},${Math.round(p.z / 0.45)}`;
/** Procura um caminho até goal(p) verdadeiro, guiado por cost(p). */
function search(start, cost, goal, max = 20000) {
  const seen = new Set([key(start)]), open = [[cost(start), start]]; let n = 0;
  while (open.length && n++ < max) {
    let b = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[b][0]) b = i; const [, p] = open.splice(b, 1)[0]; if (goal(p)) return p;
    for (let k = 0; k < 8; k++) for (const j of [false, true]) { const q = walk(p, k * Math.PI / 4, j, j ? 60 : 14); if (!q) continue; const id = key(q); if (seen.has(id)) continue; seen.add(id); if (goal(q)) return q; open.push([cost(q), q]); }
  }
  return null;
}
const near = (p) => I.regions.map((r) => [Math.hypot(r.x - p.x, r.z - p.z), r.name]).sort((a, b) => a[0] - b[0])[0], place = (p) => `${near(p)[1]} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
const floor = (x, z) => world.groundAt(x, z);
/** Um ponto livre no chão aberto, a uns 14 m. */
function outside(s) { for (let k = 0; k < 24; k++) { const a = k * 0.83, r = 13 + (k % 4) * 2, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, p = V(x, floor(x, z) + 0.02, z); if (p.y > 5 && world.canStand(p)) { const u = V(x, p.y + 30, z), h = {}; if (!world.raycast(u, V(0, -1, 0), 29, h) || h.point.y - p.y < 0.6) return p; } } return null; }
const spots = [...I.loot.map((s) => ({ ...s })), ...I.chests.map((s) => ({ ...s, chest: true })), ...I.nooks], badIn = [], badOut = []; const t0 = performance.now();
for (const s of spots) {
  const from = outside(s); if (!from) { badIn.push(`sem saída livre ${place(s)}`); continue; }
  const at = (p) => Math.hypot(p.x - s.x, p.z - s.z) < 1.7 && Math.abs(p.y - s.y) < 1.2, d = (p) => Math.hypot(p.x - s.x, p.z - s.z) + Math.abs(p.y - s.y) * 2;
  const got = search(from, d, at); if (!got) { badIn.push(place(s)); continue; }
  if (!search(got, (p) => Math.hypot(p.x - from.x, p.z - from.z), (p) => Math.hypot(p.x - from.x, p.z - from.z) < 2.5)) badOut.push(place(s));
}
check(`entra em todos os ${spots.length} lugares de loot e cantos do computador`, !badIn.length, badIn.join('; ')); check('e sai de todos', !badOut.length, badOut.join('; '));
{ // cada bunker: porta aberta, da sala até 9 m além do topo da escada, andando; e nada por cima da escada nem nos 4 m da saída
  const stuck = [], covered = [], doors = [];
  I.pits.forEach((q, i) => {
    world.toggle(`door${i}`, false); const top = { x: q.x + 12, z: q.z + 2 }, from = V(q.room.x, 0.1, q.room.z);
    if (!search(from, (p) => Math.hypot(top.x + 9 - p.x, top.z - p.z), (p) => p.y > q.y - 0.5 && Math.hypot(top.x + 9 - p.x, top.z - p.z) < 1.5)) stuck.push(I.regions[q.region].name); world.toggle(`door${i}`, true);
    for (let x = q.x + 0.5; x < q.x + 16; x += 0.5) for (const z of [-0.7, 0, 0.7]) { const g = x < q.x + 2.2 ? 0.06 : x < q.x + 11.8 ? 0.06 + (x - q.x - 2.2) / 9.6 * q.y : floor(x, top.z + z), h = {}; if (world.raycast(V(x, g + 0.3, top.z + z), V(0, 1, 0), 14, h)) { covered.push(`${I.regions[q.region].name} ${x.toFixed(0)}`); break; } }
  });
  for (const [[x, z], w, d, deg] of I.foot) { const a = deg * Math.PI / 180, p = V(x + Math.sin(a) * (d / 2 + 0.75), 0, z + Math.cos(a) * (d / 2 + 0.75)); p.y = floor(p.x, p.z) + 0.05; if (![0, 0.35, -0.35].some((u) => world.canStand(V(p.x + Math.cos(a) * u, p.y, p.z - Math.sin(a) * u)))) doors.push(place(p)); }
  check(`sai andando dos ${I.pits.length} bunkers`, !stuck.length, stuck.join(', ')); check('nada em cima das escadas e saídas dos bunkers', !covered.length, covered.join(', ')); check('frente das portas livre', !doors.length, doors.join('; '));
}
// Presilhas: larga o corpo por cima e ao lado de tudo e confere que ele sempre consegue ir embora
import { buildIlha } from '../src/maps/ilha.js';
const solids = buildIlha().solids, within = (p) => solids.some((s) => { if (p.x < s.x0 || p.x > s.x1 || p.z < s.z0 || p.z > s.z1 || p.y + 1 < s.y0) return false; const k = s.axis === 'x' ? (p.x - s.x0) / (s.x1 - s.x0) : (p.z - s.z0) / (s.z1 - s.z0); return p.y < (s.axis ? s.h0 + (s.h1 - s.h0) * k : s.y1) - 0.05; }); // largado dentro de um telhado: não vale, ninguém chega lá
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, stuck = [], h = {}; let tried = 0;
const N = +(process.env.N ?? 14000);
for (let i = 0; i < N; i++) {
  const c = i % 8 ? spots[Math.floor(rnd() * spots.length)] : { x: (rnd() - 0.5) * 600, z: (rnd() - 0.5) * 576 }, x = c.x + (rnd() - 0.5) * 26, z = c.z + (rnd() - 0.5) * 26, g = floor(x, z); if (g < 4.6) continue;
  const p = V(x, g + (i % 3 ? 14 * rnd() : 0.05), z); if (!world.canStand(p) || within(p)) continue; let vy = 0, on = false; for (let t = 0; t < 200 && !on; t++) { body.stepHeight = 0.12; body.wasOnGround = false; m.set(0, vy, 0); on = world.moveBody(p, m, DT, body).onGround; vy -= P.gravity * DT; } tried++;
  if (!on) { stuck.push(`nunca pousa ${place(p)}`); continue; }
  if (!search(p, (q) => -Math.hypot(q.x - p.x, q.z - p.z), (q) => Math.hypot(q.x - p.x, q.z - p.z) > 7, 900)) stuck.push(place(p));
}
check(`${tried} quedas e nenhuma presilha`, !stuck.length, `${stuck.length}: ${stuck.slice(0, 40).join('; ')}`);
// Pedra, tronco e moita
{
  const data = buildIlha(), hard = data.solids.filter((s) => s.hard), rocks = hard.filter((s) => s.poly), meshes = data.chunks.flatMap((c) => c.meshes).filter((m) => m.pos.length === 80 * 9 || m.pos.length > 500), over = []; let seen = 0;
  for (const r of rocks) { // tudo o que se vê da pedra fica dentro do corpo dela
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, near = meshes.filter((m) => { const x = m.pos[0], z = m.pos[2]; return x > r.x0 - 0.05 && x < r.x1 + 0.05 && z > r.z0 - 0.05 && z < r.z1 + 0.05 && m.pos.every((v, i) => i % 3 !== 0 || (v > r.x0 - 0.6 && v < r.x1 + 0.6)); }); if (!near.length) continue; seen++;
    const m = near.sort((a, b) => Math.hypot(a.pos[0] - cx, a.pos[2] - cz) - Math.hypot(b.pos[0] - cx, b.pos[2] - cz))[0];
    for (let i = 0; i < m.pos.length; i += 3) { const x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2]; let out = y - r.y1; r.poly.forEach(([ax, az], k) => { const [bx, bz] = r.poly[(k + 1) % r.poly.length], l = Math.hypot(bx - ax, bz - az), side = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l; r.turn ??= Math.sign((cx - ax) * (bz - az) - (cz - az) * (bx - ax)); out = Math.max(out, -side * r.turn); }); if (out > 0.02) { over.push(`${out.toFixed(2)} m em ${cx.toFixed(0)}, ${cz.toFixed(0)}`); break; } }
  }
  check(`${seen} de ${rocks.length} pedras: o desenho não passa do corpo`, seen > rocks.length * 0.95 && !over.length, over.slice(0, 5).join('; '));
  let leak = 0, shots = 0; const o = V(), d = V(), hit = {}, out = {};
  for (const s of hard) { const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, y = Math.max(s.y0, floor(cx, cz)) + 0.5; for (let k = 0; k < 6; k++) { const a = k * 1.05; o.set(cx + Math.cos(a) * 4, y, cz + Math.sin(a) * 4); d.set(-Math.cos(a), 0, -Math.sin(a)); if (!world.raycast(o, d, 6, hit) || Math.hypot(hit.point.x - cx, hit.point.z - cz) > Math.max(s.x1 - s.x0, s.z1 - s.z0) * 0.72) continue; shots++; if (world.exit(o, d, hit.distance, { point: V(), normal: V() })) leak++; } }
  check(`${shots} tiros em pedra e tronco, nenhum vara`, shots > 1000 && !leak, `${leak}`);
  const touch = data.bushes.filter((b) => data.solids.some((s) => !s.hard && s.y1 - s.y0 < 50 && b.x > s.x0 - b.s * 0.8 && b.x < s.x1 + b.s * 0.8 && b.z > s.z0 - b.s * 0.8 && b.z < s.z1 + b.s * 0.8));
  check(`${data.bushes.length} moitas (${data.bushes.filter((b) => b.s > 1.6).length} grandes), nenhuma encosta em construção`, !touch.length, `${touch.length}`);
}
{ // a terra fica sempre embaixo do piso das construções, a porta não vira degrau e nenhum item nasce enterrado
  const { terrain: t, info } = buildIlha(), over = [], step = []; let worst = 0;
  for (const [[x, z], w, d, deg] of info.foot) {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), y = t.height(x, z) + 0.06; let m = -9; const at = (u, v) => t.height(x + u * c + v * s, z - u * s + v * c);
    for (let u = -w / 2; u <= w / 2; u += 0.2) for (let v = -d / 2; v <= d / 2; v += 0.2) m = Math.max(m, at(u, v) - y); worst = Math.max(worst, m + 0.06); if (m > -0.02) over.push([m, x, z].map((q) => q.toFixed(1)).join());
    for (const v of [d / 2, d / 2 + 0.7, -d / 2, -d / 2 - 0.7]) for (const u of [-1, 0, 1]) if (Math.abs(y - at(u, v)) > 0.3) { step.push([x, z].map((q) => q.toFixed(1)).join()); break; }
  }
  const deep = [...info.loot, ...info.chests, ...info.nooks].filter((q) => q.y > 4 && [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => t.height(q.x + a, q.z + b) > q.y + 0.03)); // y abaixo de 4: salas subterrâneas
  check('grama embaixo do piso em todas as construções', !over.length, `${info.foot.length} construções, a terra varia no máximo ${worst.toFixed(2)} m sob o piso ${over.slice(0, 5).join(' ')}`); check('sem degrau nas portas', !step.length, step.slice(0, 5).join(' '));
  check('nenhum item enterrado', !deep.length, `${info.loot.length + info.chests.length + info.nooks.length} lugares ${deep.slice(0, 5).map((q) => [q.x, q.y, q.z].map((v) => v.toFixed(1)).join()).join(' ')}`);
}
console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`, fails ? `${fails} FALHA(S)` : 'TUDO OK'); process.exit(fails ? 1 : 0);
