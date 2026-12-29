// Peças comuns aos mapas: caixas, prismas, rampas, peças giradas e arredondadas, pintura. Tudo em metros.
import { PALETTE as C } from '../look.js';
import { KIND } from '../map.js';

export const BODY = { draw: false, ray: false };

export function createParts() {
  const solids = [], decals = [], meshes = [], obstacles = [];
  const area = (p) => p.reduce((s, [x, z], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * z; }, 0);
  const turn = (p) => (area(p) > 0 ? [...p].reverse() : p); // ordem em que a normal de cada face aponta para fora

  function box(x0, x1, z0, z1, y0, y1, o = {}) {
    const s = { x0, x1, y0, y1, z0, z1, axis: null, h0: y1, h1: y1, surface: 'concrete', color: C.concrete, top: null, bands: null, kind: KIND.concrete, move: true, ray: true, draw: true, cap: false, ...o };
    solids.push(s);
    return s;
  }
  const ramp = (x0, x1, z0, z1, axis, h0, h1, o) => box(x0, x1, z0, z1, 0, Math.max(h0, h1), { axis, h0, h1, ...o });
  function prism(poly, y0, y1, o = {}) {
    const p = turn(poly), xs = p.map((v) => v[0]), zs = p.map((v) => v[1]);
    return box(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), y0, y1, { poly: p, ...o });
  }

  /** Peças em volta de um ponto (metros), giradas `deg` graus: part(x0, x1, z0, z1, y0, y1, opções). */
  function at(x, z, deg = 0, y = 0) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), to = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const part = (x0, x1, z0, z1, y0, y1, o = {}) => {
      const q = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]].map(([u, v]) => to(u, v));
      if (deg % 90 === 0) { const r = (v) => Math.round(v * 1e6) / 1e6; return box(r(Math.min(q[0][0], q[2][0])), r(Math.max(q[0][0], q[2][0])), r(Math.min(q[0][1], q[2][1])), r(Math.max(q[0][1], q[2][1])), y + y0, y + y1, o); }
      return prism(q, y + y0, y + y1, o);
    };
    part.to = to; part.deg = deg; part.y = y;
    part.plan = (x0, x1, z0, z1) => obstacles.push([[x0, z1], [x1, z1], [x1, z0], [x0, z0]].map(([u, v]) => to(u, v)));
    part.drum = (u, v, r, y0, y1, o = {}, n = 12) => prism(Array.from({ length: n }, (_, i) => to(u + Math.cos(i / n * 6.28319) * r, v + Math.sin(i / n * 6.28319) * r)), y + y0, y + y1, { smooth: true, ...o });
    part.dot = (u, v, h, rx, ry, rz, color, o) => { const [wx, wz] = to(u, v); ball(wx, y + h, wz, rx, ry, rz, a, color, o); };
    part.wheel = (u, v, r, w, color) => { const [wx, wz] = to(u, v); wheel(wx, y + r, wz, r, w, a, color); };
    return part;
  }
  // ---------- Peças arredondadas, só visual ----------
  function ball(x, y, z, rx, ry, rz, a, color, { nu = 7, nv = 5, kind = KIND.paint, pitch = 0 } = {}) {
    const pos = [], nor = [], c = Math.cos(a), s = Math.sin(a), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const spin = (u, v, w) => { const v2 = v * cp - u * sp, u2 = u * cp + v * sp; return [u2 * c + w * s, v2, -u2 * s + w * c]; };
    const V = (i, j) => { const t = i / nu * 6.28319, f = (j / nv - 0.5) * Math.PI, u = Math.cos(f) * Math.cos(t), v = Math.sin(f), w = -Math.cos(f) * Math.sin(t); const n = spin(u / rx, v / ry, w / rz), l = Math.hypot(...n), p = spin(u * rx, v * ry, w * rz); return [[x + p[0], y + p[1], z + p[2]], n.map((q) => q / l)]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const q = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)];
      for (const t of [j > 0 && [0, 1, 2], j < nv - 1 && [0, 2, 3]]) if (t) for (const e of t) { pos.push(...q[e][0]); nor.push(...q[e][1]); }
    }
    meshes.push({ pos, nor, color, kind });
  }
  function wheel(x, y, z, r, w, a, color) { // eixo ao longo de z local
    const pos = [], nor = [], c = Math.cos(a), s = Math.sin(a), N = 12, W = (u, v, q) => [x + u * c + q * s, y + v, z - u * s + q * c], D = (u, v, q) => [u * c + q * s, v, -u * s + q * c];
    for (let i = 0; i < N; i++) {
      const t0 = i / N * 6.28319, t1 = (i + 1) / N * 6.28319, A = [Math.cos(t0), Math.sin(t0)], B = [Math.cos(t1), Math.sin(t1)], h = w / 2;
      const quad = [[A, -h], [A, h], [B, h], [B, -h]].map(([d, q]) => [W(d[0] * r, d[1] * r, q), D(d[0], d[1], 0)]);
      for (const e of [0, 2, 1, 0, 3, 2]) { pos.push(...quad[e][0]); nor.push(...quad[e][1]); }
      for (const side of [1, -1]) for (const q of side > 0 ? [[0, 0], A, B] : [[0, 0], B, A]) { pos.push(...W(q[0] * r, q[1] * r, side * h)); nor.push(...D(0, 0, side)); }
    }
    meshes.push({ pos, nor, color, kind: KIND.paint });
  }

  const decal = (pos, n, color, polys, o = {}) => decals.push({ at: pos, n, color, polys, scale: 1, rot: 0, lift: 0.012, ...o });
  const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  return { solids, decals, meshes, obstacles, turn, box, ramp, prism, at, ball, wheel, decal, rect };
}
