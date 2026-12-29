// Ninguém fica embaixo da ilha: node tools/limbo.test.mjs. Solta corpos por todo lado, correndo, pulando e caindo de alto, e confere que nenhum entra no chão fora das salas subterrâneas.
import * as THREE from 'three';
import { createWorld } from '../src/world.js'; import { createBus } from '../src/bus.js'; import { CONFIG } from '../src/config.js'; import { PACE, LEAP } from '../src/br/regras.js';
const world = createWorld({ scene: new THREE.Scene(), renderer: null, bus: createBus() }), P = CONFIG.player, V = (x, y, z) => new THREE.Vector3(x, y, z); world.load('ilha');
const I = world.info, DT = 1 / 60, body = { radius: P.radius, height: P.standHeight, stepHeight: P.stepHeight, wasOnGround: true }, v = V(0, 0, 0);
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, bad = [];
const under = (p) => I.pits.some((q) => p.x > q.x - 8.8 && p.x < q.x + 12.3 && p.z > q.z - 2.4 && p.z < q.z + 6.4), N = +(process.env.N ?? 2600), t0 = performance.now();
const spots = [...I.regions, ...I.loot, ...I.posts, ...I.pits], farol = I.regions.find((r) => r.id === 'farol');
for (let i = 0; i < N; i++) {
  const s = i % 4 ? spots[Math.floor(rnd() * spots.length)] : farol, r = i % 4 ? 16 : 45, x = s.x + (rnd() - 0.5) * 2 * r, z = s.z + (rnd() - 0.5) * 2 * r, g = world.groundAt(x, z), p = V(x, g + (i % 3 ? 0.05 : 18 + rnd() * 25), z);
  if (!world.canStand(p)) continue; const from = p.clone(); let on = i % 3 > 0, vy = on ? 0 : -25 * (i % 2), a = rnd() * 6.283, sp = 5.4 * PACE * (0.6 + rnd() * 0.6);
  for (let t = 0; t < 900; t++) {
    if (t % 50 === 0) a += (rnd() - 0.5) * 2.4; const step = i % 5 ? DT : 1 / 20; if (on && rnd() < 0.03) { vy = P.jumpSpeed * (1 + (LEAP || 0) * 0.1); on = false; }
    body.stepHeight = on ? P.stepHeight : 0.12; body.wasOnGround = on; v.set(Math.cos(a) * sp, on ? -0.5 : vy - P.gravity * step / 2, Math.sin(a) * sp); const o = p.clone(), q = world.moveBody(p, v, step, body);
    if (q.onGround && (on || vy <= 0)) { on = true; vy = 0; } else { on = false; vy = q.hitCeiling ? 0 : vy - P.gravity * step; }
    const h = world.groundAt(p.x, p.z); if (h - p.y > 0.8 && !under(p)) { bad.push(`de (${o.x.toFixed(1)}, ${o.y.toFixed(1)}, ${o.z.toFixed(1)}) para (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), chão ${h.toFixed(1)}`); break; }
    if (!Number.isFinite(p.y) || p.y < -1) { bad.push(`some em (${o.x.toFixed(1)}, ${o.y.toFixed(1)}, ${o.z.toFixed(1)})`); break; }
  }
}
console.log(bad.length ? `FALHA ${bad.length} de ${N} corpos foram parar embaixo do chão:\n${bad.slice(0, 25).join('\n')}` : `TUDO OK: ${N} corpos, nenhum embaixo do chão`, `${((performance.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad.length ? 1 : 0);
