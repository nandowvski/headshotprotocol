// Caminho curto até um amigo caído: busca numa grade em volta dos dois, sentindo piso, degraus, portas e paredes. Só roda quando alguém cai.
import * as THREE from 'three';

const CELL = 0.5, DOWN = new THREE.Vector3(0, -1, 0), MAX = 5200; // m por casa da grade; casas olhadas no máximo
const SIDES = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export function createPathfinder(world) {
  const p = new THREE.Vector3(), ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  /** De `a` até perto de `b` (posições no chão). Devolve [{ x, y, z }] ou null se não achou. */
  return function find(a, b) {
    const ox = a.x, oz = a.z, gx = (b.x - ox) / CELL, gz = (b.z - oz) / CELL, seen = new Map(), heap = [];
    const guess = (x, z) => Math.hypot(x - gx, z - gz), push = (n) => { let i = heap.push(n) - 1; while (i) { const u = (i - 1) >> 1; if (heap[u].f <= n.f) break; heap[i] = heap[u]; i = u; } heap[i] = n; };
    const pop = () => { const top = heap[0], n = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
    const key = (x, z, y) => ((x + 512) * 1024 + z + 512) * 64 + ((Math.round(y / 1.4) % 64 + 64) % 64); // o andar entra na chave: escada passa por cima do térreo
    const first = { x: 0, z: 0, y: a.y, g: 0, f: guess(0, 0), from: null }; push(first); seen.set(key(0, 0, a.y), 0);
    for (let looks = 0; heap.length && looks < MAX; looks++) {
      const n = pop(); if (n.done) continue; n.done = true;
      if (guess(n.x, n.z) * CELL < 1.1 && Math.abs(n.y - b.y) < 1.1) { const out = []; for (let q = n; q.from; q = q.from) out.push({ x: ox + q.x * CELL, y: q.y, z: oz + q.z * CELL }); return out.reverse(); }
      for (const [dx, dz, cost] of SIDES) {
        const x = n.x + dx, z = n.z + dz; if (Math.abs(x) > 500 || Math.abs(z) > 500) continue; p.set(ox + x * CELL, n.y + 1.1, oz + z * CELL);
        if (!world.raycast(p, DOWN, 4.2, ray)) continue; const y = ray.point.y, up = y - n.y; if (up > 0.55 || ray.normal.y < 0.6) continue;
        const g = n.g + cost + (up > 0.35 || up < -0.8 ? 1.5 : 0), k = key(x, z, y), old = seen.get(k); if (old !== undefined && old <= g + 1e-6) continue;
        p.y = y + 0.05; if (!world.canStand(p, 0.34, 1.7)) continue;
        seen.set(k, g); push({ x, z, y, g, f: g + guess(x, z) * 1.15, from: n });
      }
    }
    return null;
  };
}
