// Mundo mínimo para testar personagens sem depender de world.js: chão plano, paredes AABB e uma rampa opcional.
import * as THREE from 'three';
export function stubWorld(bots, { walls = [], slope = 0 } = {}) {
  const h = (x) => slope * Math.max(0, x);
  const res = { onGround: true, surface: 'concrete', hitWall: false, groundNormal: new THREE.Vector3(0, 1, 0) };
  return {
    bots: bots.map((b) => ({ yaw: 0, ...b, position: new THREE.Vector3(...b.position) })), colliders: [],
    canStand: () => true,
    moveBody(p, v, dt, o) {
      p.x += v.x * dt; p.z += v.z * dt; p.y += v.y * dt; res.hitWall = false;
      for (const [x0, z0, x1, z1] of walls) {
        const cx = Math.min(Math.max(p.x, x0), x1), cz = Math.min(Math.max(p.z, z0), z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d < o.radius && d > 1e-6) { p.x = cx + dx / d * o.radius; p.z = cz + dz / d * o.radius; res.hitWall = true; const n = (v.x * dx + v.z * dz) / d; if (n < 0) { v.x -= dx / d * n; v.z -= dz / d * n; } }
      }
      const g = h(p.x);
      res.onGround = p.y <= g + (o.wasOnGround && v.y <= 0 ? 0.3 : 0);
      if (res.onGround) { p.y = g; if (v.y < 0) v.y = 0; }
      return res;
    },
    raycast(o, d, max, out) {
      let t = Infinity, nx = 0, ny = 1, nz = 0;
      if (d.y < -1e-6) { const g = h(o.x); t = (o.y - g) / -d.y; const l = Math.hypot(slope, 1); if (slope && o.x > 0) { nx = -slope / l; ny = 1 / l; } }
      for (const [x0, z0, x1, z1] of walls) {
        const ax = (x0 - o.x) / d.x, bx = (x1 - o.x) / d.x, az = (z0 - o.z) / d.z, bz = (z1 - o.z) / d.z;
        const a = Math.max(Math.min(ax, bx), Math.min(az, bz)), b = Math.min(Math.max(ax, bx), Math.max(az, bz));
        if (a <= b && a >= 0 && a < t) t = a;
      }
      if (t > max || t < 0) return false;
      out.distance = t; out.point.copy(d).multiplyScalar(t).add(o); out.normal.set(nx, ny, nz); out.surface = 'concrete'; return true;
    },
  };
}
