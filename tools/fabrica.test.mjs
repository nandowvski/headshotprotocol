// Testes do mapa A Fábrica, sem navegador: node tools/fabrica.test.mjs
import * as THREE from 'three';
import { createWorld } from '../src/world.js';
import { createBus } from '../src/bus.js';
import { buildFabrica } from '../src/maps/fabrica.js';
import { CONFIG } from '../src/config.js';

const world = createWorld({ scene: new THREE.Scene(), renderer: null, bus: createBus() });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let fails = 0, seed = 77;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const check = (name, ok, info = '') => { if (!ok) fails++; console.log(ok ? 'ok   ' : 'FALHA', name, info); };
const R = 0.36, f1 = (v) => v.toFixed(1), at = (p) => `(${f1(p.x)}, ${f1(p.y)}, ${f1(p.z)})`;

const before = { spawn: world.spawn, bots: world.bots, colliders: world.colliders };
const t0 = performance.now(); world.load('fabrica'); const buildMs = performance.now() - t0;
const { info, bounds } = world, solids = buildFabrica().solids;
const inPoly = (poly, x, z) => { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) odd = !odd; } return odd; };
const roomAt = (x, z) => { const i = info.plan.floor.findIndex((p) => inPoly(p, x, z)); return i < 0 ? null : info.rooms[i].name; };

{ // 1. Contrato
  check('montagem rápida', buildMs < 1500, `${buildMs.toFixed(0)} ms`);
  check('dados do mapa', world.name === 'fabrica' && world.bots.length === 0 && info.spawns.tr.length === 5 && info.spawns.ct.length === 5 && info.rooms.length === info.plan.floor.length && info.plan.solids.length > 10, `${info.rooms.length} locais, ${info.plan.solids.length} obstáculos na planta, ${f1(bounds.maxX - bounds.minX)} x ${f1(bounds.maxZ - bounds.minZ)} m`);
  const A = info.sites.A, B = info.sites.B;
  check('siteAt', world.siteAt(A.x, A.z) === 'A' && world.siteAt(B.x, B.z) === 'B' && world.siteAt(0, 0) === null && [...info.spawns.tr, ...info.spawns.ct].every((s) => !world.siteAt(s.x, s.z)));
  const all = [...info.spawns.tr, ...info.spawns.ct]; let bad = 0;
  for (const s of all) {
    const p = V(s.x, s.y, s.z), v = V(0, -1, 0);
    if (!world.canStand(p, R, 1.8)) bad++;
    if (!world.moveBody(p, v, 1 / 60, { radius: R, height: 1.8, stepHeight: 0.4 }).onGround || p.distanceTo(s) > 1e-6) bad++;
    if (world.raycast(V(s.x, 1.66, s.z), V(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)), 1.5, {})) bad++;
    for (const o of all) if (o !== s && Math.hypot(o.x - s.x, o.z - s.z) < 1.2) bad++;
  }
  check('10 nascimentos livres, no chão, sem parede na cara', !bad);
}

