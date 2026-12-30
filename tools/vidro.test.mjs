// node tools/vidro.test.mjs: vidros que quebram. O tiro passa, quebra uma vez só, volta na rodada nova, granada atravessa e a rede conta a todos.
import * as THREE from 'three';
const { createWorld } = await import('../src/world.js'), { createBus } = await import('../src/bus.js'), { BALLISTICS, createShot } = await import('../src/ballistics.js'), { createServer } = await import('../src/net/server.js');
let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
const bus = createBus(), w = createWorld({ scene: new THREE.Scene(), renderer: null, bus }), seen = []; bus.on('glassBreak', (e) => seen.push(e.id));
const V = (x, y, z) => new THREE.Vector3(x, y, z), nobody = { raycast: () => false }, hit = {};
w.load('paraiso'); ok(w.panes.length === 1, 'Paraíso: um vidro, o da janela do meio');
const b = w.panes[0], c = V((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
for (const s of [1, -1]) for (const [dy, dz] of [[0, 0], [0.6, 1.7], [-0.6, -1.7], [0.6, -1.7], [-0.6, 1.7]]) { // de dentro e de fora, no miolo e nos cantos
  w.mendGlass(); const o = V(c.x - s * 1.5, c.y + dy, c.z + dz), d = V(s, 0, 0); w.raycast(o, d, 60, hit); const first = hit.pane; const shot = createShot(); shot.origin.copy(o); shot.direction.copy(d); BALLISTICS.hitscan({ world: w, characters: nobody }, shot);
  const past = Math.abs(shot.end.x - o.x); ok(first === 0 && past > 3 && w.broken.has(0), `tiro passa pela janela (lado ${s}, ${dy}, ${dz})`, past.toFixed(1) + ' m');
}
{ w.mendGlass(); const n = seen.length, shot = createShot(); for (let i = 0; i < 3; i++) { shot.origin.set(c.x - 1.5, c.y, c.z); shot.direction.set(1, 0, 0); BALLISTICS.hitscan({ world: w, characters: nobody }, shot); } ok(seen.length === n + 1, 'três tiros quebram uma vez só'); }
{ w.mendGlass(); const shot = createShot(), man = { raycast: (o, d, max, out) => { if (max < 1) return false; out.distance = 1; out.point.copy(o).addScaledVector(d, 1); return true; } }; shot.origin.set(c.x - 1.5, c.y, c.z); shot.direction.set(1, 0, 0); BALLISTICS.hitscan({ world: w, characters: man }, shot); ok(shot.hit === 'character' && !w.broken.size, 'quem está na frente do vidro segura a bala, e o vidro fica'); }
{ const o = V(c.x - 1.5, c.y - 1.0, c.z), v = V(5, 0, 0); w.mendGlass(); const p = V(c.x - 1.5, b.y0 - 0.95, c.z), body = { radius: 0.36, height: 1.8, stepHeight: 0.4 }; for (let i = 0; i < 30; i++) { v.set(5, 0, 0); p.y = b.y0 + 0.02; w.moveBody(p, v, 1 / 60, body); } ok(p.x < c.x, 'vidro inteiro segura o corpo'); w.breakPane(0); for (let i = 0; i < 30; i++) { v.set(5, 0, 0); p.y = b.y0 + 0.02; w.moveBody(p, v, 1 / 60, { ...body, height: 1.5 }); } ok(p.x > c.x + 0.3, 'quebrado, dá para passar'); }
bus.emit('roundStart', {}); ok(!w.broken.size && w.raycast(V(c.x - 1.5, c.y, c.z), V(1, 0, 0), 60, hit) && hit.pane === 0, 'rodada nova: vidro inteiro');
ok(w.breakGlass(V(c.x - 9, c.y, c.z), 3) === 0 && w.breakGlass(V(c.x - 2, c.y - 0.8, c.z), 3) === 1, 'breakGlass(ponto, raio): longe não, perto sim');
w.mendGlass(); ok(w.breakGlass(V(c.x - 1, c.y + 4, c.z), 6) === 0, 'atrás de parede ou teto não quebra');
// Granada
{ const { createGrenades } = await import('../src/grenades.js'); w.mendGlass(); const player = { state: { position: V(0, 0, 0), velocity: V(0, 0, 0), alive: true, yaw: 0, pitch: 0 }, damage() {} }, g = createGrenades({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), world: w, characters: { list: [], raycast: () => false, damage() {}, blind() {} }, player, effects: {}, bus }); let far = -99; bus.on('explode', (e) => { far = e.position.x; });
  g.throwOne('he', V(c.x - 1.6, c.y, c.z), V(1, 0.05, 0).normalize(), 'long'); for (let i = 0; i < 400; i++) g.update(1 / 60); ok(w.broken.has(0) && far > c.x + 3, 'granada atravessa a janela e quebra o vidro', `parou a ${(far - c.x).toFixed(1)} m`); }
// Servidor da partida online
{ w.mendGlass(); const out = [], s = createServer({ world: w, send: (to, m) => out.push(m) }); s.room([{ id: 'a', name: 'A', side: 'tr' }, { id: 'b', name: 'B', side: 'ct' }]); s.start(); s.receive('a', { k: 'hi', s: 'x' }); s.receive('b', { k: 'hi', s: 'y' }); s.update(0.1);
  const r = s.state.rd, n = () => out.filter((m) => m.k === 'glass').length; s.receive('a', { k: 'glass', r, i: 0, p: [1, 2, 3], d: [1, 0, 0] }); s.receive('b', { k: 'glass', r, i: 0 }); ok(n() === 1 && s.state.gl.join() === '0', 'servidor avisa todos uma vez');
  s.receive('a', { k: 'glass', r: r - 1, i: 0 }); s.receive('a', { k: 'glass', r, i: 99 }); s.receive('a', { k: 'glass', r, i: 'x' }); ok(n() === 1, 'pedido velho ou torto não vale'); }
// Ilha
w.load('ilha'); { const n = w.panes.length; ok(n > 200, 'casas da ilha com vidro', `${n} janelas`); let bad = 0; for (const p of w.panes) { const m = V((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2), d = p.x1 - p.x0 < p.z1 - p.z0 ? V(1, 0, 0) : V(0, 0, 1); m.addScaledVector(d, -0.5); if (!w.raycast(m, d, 2, hit) || hit.pane !== p.pane || !w.smash(hit, d) || (w.raycast(m, d, 0.9, hit) && hit.distance < 0.7)) bad++; } ok(bad <= n * 0.02, 'todo vidro da ilha quebra e deixa o vão livre', `${bad} com algo encostado`); w.load('ilha'); ok(!w.broken.size, 'partida nova: vidros inteiros');
  const o = V(0, 12, 0), d = V(1, -0.05, 0.3).normalize(); let t = performance.now(); for (let i = 0; i < 20000; i++) { d.set(Math.cos(i), -0.05, Math.sin(i)).normalize(); w.raycast(o, d, 160, hit); } console.log('     raio na ilha', ((performance.now() - t) / 20).toFixed(1), 'µs'); t = performance.now(); for (let i = 0; i < 1000; i++) w.breakGlass(V(0, 200, 0), 3); console.log('     breakGlass sem vidro perto', (performance.now() - t).toFixed(1), 'µs'); }
process.exit(fail ? 1 : 0);
