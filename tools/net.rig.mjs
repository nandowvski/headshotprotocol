// Peças dos testes de rede: mundo plano e jogadores de mentira que andam, olham em volta e atiram como gente.
import * as THREE from 'three';
import { F, packUp } from '../src/net/wire.js';
export function flatWorld() {
  const row = (z, yaw) => [0, 1, 2, 3, 4].map((i) => ({ x: (i - 2) * 1.5, y: 0, z, yaw })), up = new THREE.Vector3(0, 1, 0);
  return {
    info: { spawns: { tr: row(20, 0), ct: row(-20, Math.PI) }, sites: { A: { x: 14, y: 0, z: 0 }, B: { x: -14, y: 0, z: 0 } } },
    siteAt: (x, z) => (Math.abs(z) > 5 ? null : x > 10 && x < 18 ? 'A' : x < -10 && x > -18 ? 'B' : null),
    raycast(o, d, max, out) { if (d.y > -1e-9) return false; const t = -o.y / d.y; if (t < 0 || t > max) return false; out.distance = t; out.normal.copy(up); out.point.copy(o).addScaledVector(d, t); return true; },
  };
}
/** Um jogador: a cada passo devolve a posição para mandar, ou null se ainda não é hora ou se está parado sem novidade. */
export function fakePlayer(i, rate) {
  let t = i * 0.37, wait = 0, still = 0, quiet = 0;
  return (dt, round, moving = true) => {
    t += dt; quiet += dt; if ((wait -= dt) > 0) return null; wait += 1 / rate;
    if (!moving) { if (++still > 2 && quiet < 1) return null; } else still = 0;
    quiet = 0;
    const x = Math.sin(t * 0.7 + i) * 6 + i, z = Math.cos(t * 0.5) * 8, shoot = moving && Math.sin(t * 0.9) > 0.4; // uns 35% do tempo atirando
    return packUp(round & 255, { time: Math.round(t * 1000) & 0xffff, x, y: 0, z, yaw: t, pitch: 0.1, flags: F.ground | F.alive, gun: 'ak47', acts: shoot ? Array.from({ length: Math.max(1, Math.round(10 / rate * Math.random() * 2)) }, () => ({ kind: 1, gun: 'ak47', x: 1, y: 1, z: 1 })).filter(() => Math.random() < Math.min(1, 10 / rate) || rate < 10) : null });
  };
}
