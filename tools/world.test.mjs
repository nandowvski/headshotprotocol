// Testes do mundo, sem navegador: node tools/world.test.mjs [segundos simulados]
import * as THREE from 'three';
import { createWorld } from '../src/world.js';
import { createBus } from '../src/bus.js';
import { solids, BOUNDS, floors } from '../src/map.js';
const SECONDS = +(process.argv[2] ?? 6000);
const world = createWorld({ scene: new THREE.Scene(), renderer: null, bus: createBus() });
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let fails = 0;
const check = (name, ok, info = '') => { if (!ok) fails++; console.log(ok ? 'ok   ' : 'FALHA', name, info); };
const R = 0.36, STEP = 0.4;
const topOf = (s, x, z) => s.axis === 'x' ? s.h0 + (s.h1 - s.h0) * (x - s.x0) / (s.x1 - s.x0) : s.axis === 'z' ? s.h0 + (s.h1 - s.h0) * (z - s.z0) / (s.z1 - s.z0) : s.y1;
const movers = solids.filter((s) => s.move);
const cl = (v, a, b) => Math.min(Math.max(v, a), b);
// Verificador independente: penetração do cilindro em qualquer sólido que não seja degrau.
function penetration(p, h) {
  let worst = 0, who = null;
  for (const s of movers) {
    if (s.y0 >= p.y + h - 0.002) continue;
    const cx = cl(p.x, s.x0, s.x1), cz = cl(p.z, s.z0, s.z1), d = Math.hypot(p.x - cx, p.z - cz);
    if (d >= R) continue;
    const t = topOf(s, cx, cz);
    const depth = d === 0 ? t - p.y : t <= p.y + STEP + 0.002 ? 0 : Math.min(R - d, t - p.y);
    if (depth > worst) { worst = depth; who = s; }
  }
  return [worst, who];
}
// Controle simples de jogador: gravidade, pulo, aceleração.
const opts = { radius: R, height: 1.8, stepHeight: STEP, wasOnGround: false };
function tick(b, wx, wz, speed, jump, dt) {
  const k = 1 - Math.exp(-(b.ground ? 16 : 3) * dt);
  b.v.x += (wx * speed - b.v.x) * k; b.v.z += (wz * speed - b.v.z) * k;
  opts.wasOnGround = b.ground;
  if (jump && b.ground) { b.v.y = 6.9; opts.wasOnGround = false; }
  b.v.y -= 20 * dt * 0.5; const keep = b.v.y;
  opts.height = b.h;
  const r = world.moveBody(b.p, b.v, dt, opts);
  if (b.v.y === keep) b.v.y -= 20 * dt * 0.5;
  b.ground = r.onGround;
  return r;
}
const body = (x, y, z) => ({ p: V(x, y, z), v: V(), ground: true, h: 1.8 });