// Alcance andando de verdade (moveBody), numa grade de 0,4 m, com as alturas que o corpo encontra.
const G = 0.4, opts = { radius: R, height: 1.8, stepHeight: 0.4, wasOnGround: true };
function flood(from, height) {
  const key = (i, k, y) => `${i},${k},${Math.round(y * 2)}`, nodes = new Map(), queue = [];
  const add = (i, k, y, prev) => { const id = key(i, k, y); let n = nodes.get(id); if (!n) { n = { i, k, y, links: [] }; nodes.set(id, n); queue.push(n); } if (prev) prev.links.push(n); return n; };
  add(Math.round(from.x / G), Math.round(from.z / G), from.y ?? 0);
  const p = V(), v = V(); opts.height = height;
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q];
    for (let a = 0; a < 8; a++) {
      const di = [1, 1, 0, -1, -1, -1, 0, 1][a], dk = [0, 1, 1, 1, 0, -1, -1, -1][a], x = (n.i + di) * G, z = (n.k + dk) * G;
      p.set(n.i * G, n.y, n.k * G); v.set(di * 5, -1, dk * 5); // 5 m/s por eixo: chega em 0,08 s
      let ok = true;
      for (let s = 0; s < 4 && ok; s++) { v.x = di * 5; v.z = dk * 5; v.y = -1; const r = world.moveBody(p, v, 0.02, opts); if (r.hitWall || !r.onGround) ok = false; }
      if (ok && Math.hypot(p.x - x, p.z - z) < 0.02 && world.canStand(p, R, height)) add(n.i + di, n.k + dk, p.y, n);
    }
  }
  return nodes;
}
const S = info.spawns, stand = flood(S.tr[0], 1.8), low = flood(S.tr[0], 1.25);
{ // 2. Todos os locais
  const count = {}, crouched = {};
  let out = 0;
  for (const [nodes, tally] of [[stand, count], [low, crouched]]) for (const n of nodes.values()) { const x = n.i * G, z = n.k * G, r = roomAt(x, z); if (r) tally[r] = (tally[r] ?? 0) + 1; else if (!info.plan.solids.some((p) => inPoly(p, x, z))) { let near = false; for (const [a, b] of [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) near ||= !!roomAt(x + a, z + b); if (!near) { out++; if (out < 4) console.log('  fora', x, z, n.y); } } }
  const missing = info.rooms.filter((r) => !((r.name === 'Duto' ? crouched : count)[r.name] > 6)).map((r) => r.name);
  check('todos os locais alcançáveis andando', !missing.length, missing.join() || Object.entries(crouched).map(([k, v]) => `${k} ${(v * G * G).toFixed(0)} m²`).join(', '));
  check('Duto só agachado', !count.Duto || count.Duto < 6, `${count.Duto ?? 0} pontos em pé`);
  const heaven = [...stand.values()].filter((n) => n.y > 2.99).length;
  check('Céu a 3 m pela escada', heaven > 40, `${heaven} pontos`);
  check('andando ninguém sai do mapa', !out, `${stand.size} pontos em pé, ${low.size} agachado`);
  check('a volta existe de todo lugar', [...S.ct].every((s) => [...stand.values()].some((n) => Math.hypot(n.i * G - s.x, n.k * G - s.z) < 0.4)));
}
{ // 3. Linha de visão entre as bases e as saídas delas para o Meio
  const pts = (room, zs) => { const poly = info.plan.floor[info.rooms.findIndex((r) => r.name === room)], res = []; for (let x = bounds.minX; x < bounds.maxX; x += 0.6) for (let z = bounds.minZ; z < bounds.maxZ; z += 0.6) if (inPoly(poly, x, z) && zs(z) && world.canStand(V(x, 0, z), R, 1.8)) res.push(V(x, 0, z)); return res; };
  const zc = Math.max(...info.plan.floor[1].map((p) => p[1])), zt = Math.min(...info.plan.floor[0].map((p) => p[1]));
  const ct = [...pts('Base CT', () => true), ...pts('Meio', (z) => z < zc + 1.5)], tr = [...pts('Base TR', () => true), ...pts('Meio', (z) => z > zt - 1.5)];
  let seen = 0, n = 0, ex = []; const d = V();
  for (const a of ct) for (const b of tr) for (const [h, g] of [[1.66, 1.75], [1.75, 1.66], [1.1, 1.1]]) {
    n++; const o = V(a.x, h, a.z); d.set(b.x, g, b.z).sub(o); const l = d.length();
    if (!world.raycast(o, d.multiplyScalar(1 / l), l, undefined)) { seen++; if (rnd() < 0.01 || ex.length < 3) ex.push(`${at(a)}->${at(b)}`); }
  }
  check('nenhuma linha de visão entre as bases', !seen, `${n} linhas de ${ct.length} x ${tr.length} pontos, ${seen} abertas ${ex.slice(0, 6).join(' ')}`);
}
{ // 4. Tempo de corrida (rifle 5,46 m/s; faca 6,74 m/s)
  const run = CONFIG.weight.rifle.run, knife = CONFIG.weight.knife.run;
  const time = (from, goal) => {
    const start = [...stand.values()].reduce((m, n) => { const d = Math.hypot(n.i * G - from.x, n.k * G - from.z); return d < m[0] ? [d, n] : m; }, [9, null])[1];
    const dist = new Map([[start, 0]]), buckets = [[start]]; // Dijkstra em baldes
    for (let b = 0; b < buckets.length; b++) for (const n of buckets[b] ?? []) {
      const dn = dist.get(n); if (Math.floor(dn * 5) !== b) continue;
      if (goal(n)) return dn;
      for (const m of n.links) { const w = dn + Math.hypot(m.i - n.i, m.k - n.k) * G; if (w < (dist.get(m) ?? Infinity) - 1e-9) { dist.set(m, w); (buckets[Math.floor(w * 5)] ??= []).push(m); } }
    }
    return Infinity;
  };
  const res = {};
  for (const [side, s] of [['TR', S.tr[0]], ['CT', S.ct[0]]]) for (const id of ['A', 'B']) { const c = info.sites[id]; res[`${side}-${id}`] = [time(s, (n) => world.siteAt(n.i * G, n.k * G) === id), time(s, (n) => Math.hypot(n.i * G - c.x, n.k * G - c.z) < 1.5)]; }
  const m = time(S.tr[0], (n) => Math.hypot(n.i * G - S.ct[0].x, n.k * G - S.ct[0].z) < 1);
  check('corrida das bases aos bombs', Object.values(res).every(([a, b]) => a / run > 5 && b / run < 14), Object.entries(res).map(([k, [a, b]]) => `${k}: ${f1(a)} m = ${f1(a / run)} s (centro ${f1(b / run)} s; faca ${f1(a / knife)} s)`).join(' | ') + ` | TR-CT ${f1(m / run)} s`);
}
{ // 5. Corpo contra paredes, diagonais e quinas: não atravessa, não prende, não treme
  const cl = (v, a, b) => Math.min(Math.max(v, a), b);
  const movers = solids.filter((s) => s.move);
  const gap = (s, x, z) => { // distância do ponto ao sólido, conta independente (0 dentro)
    if (!s.poly) return Math.hypot(x - cl(x, s.x0, s.x1), z - cl(z, s.z0, s.z1));
    if (inPoly(s.poly, x, z)) return 0;
    return Math.min(...s.poly.map(([ax, az], i) => { const [bx, bz] = s.poly[(i + 1) % s.poly.length], l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = cl(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2, 0, 1); return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t); }));
  };
  const topOf = (s, x, z) => s.axis === 'x' ? s.h0 + (s.h1 - s.h0) * (cl(x, s.x0, s.x1) - s.x0) / (s.x1 - s.x0) : s.axis === 'z' ? s.h0 + (s.h1 - s.h0) * (cl(z, s.z0, s.z1) - s.z0) / (s.z1 - s.z0) : s.cap ? 40 : s.y1;
  const depth = (p, h) => { let w = 0; for (const s of movers) { if (p.x < s.x0 - R || p.x > s.x1 + R || p.z < s.z0 - R || p.z > s.z1 + R || s.y0 >= p.y + h - 0.002) continue; const g = gap(s, p.x, p.z); if (g < R && topOf(s, p.x, p.z) > p.y + 0.42) w = Math.max(w, Math.min(R - g, topOf(s, p.x, p.z) - p.y)); } return w; };
  let out = 0, pen = 0, stuck = 0, steps = 0, high = 0, where = '';
  const spots = [...stand.values()];
  for (let i = 0; i < 1500; i++) { // passeio com pulos em alta velocidade, saindo de todo canto
    const n = spots[Math.floor(rnd() * spots.length)], p = V(n.i * G, n.y, n.k * G), v = V(), dt = [1 / 30, 1 / 60, 1 / 144, 0.05][i % 4], speed = i % 5 ? 6.7 : 20;
    let a = rnd() * 6.283, ground = true; opts.height = 1.8;
    for (let t = 0; t < 5; t += dt) {
      if (rnd() < dt * 1.5) a = rnd() * 6.283;
      v.x = Math.cos(a) * speed; v.z = Math.sin(a) * speed; v.y -= 31 * dt; if (ground && rnd() < dt * 3) v.y = 8.25;
      opts.wasOnGround = ground; ground = world.moveBody(p, v, dt, opts).onGround; steps++;
      if (steps % 4 === 0) { const d = depth(p, 1.8); if (d > pen) { pen = d; where = at(p); } }
      high = Math.max(high, p.y);
      if (!roomAt(p.x, p.z) && !roomAt(p.x + 0.45, p.z) && !roomAt(p.x - 0.45, p.z) && !roomAt(p.x, p.z + 0.45) && !roomAt(p.x, p.z - 0.45)) { out++; if (out < 3) console.log('  fora', at(p)); break; }
    }
    let best = 0;
    for (let k = 0; k < 12 && best < 0.8; k++) { const q = p.clone(), w = V(0, 8.25, 0); let g = false; for (let t = 0; t < 1; t += 1 / 60) { w.x = Math.cos(k * 0.5236) * 5; w.z = Math.sin(k * 0.5236) * 5; w.y -= 31 / 60; if (g) w.y = 8.25; opts.wasOnGround = false; g = world.moveBody(q, w, 1 / 60, opts).onGround; best = Math.max(best, Math.hypot(q.x - p.x, q.z - p.z)); } }
    if (best < 0.8) { stuck++; console.log('  preso', at(p)); }
  }
  opts.wasOnGround = true;
  check('corpo não atravessa nada nem sai do mapa', !out && pen < 0.012, `${steps} passos, penetração ${(pen * 1000).toFixed(1)} mm ${where}, y máx ${f1(high)}`);
  check('ninguém fica preso', !stuck);
  // desliza em cada parede diagonal, nos dois sentidos, sem perder a velocidade ao longo dela
  let slide = 9, shake = 0, tried = 0; const slow = [];
  for (const s of movers) if (s.poly && s.cap && s.y0 === 0) for (let i = 0; i < 4; i++) {
    const [ax, az] = s.poly[i], [bx, bz] = s.poly[(i + 1) % 4], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
    if (l < 3 || Math.abs(dx) < 0.05 || Math.abs(dz) < 0.05) continue;
    for (const rev of [1, -1]) {
      const m = rev > 0 ? 0.25 : 0.75, p = V(ax + dx * l * m - dz * 0.4, 0, az + dz * l * m + dx * 0.4), v = V(); // do lado de fora da face
      if (!world.canStand(p, R, 1.8) || !roomAt(p.x, p.z)) continue;
      let min = 9, blocked = false; tried++;
      for (let t = 0; t < 0.3; t += 1 / 60) { v.set((dx * rev * 0.8 + dz * 0.6) * 5, -0.5, (dz * rev * 0.8 - dx * 0.6) * 5); const o = p.clone(); world.moveBody(p, v, 1 / 60, opts); const along = ((p.x - o.x) * dx + (p.z - o.z) * dz) * rev * 60; if (t > 0.05) min = Math.min(min, along); if (movers.some((q) => q !== s && !q.axis && q.y0 < 1.7 && topOf(q, p.x, p.z) > 0.4 && gap(q, p.x, p.z) < R + 0.1)) { blocked = true; break; } }
      if (!blocked) { slide = Math.min(slide, min); if (min < 3.9) slow.push(at(p)); }
    }
  }
  check('desliza nas paredes diagonais', slide > 3.9 && tried > 15, `${tried} trechos, mínimo ${slide.toFixed(2)} de 4 m/s ${slow.slice(0, 4).join(' ')}`);
  const jam = S.tr[0]; void jam; // canto entre duas diagonais: empurrado, fica parado sem tremer
  for (const [x, z] of [[bounds.minX + 25, bounds.maxZ - 4], [bounds.maxX - 14, bounds.maxZ - 9]]) { const p = V(x, 0, z), v = V(); if (!roomAt(x, z)) continue; for (let t = 0; t < 400; t++) { const o = p.clone(); v.set(-3.5, -0.5, 3.5); world.moveBody(p, v, 1 / 60, opts); if (t > 380) shake = Math.max(shake, Math.abs(p.distanceTo(o))); } }
  check('sem tremor empurrando em canto diagonal', shake < 1e-3, `${shake.toExponential(1)} m`);
}
{ // 6. Tiro igual ao visual, varar e borda em faces diagonais
  const mesh = world.group.children.find((m) => m.name === 'cenario'), rc = new THREE.Raycaster(), out = {}, spots = [...stand.values()];
  mesh.updateMatrixWorld(true); mesh.geometry.computeBoundingSphere();
  let bad = 0, n = 0, soft = 0, normals = 0; const list = [];
  for (let i = 0; i < 1100; i++) {
    const s = spots[Math.floor(rnd() * spots.length)], o = V(s.i * G + rnd() * 0.02, s.y + 0.4 + rnd() * 1.5, s.k * G + rnd() * 0.02), dir = V(rnd() - 0.5, (rnd() - 0.55) * 0.5, rnd() - 0.5).normalize();
    rc.set(o, dir); rc.far = 120; n++;
    const h = rc.intersectObject(mesh, false)[0], got = world.raycast(o, dir, 120, out, true);
    if (!!h !== got) { bad++; list.push(`${at(o)} ${h?.distance.toFixed(2)} x ${got && out.distance.toFixed(2)}`); continue; }
    if (!h) continue;
    const gap = Math.abs(h.point.clone().sub(out.point).dot(out.normal));
    if (gap > 0.02) { // galinha, roda e enfeite redondo são só visual: a bala passa por eles
      if (h.distance < out.distance) soft++; else { bad++; list.push(`${at(o)} ${at(h.point)} x ${at(out.point)}`); }
    } else if (h.face.normal.dot(out.normal) < 0.96) normals++;
  }
  check('tiro igual ao visual', bad <= 2 && soft < n * 0.02 && normals <= 3, `${n} raios, ${bad} diferentes, ${soft} em enfeite sem colisão, ${normals} normais ${list.slice(0, 4).join(' | ')}`);
  let walls = 0, wrong = 0, edges = 0;
  for (let i = 0; i < 4000; i++) {
    const s = spots[Math.floor(rnd() * spots.length)], o = V(s.i * G, s.y + 1.5, s.k * G), a = rnd() * 6.283, d = V(Math.cos(a), 0, Math.sin(a)), hit = {};
    if (!world.raycast(o, d, 60, hit)) continue;
    const inAt = hit.distance; if (world.nearEdge(o, d, hit, 0.25)) edges++;
    if (!world.exit(o, d, inAt, hit)) continue;
    walls++; const back = {}; // de volta: o raio contrário tem de bater no ponto da saída
    if (!(hit.distance > inAt) || !world.raycast(hit.point.clone().addScaledVector(d, 0.01), d.clone().negate(), 1, back) || back.distance > 0.02 || back.normal.dot(hit.normal) < 0.99) wrong++;
  }
  check('varar e borda valem nas diagonais', walls > 200 && wrong < walls * 0.02 && edges > 50, `${walls} varadas, ${wrong} erradas, ${edges} perto da borda`);
}
{ // 7. Granada da Base TR no Bomb A com a física do jogo (tudo aberto por cima)
  const { createGrenades } = await import('../src/grenades.js');
  const throwAt = (from, yaw, pitch, speed, fuse) => {
    const cfg = CONFIG.weapons.he, keep = [cfg.long, cfg.fuse], bus = createBus(); let boom = null, low = 99, clock = 0, landed = null;
    cfg.long = { ...cfg.long, speed }; cfg.fuse = fuse;
    bus.on('explode', (e) => { boom ??= e.position.clone(); }); bus.on('bounce', (e) => { landed ??= { p: e.position.clone(), t: clock }; });
    const g = createGrenades({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), world, characters: { list: [], damage() {}, blind() {} }, player: { state: { position: V(0, -50, 0), velocity: V(), yaw: 0, pitch: 0, crouch: 0, alive: true }, damage() {}, addShake() {}, addRecoil() {} }, effects: { shake() {} }, bus });
    g.throwOne('he', from, V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), 'long');
    for (; clock < fuse + 0.1 && !boom; clock += 1 / 60) g.update(1 / 60);
    [cfg.long, cfg.fuse] = keep; void low;
    return { boom, landed };
  };
  const A = info.sites.A, res = [];
  let need = null;
  for (let speed = 19; speed <= 34 && !need; speed += 0.5) {
    let all = true; const lines = [];
    for (const s of [S.tr[0], S.tr[4]]) { // do meio e do canto direito da base
      const yaw = Math.atan2(-(A.x - s.x), -(A.z - s.z)); let ok = null;
      for (let deg = 25; deg <= 60 && !ok; deg += 2.5) { const r = throwAt(V(s.x, 1.6, s.z), yaw, deg * Math.PI / 180, speed, 6); if (r.landed && world.siteAt(r.landed.p.x, r.landed.p.z) === 'A' && r.landed.p.y < 0.3) ok = { deg, t: r.landed.t, end: r.boom }; }
      if (!ok) { all = false; break; } lines.push(ok);
    }
    if (all) { need = { speed, lines }; }
  }
  const M = CONFIG.modes?.destruicao ?? {}; void M; void res;
  check('granada da Base TR cai no Bomb A', !!need, need ? `velocidade mínima ${need.speed} m/s, mira ${need.lines.map((l) => l.deg + '°').join(' e ')}, voo ${need.lines.map((l) => l.t.toFixed(2) + ' s').join(' e ')}` : 'sem lance');
  if (need) {
    const v = Math.ceil(need.speed + 1), fuse = Math.ceil((Math.max(...need.lines.map((l) => l.t)) + 0.5) * 10) / 10; let hits = 0, n = 0;
    for (const s of S.tr) for (let deg = 25; deg <= 60; deg += 2.5) { n++; const r = throwAt(V(s.x, 1.6, s.z), Math.atan2(-(A.x - s.x), -(A.z - s.z)), deg * Math.PI / 180, v, fuse); if (r.boom && world.siteAt(r.boom.x, r.boom.z) === 'A') hits++; }
    check('valores sugeridos para a granada', hits >= 5, `velocidade ${v} m/s, pavio ${fuse} s: ${hits} de ${n} lances das 5 vagas explodem dentro do Bomb A`);
  }
  // sem parede invisível: um raio logo acima de cada parede passa
  let blocked = 0; const o = V(S.tr[0].x, 9, S.tr[0].z);
  for (let i = 0; i < 720; i++) { const a = i / 720 * 6.2832; if (world.raycast(o, V(Math.cos(a), 0, Math.sin(a)), 60, {})) blocked++; }
  check('céu aberto a 9 m de altura', blocked < 60, `${blocked} de 720 direções tocam chaminé ou galpão vizinho`);
}
{ // 8. Malha
  const g = world.group.children.filter((m) => m.isMesh && m.name === 'cenario')[0].geometry, tris = g.attributes.position.count / 3;
  check('orçamento de triângulos', tris < 60000, `${tris} triângulos no mapa, ${solids.length} sólidos`);
  const d = solids.filter((s) => s.draw && !s.poly && !s.axis), bad = [], axes = [['x0', 'x1', 'x'], ['y0', 'y1', 'y'], ['z0', 'z1', 'z']];
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
    const A = d[i], B = d[j]; if (A.x1 < B.x0 || B.x1 < A.x0 || A.z1 < B.z0 || B.z1 < A.z0) continue;
    for (let a = 0; a < 3; a++) for (const s of [0, 1]) { const k = axes[a][s], hide = s ? axes[a][2] : axes[a][2].toUpperCase(); if (Math.abs(A[k] - B[k]) > 0.002 || (k === 'y0' && A[k] <= 0) || A.skip?.includes(hide) || B.skip?.includes(hide)) continue; if (axes.every(([lo, hi], q) => q === a || Math.min(A[hi], B[hi]) - Math.max(A[lo], B[lo]) > 0.004)) bad.push([k, A[k].toFixed(2), f1(A.x0), f1(A.z0), f1(B.x0), f1(B.z0)].join(' ')); }
  }
  // o mesmo para as faces em pé de prismas (paredes, caixas giradas)
  const faces = []; for (const s of solids) if (s.draw && !s.axis) { const q = s.poly ?? [[s.x0, s.z1], [s.x1, s.z1], [s.x1, s.z0], [s.x0, s.z0]]; q.forEach(([x, z], i) => { const [a, b] = q[(i + 1) % q.length], l = Math.hypot(a - x, b - z), nx = -(b - z) / l, nz = (a - x) / l; if (!(s.poly && s.skip?.includes(String(i)))) faces.push({ s, x, z, l, nx, nz, off: x * nx + z * nz, wall: !!s.poly }); }); }
  faces.sort((a, b) => a.off - b.off);
  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length && faces[j].off - faces[i].off < 0.002; j++) {
    const a = faces[i], b = faces[j]; if (a.s === b.s || (!a.wall && !b.wall) || a.nx * b.nx + a.nz * b.nz < 0.99999) continue;
    const u0 = (b.x - a.x) * a.nz - (b.z - a.z) * a.nx, across = Math.min(a.l, u0 + b.l) - Math.max(0, u0), up = Math.min(a.s.y1, b.s.y1) - Math.max(a.s.y0, b.s.y0);
    if (across > 0.02 && up > 0.02) bad.push(`parede ${f1(a.x)} ${f1(a.z)} (${across.toFixed(2)} x ${up.toFixed(2)})`);
  }
  check('sem faces coplanares sobrepostas', !bad.length, `${bad.length} ${bad.slice(0, 8).join(' | ')}`);
}
{ // 9. Voltar ao treino devolve tudo igual
  world.load('treino');
  check('treino volta igual', world.name === 'treino' && world.info === null && world.siteAt(0, 0) === null && world.bots.length === before.bots.length && world.colliders === before.colliders && world.spawn.position.equals(before.spawn.position) && world.group.children.filter((m) => m.name === 'cenario').length === 1);
}
console.log(fails ? `${fails} FALHAS` : 'tudo certo');
process.exit(fails ? 1 : 0);
