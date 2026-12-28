// Mundo mínimo de caixas para testar o jogador sem src/world.js.
import * as THREE from 'three';
export const box = (x0, y0, z0, x1, y1, z1) => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, surface: 'wood' });
export function stubWorld(boxes = [], floor = 0) {
  const E = 1e-6;
  const hits = (p, r, h, b, up = 0) => p.x + r > b.min.x + E && p.x - r < b.max.x - E && p.z + r > b.min.z + E && p.z - r < b.max.z - E && p.y + up < b.max.y - E && p.y + h > b.min.y + E;
  const any = (p, r, h) => boxes.find((b) => hits(p, r, h, b));
  const out = { onGround: false, surface: 'concrete', hitWall: false, groundNormal: new THREE.Vector3(0, 1, 0) };
  return {
    boxes, spawn: { position: new THREE.Vector3(0, 0, 0), yaw: 0 },
    canStand: (p, r, h) => !any(p, r, h),
    moveBody(p, v, dt, o) {
      out.onGround = false; out.hitWall = false; out.surface = 'concrete';
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt / 0.05)), h = dt / n;
      for (let i = 0; i < n; i++) {
        for (const a of ['x', 'z']) {
          const was = p[a]; p[a] += v[a] * h;
          const b = any(p, o.radius, o.height);
          if (!b) continue;
          const rise = b.max.y - p.y, y = p.y;
          if (rise <= o.stepHeight) { p.y = b.max.y; if (!any(p, o.radius, o.height)) continue; p.y = y; }
          p[a] = was; v[a] = 0; out.hitWall = true;
        }
        p.y += v.y * h;
        const b = any(p, o.radius, o.height);
        if (b) { if (v.y <= 0) { p.y = b.max.y; out.onGround = true; out.surface = b.surface; } else p.y = b.min.y - o.height; v.y = 0; }
        if (p.y <= floor) { p.y = floor; if (v.y <= 0) { out.onGround = true; v.y = 0; } }
      }
      return out;
    },
  };
}
export function stubInput(scale = 0.0022) {
  const down = new Set(), edge = new Set(), look = { x: 0, y: 0 }, l = { x: 0, y: 0 };
  return {
    get move() { const x = down.has('right') - down.has('left'), y = down.has('forward') - down.has('back'), k = x && y ? Math.SQRT1_2 : 1; return { x: x * k, y: y * k }; },
    isDown: (a) => down.has(a), pressed: (a) => edge.has(a), endFrame() { edge.clear(); },
    simulate(a, d) { if (d) { if (!down.has(a)) edge.add(a); down.add(a); } else down.delete(a); },
    simulateLook(x, y) { l.x += x * scale; l.y += y * scale; },
    consumeLook() { look.x = l.x; look.y = l.y; l.x = l.y = 0; return look; },
  };
}
