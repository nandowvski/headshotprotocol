// Testes do mapa Paraíso, sem navegador: node tools/paraiso.test.mjs
import * as THREE from 'three';
import { createWorld } from '../src/world.js';
import { createNav } from '../src/nav.js';
import { createBus } from '../src/bus.js';
const world = createWorld({ scene: new THREE.Scene(), renderer: null, bus: createBus() }), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let fails = 0; const check = (n, ok, i = '') => { if (!ok) fails++; console.log(ok ? 'ok   ' : 'FALHA', n, i); };
const px = (x) => (x / 0.3 + 220).toFixed(0), pz = (z) => (z / 0.3 + 214).toFixed(0);
const t0 = performance.now(); world.load('paraiso'); const ms = performance.now() - t0;
const I = world.info, all = [...I.spawns.tr, ...I.spawns.ct], hit = {};
check('montagem rápida', ms < 1500, `${ms.toFixed(0)} ms`);
let bad = 0; for (const s of all) { const p = V(s.x, s.y, s.z); if (!world.canStand(p) || !world.moveBody(p, V(0, -1, 0), 1 / 60).onGround || Math.abs(p.y - s.y) > 0.01) bad++; if (world.siteAt(s.x, s.z)) bad++; }
check('10 nascimentos livres e no chão', !bad);
const sees = (a, b) => { const d = b.clone().sub(a), l = d.length(); return !world.raycast(a, d.divideScalar(l), l - 0.02, hit); };
let seen = 0; for (const a of I.spawns.tr) for (const b of I.spawns.ct) for (const h of [0.3, 1.6]) if (sees(V(a.x, a.y + 1.6, a.z), V(b.x, b.y + h, b.z))) seen++;
check('os times não se veem ao nascer', !seen);
const nav = createNav(world), S = nav.build(all, [V(), V()]);
let back = 0; for (let i = 0; i < nav.count; i++) back += nav.room[i];
check('todo lugar alcançado tem volta', back === nav.count, `${back} de ${nav.count} pontos`);
const levels = { 'Base TR': 5.35, 'Base CT': 2.4, 'Bomb A': 4.6, 'Bomb B': 4.6, Meio: 2.4, Passarela: 4.6, Curto: 4.6, Rato: 0, Janela: 4.6, Selva: 4.6, Mercado: 4.6, Apartamentos: 7, Corredor: 7, Casarão: 5.35, Palácio: 7.8, Sacada: 7.8 };
const home = nav.nearest(all[0].x, all[0].y, all[0].z);
for (const [name, y] of Object.entries(levels)) { const r = I.rooms.find((q) => q.name === name), n = nav.nearest(r.x, y, r.z, 1.5), ok = n >= 0 && Math.abs(nav.y[n] - y) < 0.3 && nav.solve(home, n).ok; if (!ok) check(`chega a ${name}`, false, n >= 0 ? nav.y[n] : 'fora'); }
check('todos os lugares da planta alcançados, na altura certa', !fails);
const len = (k, q) => nav.solve(nav.nearest(I.spawns[k][0].x, I.spawns[k][0].y, I.spawns[k][0].z), nav.nearest(I.sites[q].x, I.sites[q].y, I.sites[q].z)).length;
check('CT chega antes aos dois bombs', len('ct', 'A') < len('tr', 'A') && len('ct', 'B') < len('tr', 'B'), ['A', 'B'].map((q) => `${q}: CT ${len('ct', q).toFixed(0)} m, TR ${len('tr', q).toFixed(0)} m`).join('; '));
// Fresta: da altura dos olhos, na horizontal e para baixo, a vista sempre termina numa parede ou num piso do mapa (da sacada, a 9,4 m, dá para ver por cima dos telhados)
const leaks = []; let rays = 0; const d = V();
for (let i = 0; i < nav.count; i += 7) for (let k = 0; k < 24; k++) for (const v of [0, -0.12]) {
  const a = (k + (i % 5) / 5) / 24 * 6.28319, o = V(nav.x[i], nav.y[i] + (nav.low[i] ? 1 : 1.62), nav.z[i]); d.set(Math.cos(a), v, Math.sin(a)).normalize(); rays++;
  const got = world.raycast(o, d, 120, hit), out = !got || hit.point.x < world.bounds.minX - 1 || hit.point.x > world.bounds.maxX + 1 || hit.point.z < world.bounds.minZ - 1 || hit.point.z > world.bounds.maxZ + 1 || (hit.point.y < 0.01 && nav.y[i] > 2.3 && !(hit.point.x > -12 && hit.point.x < 6.5 && hit.point.z > -35 && hit.point.z < -8));
  if (out && !(!got && o.y > 9.1)) leaks.push(`${px(o.x)},${pz(o.z)}->${got ? `${px(hit.point.x)},${pz(hit.point.z)}` : 'céu'}`);
}
check('nenhuma fresta para fora do mapa', !leaks.length, `${rays} olhares, ${leaks.length} vazam: ${leaks.slice(0, 12).join(' ')}`);
// Corpo jogado contra todas as paredes não sai
let escaped = 0; const box = world.bounds;
for (let i = 3; i < nav.count; i += 61) for (let k = 0; k < 6; k++) { const a = k * 1.047 + i, p = V(nav.x[i], nav.y[i], nav.z[i]), v = V(); for (let t = 0; t < 40; t++) { v.x = Math.cos(a) * 6; v.z = Math.sin(a) * 6; v.y = t === 5 ? 6 : v.y - 0.3; world.moveBody(p, v, 1 / 60, { radius: 0.36, height: 1.8, stepHeight: 0.4 }); } if (nav.nearest(p.x, p.y, p.z, 1.2) < 0 && p.y < nav.y[i] + 0.6 && world.moveBody(p, V(0, -1, 0), 1 / 60).onGround && p.y < 0.2) { escaped++; if (escaped < 6) console.log('  caiu em', px(p.x), pz(p.z), p.y.toFixed(2)); } if (p.x < box.minX || p.x > box.maxX || p.z < box.minZ || p.z > box.maxZ) escaped++; }
check('ninguém atravessa parede nem cai fora', !escaped, escaped);
console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK'); process.exit(fails ? 1 : 0);