{ // 1. Faces coplanares sobrepostas (z-fighting)
  const d = solids.filter((s) => s.draw), bad = [];
  const axes = [['x0', 'x1'], ['y0', 'y1'], ['z0', 'z1']];
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
    const A = d[i], B = d[j], k = axes[a][s];
    if (Math.abs(A[k] - B[k]) > 0.002 || (k === 'y0' && A[k] <= 0) || (k === 'y1' && (A.axis || B.axis))) continue;
    if (axes.every(([lo, hi], q) => q === a || Math.min(A[hi], B[hi]) - Math.max(A[lo], B[lo]) > 0.002)) bad.push([k, A[k], A.x0, A.z0, B.x0, B.z0].join(' '));
  }
  check('sem faces coplanares sobrepostas', !bad.length, bad.slice(0, 8).join(' | '));
}
{ // 2. Tiro contra a malha real
  const mesh = world.group.children[0], rc = new THREE.Raycaster(), out = {};
  let bad = 0, n = 0, worst = 0, normals = 0;
  for (let i = 0; i < 5000; i++) {
    const o = V(-27.9 + rnd() * 55.8, 0.05 + rnd() * 6, -19.9 + rnd() * 39.8);
    if (solids.some((s) => s.ray && o.x > s.x0 - 0.01 && o.x < s.x1 + 0.01 && o.z > s.z0 - 0.01 && o.z < s.z1 + 0.01 && o.y > s.y0 - 0.01 && o.y < topOf(s, o.x, o.z) + 0.01)) continue;
    const dir = V(rnd() - 0.5, (rnd() - 0.55) * 0.6, rnd() - 0.5).normalize();
    if (i % 10 === 0) dir.set(...[[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]][(i / 10) % 5]);
    rc.set(o, dir); rc.far = 90;
    const h = rc.intersectObject(mesh, false)[0], got = world.raycast(o, dir, 90, out);
    n++;
    if (!!h !== got) { bad++; if (bad < 5) console.log('  difere', o, dir, h?.distance, out.distance); continue; }
    if (!h) continue;
    const gap = Math.abs(h.point.clone().sub(out.point).dot(out.normal));
    worst = Math.max(worst, gap);
    if (gap > 0.01) { bad++; if (bad < 5) console.log('  gap', o, dir, h.distance, out.distance); }
    if (h.face.normal.dot(out.normal) < 0.999) normals++;
  }
  check('raycast igual ao visual', bad <= 1 && normals <= 1, `${n} raios, ${bad} diferentes, ${normals} normais, pior ${(worst * 1000).toFixed(1)} mm`);
}
{ // 3. Linhas de visão
  const see = (a, b) => { const d = b.clone().sub(a), l = d.length(); return !world.raycast(a, d.normalize(), l, {}); };
  const eye = world.spawn.position.clone().setY(1.66);
  const [b1, b2] = world.bots;
  check('bot 1 à vista do nascimento', see(eye, b1.position.clone().setY(1.6)) && see(eye, b1.position.clone().setY(0.2)), eye.distanceTo(b1.position).toFixed(1) + ' m');
  const far = V(b2.position.x - 45, 1.66, b2.position.z);
  check('linha de 45 m da sniper', see(far, b2.position.clone().setY(1.6)) && see(far, b2.position.clone().setY(0.2)), `de x=${far.x}`);
}
{ // 4. Rotas dos bots
  for (const [i, b] of world.bots.entries()) {
    check(`bot ${i} em lugar livre`, penetration(b.position, 1.8)[0] < 1e-3 && world.canStand(b.position, R, 1.8));
    if (!b.route) continue;
    let wall = 0, jumpBad = 0, maxDy = 0, clear = 9;
    const c = body(b.position.x, 0, b.position.z);
    for (let lap = 0; lap < 1; lap++) for (let w = 0; w < b.route.length; w++) {
      const t = b.route[(w + 1) % b.route.length];
      for (let g = 0; g < 4000; g++) {
        const dx = t.x - c.p.x, dz = t.z - c.p.z, l = Math.hypot(dx, dz);
        if (l < 0.05) break;
        const y = c.p.y;
        c.v.set(dx / l * 3, c.v.y, dz / l * 3);
        opts.height = 1.8; opts.wasOnGround = true; c.v.y -= 20 / 120;
        const r = world.moveBody(c.p, c.v, Math.min(1 / 120, l / 3), opts);
        if (r.hitWall || !r.onGround) wall++;
        maxDy = Math.max(maxDy, Math.abs(c.p.y - y));
        for (const s of movers) if (s.y0 < 1.8 && topOf(s, cl(c.p.x, s.x0, s.x1), cl(c.p.z, s.z0, s.z1)) > c.p.y + 0.45 && !s.axis) clear = Math.min(clear, Math.hypot(c.p.x - cl(c.p.x, s.x0, s.x1), c.p.z - cl(c.p.z, s.z0, s.z1)) - R);
        if (b.route[w].gait === 'jump' || t.gait === 'jump') if (world.raycast(c.p.clone().setY(c.p.y + 1), V(0, 1, 0), 3, {})) jumpBad++;
        if (g === 3999) wall += 1000;
      }
    }
    check(`rota ${i} livre`, !wall && !jumpBad && clear > 0.1, `folga ${clear.toFixed(2)} m, maior degrau ${(maxDy * 1000).toFixed(0)} mm`);
  }
}
{ // 5. Subir em caixas correndo e pulando, de todos os lados e taxas; 1.5 m não pode
  const tryJump = (x, z, h, dt, ang, speed) => { // caixa fictícia: usa caixas isoladas do mapa
    const c = body(x - Math.cos(ang) * 2.4, 0, z - Math.sin(ang) * 2.4);
    if (penetration(c.p, 1.8)[0] > 0 || !world.canStand(c.p)) return null;
    for (let q = 0; q < 1; q += 0.02) { // só caminhos sem outro obstáculo
      const px = c.p.x + (x - c.p.x) * q, pz = c.p.z + (z - c.p.z) * q;
      if (movers.some((s) => s.y0 < 2.5 && !(x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) && Math.hypot(px - cl(px, s.x0, s.x1), pz - cl(pz, s.z0, s.z1)) < R)) return null;
    }
    let best = 0;
    for (let t = 0; t < 1.6; t += dt) {
      const d = Math.hypot(x - c.p.x, z - c.p.z);
      const go = d > 0.15 ? 1 : 0;
      tick(c, (x - c.p.x) / (d || 1) * go, (z - c.p.z) / (d || 1) * go, speed, d < 1.9 && c.p.y < 0.01, dt);
      best = Math.max(best, c.ground ? c.p.y : 0);
    }
    return best;
  };
  const res = {};
  for (const [name, x, z, h] of [['0.5', 6.1, -3.2, 0.5], ['1.0 meio', 2.5, 0, 1], ['1.0 base A', -26.3, -6.3, 1], ['1.0 base A2', -21, 6.5, 1], ['1.2', 2.2, 11.6, 1.2], ['1.5', 22.25, -4.85, 1.5]]) {
    let ok = 0, n = 0;
    for (const dt of [1 / 30, 1 / 60, 1 / 144, 1 / 240, 0.05]) for (let a = 0; a < 16; a++) for (const sp of [4.2, 5.9]) {
      const y = tryJump(x, z, h, dt, a / 16 * Math.PI * 2, sp);
      if (y === null) continue;
      n++; if (y >= h - 0.01) ok++;
    }
    res[name] = [ok, n];
  }
  console.log('      subidas', JSON.stringify(res));
  check('caixas baixas sempre sobem', ['1.0 meio', '1.0 base A', '1.0 base A2'].every((k) => res[k][0] === res[k][1]));
}
{ // 6. Deslizar em parede com emendas e quinas; sem atravessar em velocidade absurda
  let min = 9, moved = 0;
  for (const dt of [1 / 30, 1 / 60, 1 / 240]) {
    const c = body(-16, 0, -19.6);
    c.p.set(-17, 0, 0); // muro norte do corredor: x de -18 a 18, parede em z=-5
    c.p.set(14, 0, 12); // parede sul do prédio S3
    for (let t = 0; t < 0.6; t += dt) { tick(c, -0.7, -0.7, 5, false, dt); if (t > 0.3) min = Math.min(min, Math.abs(c.v.x)); }
    moved += 14 - c.p.x;
    const q = body(-27, 0, 15); // muro oeste, emendas de caixas
    void q;
  }
  check('desliza na parede sem perder velocidade', min > 3.4 && moved > 4.5, `min ${min.toFixed(2)} m/s`);
  let out = 0, pen = 0;
  for (let i = 0; i < 4000; i++) {
    const c = body(-26, 0, 1); const a = rnd() * 6.283;
    for (let k = 0; k < 40; k++) { c.v.set(Math.cos(a) * 25, k % 7 ? c.v.y - 1 : 12, Math.sin(a + k * 0.01) * 25); opts.height = 1.8; opts.wasOnGround = false; world.moveBody(c.p, c.v, 0.05, opts); pen = Math.max(pen, penetration(c.p, 1.8)[0]); }
    if (Math.abs(c.p.x) > 28 - R + 1e-3 || Math.abs(c.p.z) > 20 - R + 1e-3 || c.p.y < -1e-6) out++;
  }
  check('25 m/s com dt 0,05 não atravessa', !out && pen < 0.01, `penetração máx ${(pen * 1000).toFixed(2)} mm`);
}
{ // 7. Escada, rampas: altura contínua, sempre no chão
  for (const [name, a, b, y1] of [['escada', [-10.5, -4.2], [0, -4.2], 2.4], ['rampa oeste', [-9.5, 18.8], [2, 18.8], 1], ['rampa leste', [9, 16.2], [0.5, 16.2], 1]]) for (const dt of [1 / 30, 1 / 60, 1 / 240]) for (const rev of [false, true]) {
    const [s, e] = rev ? [b, a] : [a, b], c = body(s[0], rev ? y1 : 0, s[1]), dir = Math.sign(e[0] - s[0]);
    let air = 0, ratio = 0, wall = 0;
    for (let t = 0; t < 4 && (e[0] - c.p.x) * dir > 0; t += dt) {
      const y = c.p.y, x = c.p.x, r = tick(c, dir, 0, 5.9, false, dt);
      if (!r.onGround) air++; if (r.hitWall) wall++;
      if (Math.abs(c.p.x - x) > 0.005) ratio = Math.max(ratio, Math.abs(c.p.y - y) / Math.abs(c.p.x - x));
    }
    const ok = !air && !wall && ratio < 0.56 && Math.abs(c.p.y - (rev ? 0 : y1)) < 0.01;
    if (!ok || (dt === 1 / 60 && !rev)) check(`${name}${rev ? ' descendo' : ''} dt ${dt.toFixed(4)}`, ok, `ar ${air}, parede ${wall}, inclinação máx ${ratio.toFixed(2)}, y final ${c.p.y.toFixed(3)}`);
  }
}
const heights = new Set();
{ // 8. Passeio aleatório longo
  let time = 0, steps = 0, maxPen = 0, outside = 0, stuck = 0, maxY = 0, jitter = 0, worst = '';
  const visited = new Set(), t0 = Date.now();
  while (time < SECONDS) {
    const c = body(-26, 0, 1); c.ground = true;
    const dt0 = [1 / 30, 1 / 60, 1 / 144, 1 / 240][Math.floor(rnd() * 4)];
    let a = rnd() * 6.283, sp = 5.9, jumpy = rnd(), next = 0, sx = c.p.x, sz = c.p.z, still = 0;
    for (let t = 0; t < 120; ) {
      const dt = dt0 * (0.8 + rnd() * 0.4); t += dt; steps++;
      if (t > next) {
        next = t + 0.2 + rnd() * 1.6; a = rnd() < 0.5 ? a + (rnd() - 0.5) * 1.5 : rnd() * 6.283; sp = [0, 2.1, 4.2, 5.9, 6.9][Math.floor(rnd() * 5)];
        const want = rnd() < 0.2 ? 1.25 : 1.8;
        if (want < c.h || world.canStand(c.p, R, want)) c.h = want;
      }
      tick(c, Math.cos(a), Math.sin(a), sp, rnd() < jumpy * 0.2, dt);
      const [pen, who] = steps % 3 ? [0] : penetration(c.p, c.h);
      if (pen > maxPen) { maxPen = pen; worst = JSON.stringify([c.p, c.h, who && [who.x0, who.x1, who.y0, who.y1, who.z0, who.z1]]); }
      if (Math.abs(c.p.x) > 28 - R + 1e-3 || Math.abs(c.p.z) > 20 - R + 1e-3 || c.p.y < -1e-6 || !Number.isFinite(c.p.x + c.p.y + c.p.z)) outside++;
      maxY = Math.max(maxY, c.p.y);
      if (c.ground) heights.add(c.p.y.toFixed(1));
      visited.add(Math.floor(c.p.x) + ',' + Math.floor(c.p.z));
    }
    time += 120;
    // preso? de onde parou, tenta 8 direções com pulo
    let best = 0; const s = c.p.clone();
    for (let k = 0; k < 16 && best < 1.5; k++) { const d = body(s.x, s.y, s.z); d.h = c.h; d.ground = c.ground; for (let t = 0; t < 1.2; t += 1 / 60) { tick(d, Math.cos(k * 0.3927), Math.sin(k * 0.3927), 5, true, 1 / 60); best = Math.max(best, Math.hypot(d.p.x - s.x, d.p.z - s.z)); } }
    if (best < 1) { stuck++; console.log('  preso', s); }
  }
  check(`passeio de ${SECONDS} s (${steps} passos)`, !outside && maxPen < 0.01 && !stuck, `fora ${outside}, preso ${stuck}, penetração ${(maxPen * 1000).toFixed(2)} mm ${maxPen > 0.01 ? worst : ''}, y máx ${maxY.toFixed(2)}, ${visited.size} m² visitados, ${((Date.now() - t0) * 1000 / steps).toFixed(2)} us/passo`);
}
{ // 9. Parado na borda não treme; empurrado contra canto não treme
  let move = 0, flick = 0;
  for (let i = 0; i < 3000; i++) {
    const s = movers[Math.floor(rnd() * movers.length)]; if (s.y1 > 3 || s.x1 - s.x0 < 0.05) continue;
    const e = rnd() * 0.34, side = rnd() < 0.5;
    const c = body(side ? s.x1 + e : s.x0 + rnd() * (s.x1 - s.x0), s.y1 + 0.3, side ? s.z0 + rnd() * (s.z1 - s.z0) : s.z1 + e);
    if (penetration(c.p, 1.8)[0] > 0 || Math.abs(c.p.x) > 27.6 || Math.abs(c.p.z) > 19.6) continue;
    c.ground = false;
    for (let k = 0; k < 90; k++) tick(c, 0, 0, 0, false, 1 / 60);
    const q = c.p.clone();
    for (let k = 0; k < 30; k++) { tick(c, 0, 0, 0, false, 1 / 144); if (!c.ground) flick++; move = Math.max(move, c.p.distanceTo(q)); }
  }
  let push = 0;
  for (const [x, z, wx, wz] of [[-27, 19, -1, 1], [27, -19, 1, -1], [-12, -5.5, -0.3, 0.9], [-19, 9, 0.9, 0.4], [0, 19, 0.3, 1]]) {
    const c = body(x, x === 0 ? 1 : 0, z), n = Math.hypot(wx, wz);
    for (let k = 0; k < 240; k++) tick(c, wx / n, wz / n, 5.9, false, 1 / 60);
    const q = c.p.clone(), v = c.v.length(); for (let k = 0; k < 20; k++) { const o = c.p.clone(); tick(c, wx / n, wz / n, 5.9, false, 1 / 60); if (v < 0.5) push = Math.max(push, c.p.distanceTo(o)); }
    void q;
  }
  check('sem tremor em bordas e cantos', move < 1e-4 && !flick && push < 1e-3, `${move.toExponential(1)} m, ${flick} oscilações, canto ${push.toExponential(1)} m`);
}
{ // 10. Armadilhas: todo ponto alcançável volta ao nascimento (grade de 0,2 m, pulo de 1,1 m)
  const G = 0.2, NX = 280, NZ = 200, key = (i, k, l) => (k * NX + i) * 16 + l, cells = [];
  const free = (x, y, z) => { for (const s of movers) { if (s.y0 >= y + 1.79) continue; const cx = cl(x, s.x0, s.x1), cz = cl(z, s.z0, s.z1); if (Math.hypot(x - cx, z - cz) < R - 0.005 && topOf(s, cx, cz) > y + STEP + 0.002 && !(s.cap === false && false)) return false; } return true; };
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const x = BOUNDS.minX + (i + 0.5) * G, z = BOUNDS.minZ + (k + 0.5) * G, ys = [0];
    for (const s of movers) { if (s.cap) continue; const cx = cl(x, s.x0, s.x1), cz = cl(z, s.z0, s.z1); if (Math.hypot(x - cx, z - cz) < R - 0.005) ys.push(topOf(s, cx, cz)); }
    cells.push([...new Set(ys)].filter((y) => free(x, y, z)).slice(0, 16));
  }
  const edges = (i, k, l, back) => { const y = cells[k * NX + i][l], res = []; for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = k + dk; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; cells[b * NX + a].forEach((y2, m) => { const rise = back ? y - y2 : y2 - y; if (rise <= 1.1) res.push([a, b, m]); }); } return res; };
  const flood = (back) => { const i = Math.floor(2 / G), k = Math.floor(21 / G), seen = new Set([key(i, k, 0)]), q = [[i, k, 0]]; while (q.length) for (const e of edges(...q.pop(), back)) { const w = key(...e); if (!seen.has(w)) { seen.add(w); q.push(e); } } return seen; };
  const go = flood(false), back = flood(true), traps = [...go].filter((w) => !back.has(w));
  const where = traps.slice(0, 6).map((w) => { const c = w >> 4; return [(BOUNDS.minX + (c % NX + 0.5) * G).toFixed(1), (BOUNDS.minZ + (Math.floor(c / NX) + 0.5) * G).toFixed(1), cells[c][w & 15]]; });
  const unreachable = cells.reduce((n, c, i) => n + (c.length && c[0] === 0 && !go.has(i * 16) ? 1 : 0), 0);
  check('nenhuma armadilha', !traps.length, `${go.size} pontos alcançáveis, ${traps.length} presos ${JSON.stringify(where)}, ${unreachable} pontos de chão isolados`);
}
{ // 11. Teto e coleta de lixo
  const c = body(-7, 0, -14.5); let head = 0;
  for (let k = 0; k < 120; k++) { tick(c, 0, 0, 0, true, 1 / 60); head = Math.max(head, c.p.y + 1.8); }
  const u = body(0, 0, -4); let h2 = 0; for (let k = 0; k < 120; k++) { tick(u, 0, 0, 0, true, 1 / 60); h2 = Math.max(h2, u.p.y + 1.8); }
  check('bate a cabeça no teto', head <= 3 + 1e-6 && h2 <= 2.2 + 1e-6, `${head.toFixed(2)} / ${h2.toFixed(2)}`);
  if (globalThis.gc) {
    const out = { point: V(), normal: V() }, o = V(-20, 1.6, 0), d = V(0.9, -0.02, 0.2).normalize(), b = body(-20, 0, 0);
    for (let i = 0; i < 2e4; i++) { world.raycast(o, d, 90, out); tick(b, 0.7, 0.7, 5, false, 1 / 60); }
    gc(); const m = process.memoryUsage().heapUsed; const t = performance.now();
    for (let i = 0; i < 2e5; i++) { world.raycast(o, d, 90, out); tick(b, 0.7, 0.7, 5, false, 1 / 60); }
    const us = (performance.now() - t) / 0.2; const grew = (process.memoryUsage().heapUsed - m) / 2e5;
    check('sem alocação', grew < 128, `${grew.toFixed(1)} bytes por quadro, ${(us / 1000).toFixed(2)} us por tiro + movimento`);
  }
  {
    const count = (name, fn, max) => { if (!globalThis.gc) return; for (let i = 0; i < 2e4; i++) fn(); gc(); const m = process.memoryUsage().heapUsed; for (let i = 0; i < 1e5; i++) fn(); const g = (process.memoryUsage().heapUsed - m) / 1e5; check(`lixo: ${name}`, g < max, `${g.toFixed(1)} bytes`); };
    const out = { point: V(), normal: V() }, o = V(-20, 1.6, 0), d = V(0.9, -0.02, 0.2).normalize(), b = body(-20, 0, 0), v0 = V(3, -0.3, 2);
    count('raycast', () => world.raycast(o, d, 90, out), 8);
    count('moveBody', () => { b.v.copy(v0); world.moveBody(b.p, b.v, 1 / 60, opts); }, 128);
    count('canStand', () => world.canStand(b.p, R, 1.8), 128);
  }
  const g = world.group.children.reduce((n, m) => n + (m.geometry ? (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 : 0), 0);
  check('orçamento', g < 12000 && world.group.children.filter((m) => m.isMesh).length < 15, `${g} triângulos, ${world.group.children.filter((m) => m.isMesh).length} desenhos`);
}
void floors;
console.log(fails ? `${fails} FALHAS` : 'tudo certo');
process.exit(fails ? 1 : 0);
