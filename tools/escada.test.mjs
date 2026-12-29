// node tools/escada.test.mjs: escada de mão do Bomb A no Paraíso. Subir, parar no meio, largar, passar pela frente e pular.
import * as THREE from 'three';
const { createWorld } = await import('../src/world.js'), { createNav } = await import('../src/nav.js'), { createBus } = await import('../src/bus.js');
let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
const w = createWorld({ scene: new THREE.Scene(), renderer: null, bus: createBus() }); w.load('paraiso'); const l = w.info.ladders[0], o = { radius: 0.36, height: 1.8, stepHeight: 0.4 };
/** Anda como o jogador: velocidade pedida, gravidade quando no ar. */
function walk(p, vx, vz, s, vy = 0) { const v = new THREE.Vector3(vx, vy, vz); let g = vy <= 0, top = -9; for (let i = 0; i < s * 60; i++) { v.x = vx; v.z = vz; v.y = g ? -1 : v.y - 18 / 60; const r = w.moveBody(p, v, 1 / 60, { ...o, wasOnGround: g }); g = r.onGround; if (g) v.y = 0; top = Math.max(top, p.y); } return { g, top }; }
const at = (dx, dz, y = l.y0) => new THREE.Vector3(l.x + dx, y, l.z + dz);
for (const dz of [-0.4, 0, 0.4]) { const p = at(-3, dz), r = walk(p, 5, 0, 2.2); ok(Math.abs(p.y - l.y1) < 0.02 && p.x > l.x + 0.5 && r.g, `sobe andando de frente (${dz})`, `y ${p.y.toFixed(2)} x ${(p.x - l.x).toFixed(2)}`); }
{ const p = at(-1.5, 0); walk(p, 5, 0, 0.55); const y = p.y; walk(p, 0, 0, 1); ok(y > l.y0 + 0.5 && y < l.y1 - 0.3 && p.y === y, 'soltou no meio: fica parado', y.toFixed(2)); walk(p, -4, 0, 1); ok(Math.abs(p.y - l.y0) < 0.02, 'puxou para trás: desce'); }
{ const p = at(-0.5, -3); const r = walk(p, 0, 5, 1.2); ok(r.top < l.y0 + 0.02 && p.z > l.z + 2, 'passar pela frente não prende'); }
{ const p = at(-1.2, 0); walk(p, 4, 0, 1.5, 7); ok(Math.abs(p.y - l.y1) < 0.02, 'pular nela também sobe'); }
{ const p = at(3, 0, l.y1), r = walk(p, -5, 0, 1.6); ok(Math.abs(p.y - l.y0) < 0.02 && r.g, 'sair andando por cima cai no chão'); }
// Os bots não sobem por ela (com eles subindo, o TR ganhava 70% das rodadas): a malha só precisa seguir inteira e desviar da frente dela.
const nav = createNav(w), I = w.info; nav.build([...I.spawns.tr, ...I.spawns.ct], [new THREE.Vector3(), new THREE.Vector3()]); const near = (x, y, z) => nav.nearest(x, y, z, 1.5);
const r = nav.solve(near(l.x - 3, l.y0, l.z), near(l.x + 1.5, l.y0, l.z)); ok(r.ok && r.length < 14, 'bot passa para baixo da sacada desviando da escada', r.length?.toFixed(1));
process.exit(fail ? 1 : 0);
