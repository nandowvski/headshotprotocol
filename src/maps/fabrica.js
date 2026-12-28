// A Fábrica (modo Destruição): dados do mapa, desenhado sobre a planta do Nando. Medidas da planta em pixels da
// imagem (P) e das peças em metros. Paredes são linhas da planta com espessura; os vazios entre elas são prédios com telhado.
import { ShapeUtils, Vector2 } from 'three';
import { PALETTE as C } from '../look.js';
import { KIND } from '../map.js';

const K = 0.086, X = (px) => (px - 638) * K, Z = (py) => (py - 371) * K;
const P = ([px, py]) => [X(px), Z(py)];
const H = 5.2, TALL = 7.4, BASE = 1.3, HALF_T = 0.25; // altura das paredes, das do Céu, da faixa de concreto e meia espessura
const DOCK = 0.8, SKY_FLOOR = 3;                      // piso dos depósitos e do Céu

const COL = {
  base: 0x8f918e, wallIn: 0xb9bcb8, sidingA: 0x8fa3a6, sidingB: 0xb3a98f, sidingC: 0x7f938c, cream: 0xc9c2ad, roof: 0x6b7276, frame: 0x4b5257,
  yellow: 0xd9a227, orange: 0xd17a2c, crate: 0xa9835a, crateB: 0x8f6c48, card: 0xb58f62, cardB: 0xa57f55, pallet: 0x9b7b55,
  blue: 0x3f6b8c, green: 0x4f7a5c, rust: 0x8a5a3c, grey: 0x7d868b, steel: 0x9aa3a8, dark: 0x33383c, duct: 0xa7b0b5, tyre: 0x26282a, bar: 0x6d6a62,
  hen: 0xe9e2d2, henB: 0xb07a45, henC: 0x5a4334, comb: 0xb8412f, beak: 0xe0a030, straw: 0xc9aa5c, lamp: 0xfff4d6, glass: 0x55707c,
};

export function buildFabrica() {
  const solids = [], decals = [], meshes = [], obstacles = [], walls = [], faces = []; // faces: linha de cada parede, para pendurar janelas e placas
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
  const NOMOVE = { move: false }, BODY = { draw: false, ray: false };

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
  const put = (px, py, deg, y) => at(X(px), Z(py), deg, y);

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

  // ---------- Paredes ----------
  // Vãos: ponto da planta, largura e altura em metros (h0 = começo do vão). Cada parede que passa ali é cortada.
  const DOORS = [
    [312, 392, 2.2, 2.6], [212, 392, 4.4, 3.4], [279, 340, 2.6, 2.7], [357.5, 363.5, 2.7, 2.8],   // Squeaky e Checkers
    [970, 322, 2.6, 3.4], [1030, 255, 4.2, 3.6],                                                   // segundo depósito (Quad)
    [708, 285, 2.8, 2.8], [708, 350, 3.4, 3.2], [800, 387, 2.8, 2.9], [882, 340, 3.6, 3.4],        // Garagem
    [740, 190, 1.3, 1.42], [800, 255, 1.3, 1.42],                                                  // Duto
  ].map(([px, py, w, top]) => ({ x: X(px), z: Z(py), w, top }));
  let wallN = 0;
  function wall(points, { ends = [0.9, 0.9], stripe = COL.yellow, closed = false, h = H, upper = COL.sidingA, lower = COL.base, kind = KIND.siding, plan = true } = {}) {
    const p = points.map(P), n = p.length, m = closed ? n : n - 1;
    const dir = (i) => { const a = p[(i + n) % n], b = p[(i + 1 + n) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };
    // ends: quanto cada ponta avança (ou recua) no encontro com outra parede, em meias espessuras
    // canto em meia-esquadria: deslocamento para o lado (nz, -nx) da linha
    const corner = (i, end) => {
      if (!closed && (i === 0 || i === n - 1)) { const d = dir(i === 0 ? 0 : n - 2), e = (end ? ends[1] : -ends[0]) * HALF_T; return [-d[1] * HALF_T, d[0] * HALF_T, d[0] * e, d[1] * e]; }
      const a = dir(i - 1), b = dir(i), k = HALF_T / (1 + a[0] * b[0] + a[1] * b[1]);
      return [(-a[1] - b[1]) * k, (a[0] + b[0]) * k, 0, 0];
    };
    for (let i = 0; i < m; i++) {
      const A = p[i], B = p[(i + 1) % n], d = dir(i), top = (typeof h === 'function' ? h(points[i], points[(i + 1) % n]) : h) + (wallN++ % 9) * 0.002;
      const ca = corner(i, false), cb = corner((i + 1) % n, true), N = [-d[1] * HALF_T, d[0] * HALF_T];
      const cuts = [];
      for (const q of DOORS) { const u = (q.x - A[0]) * d[0] + (q.z - A[1]) * d[1], off = Math.abs((q.x - A[0]) * -d[1] + (q.z - A[1]) * d[0]); if (off < 0.2 && u > 0 && u < d[2]) cuts.push({ u0: u - q.w / 2, u1: u + q.w / 2, top: q.top }); }
      cuts.sort((a, b) => a.u0 - b.u0);
      faces.push({ A, d, len: d[2], top, cuts });
      const side = (u, s) => [A[0] + d[0] * u + N[0] * s, A[1] + d[1] * u + N[1] * s];
      const start = [[A[0] + ca[0] + ca[2], A[1] + ca[1] + ca[3]], [A[0] - ca[0] + ca[2], A[1] - ca[1] + ca[3]]], stop = [[B[0] + cb[0] + cb[2], B[1] + cb[1] + cb[3]], [B[0] - cb[0] + cb[2], B[1] - cb[1] + cb[3]]];
      let from = start;
      const piece = (a, b) => {
        const q = [a[0], b[0], b[1], a[1]];
        prism(q, 0, BASE, { cap: true, seam: true, kind: KIND.wall, color: lower, bands: [[0.16, 0x5d605e], [BASE - 0.14, lower], [BASE, stripe]], skip: 'y' });
        prism(q, BASE, top, { move: false, seam: true, kind, color: upper, top: 0x80878a, surface: kind === KIND.siding ? 'metal' : 'concrete', skip: 'Y' });
        if (plan) walls.push(q);
      };
      for (const c of cuts) {
        const a = [side(c.u0, 1), side(c.u0, -1)], b = [side(c.u1, 1), side(c.u1, -1)];
        piece(from, a); from = b;
        prism([a[0], b[0], b[1], a[1]], c.top, top, { cap: true, seam: true, kind, color: upper, top: 0x80878a, surface: kind === KIND.siding ? 'metal' : 'concrete' });
        frame(A, d, c);
      }
      piece(from, stop);
    }
  }
  /** Batente de aço em volta do vão. */
  function frame(A, d, { u0, u1, top }) {
    const w = 0.09, t = HALF_T + 0.035, q = (a, b) => [[a, 1], [b, 1], [b, -1], [a, -1]].map(([u, s]) => [A[0] + d[0] * u - d[1] * t * s, A[1] + d[1] * u + d[0] * t * s]);
    const o = { move: false, kind: KIND.metal, surface: 'metal', color: top < 2 ? COL.duct : COL.yellow };
    prism(q(u0 - 0.07, u0 + 0.02), 0, top + w, o); prism(q(u1 - 0.02, u1 + 0.07), 0, top + w, o); prism(q(u0 + 0.02, u1 - 0.02), top - 0.02, top + w - 0.004, o);
  }
  const sky = (a, b) => (Math.max(a[0], b[0]) <= 226 && Math.max(a[1], b[1]) <= 251 ? TALL : H);
  wall([[500, 122], [500, 38], [815, 38], [815, 143], [935, 143], [980, 85], [1093, 85], [1227, 157], [1227, 325], [1155, 325], [1107, 525], [1045, 607], [1000, 603], [850, 667], [823, 667], [823, 703], [487, 703], [487, 668], [443, 668], [343, 578], [343, 508], [168, 508], [168, 418], [47, 418], [47, 290], [72, 250], [72, 180], [108, 150], [225, 150], [225, 212], [295, 212], [295, 285], [305, 292], [372, 335], [377, 225]],
    { closed: true, h: sky, upper: COL.cream, kind: KIND.wall, plan: false });
  wall([[343, 508], [343, 392], [168, 392], [168, 418]], { ends: [-1, -1], upper: COL.sidingC });
  wall([[302, 290], [255, 392]], { ends: [0.9, 0.3], upper: COL.sidingC });
  wall([[372, 335], [343, 392]], { ends: [0.3, 0.3], upper: COL.sidingC });
  const NORTH_W = [[425, 437], [425, 400], [430, 262], [510, 190], [612, 190], [612, 262], [543, 262], [543, 352], [612, 352], [612, 437]];
  const SOUTH_W = [[425, 483], [612, 483], [612, 550], [505, 550], [505, 597], [487, 597], [425, 550]];
  const SOUTH_E = [[708, 492], [835, 492], [835, 387], [1059, 387], [1030, 475], [995, 487], [955, 545], [823, 597], [708, 597]];
  wall(NORTH_W, { closed: true, upper: COL.sidingA, plan: false }); wall(SOUTH_W, { closed: true, upper: COL.sidingB, plan: false }); wall(SOUTH_E, { closed: true, upper: COL.sidingC, plan: false });
  wall([[835, 387], [708, 387], [708, 190], [935, 190], [970, 225], [970, 255]], { ends: [-1, -1], upper: COL.sidingB });
  wall([[708, 255], [970, 255]], { ends: [0.9, -1], upper: COL.sidingB });
  wall([[970, 387], [970, 255], [1075, 255], [1080, 322], [1059, 387]], { ends: [0.9, -0.73], upper: COL.sidingA });
  wall([[882, 255], [882, 387]], { upper: COL.sidingB });

  // ---------- Telhado dos prédios entre os caminhos ----------
  function roof(points, h, color = COL.roof) {
    const p = points.map(P);
    for (const f of ShapeUtils.triangulateShape(p.map(([x, z]) => new Vector2(x, z)), [])) prism(f.map((i) => p[i]), 0, h, { move: false, kind: KIND.siding, surface: 'metal', color, seam: true, skip: '012' });
  }
  roof(NORTH_W, H - 0.5); roof(SOUTH_W, H - 0.6); roof(SOUTH_E, H - 0.5);
  roof([[808, 190], [935, 190], [970, 225], [970, 255], [808, 255]], H - 0.4);

  // ---------- Duto: Base CT -> Garagem, agachado ----------
  {
    const o = { kind: KIND.metal, surface: 'metal', color: COL.duct }, b = (a, c, e, f, y0, y1) => box(X(a), X(c), Z(e), Z(f), y0, y1, { ...o, cap: true });
    b(708, 732, 190, 255, 0, H - 0.4); b(808, 830, 190, 255, 0, H - 0.44); b(732, 792, 230, 255, 0, H - 0.42); b(748, 808, 190, 214, 0, H - 0.43);
    const rim = (x0, x1, z0, z1) => { const q = { move: false, kind: KIND.metal, surface: 'metal', color: COL.steel, ray: false }; box(x0, x1, z0, z1, 1.38, 1.4195, q); if (x1 - x0 > z1 - z0) for (const x of [x0, x1 - 0.03]) box(x, x + 0.03, z0, z1, 0, 1.38, { ...q, skip: 'y' }); else for (const z of [z0, z1 - 0.03]) box(x0, x1, z, z + 0.03, 0, 1.38, { ...q, skip: 'y' }); };
    for (const y of [198, 208]) rim(X(732), X(748), Z(y), Z(y) + 0.08); for (const x of [756, 770, 784]) rim(X(x), X(x) + 0.08, Z(214), Z(230)); for (const y of [238, 247]) rim(X(792), X(808), Z(y), Z(y) + 0.08);
    b(732, 748, 190, 230, 1.42, H - 0.46); b(748, 792, 214, 230, 1.42, H - 0.46); b(792, 808, 214, 255, 1.42, H - 0.46);
  }

  // ---------- Pisos elevados ----------
  const slab = { kind: KIND.concrete, color: 0xa5a29a, top: 0xb0ada4 };
  {
    const y = DOCK, xa = X(906); // Depósito e Quad ficam na altura da doca de carga
    ramp(X(882) + 0.25, xa, Z(340) - 1.8, Z(340) + 1.8, 'x', 0, y, slab);
    box(X(882) + 0.25, xa, Z(255) + 0.25, Z(340) - 1.8, 0, y, slab); box(X(882) + 0.25, xa, Z(340) + 1.8, Z(387) - 0.25, 0, y, slab);
    box(xa, X(970) + 0.3, Z(255) + 0.25, Z(387) - 0.25, 0, y, slab);
    prism([[X(970) + 0.3, Z(255) - 0.246], [X(1075) - 0.2, Z(255) - 0.246], [X(1080) - 0.2, Z(322)], [X(1059) - 0.2, Z(387) - 0.2], [X(970) + 0.3, Z(387) - 0.2]], 0, y, slab);
    const x0 = X(1030) - 2.1, x1 = X(1030) + 2.1, z1 = Z(255) - 0.246; // descida para o Bomb A
    ramp(x0, x1, z1 - 2.2, z1, 'z', 0, y, slab);
  }
  // Céu
  {
    const y = SKY_FLOOR, o = { kind: KIND.siding, surface: 'metal', color: COL.sidingA, top: 0x8d9498 };
    prism([[72, 180], [108, 150], [225, 150], [225, 205], [72, 205]].map(P), 0, y, o);
    box(X(108), X(225), Z(205), Z(236), 0, y, o);
    const x0 = X(72), x1 = X(108), z0 = Z(205), z1 = Z(263), n = 14;
    for (let i = 0; i < n; i++) box(x0, x1 - 0.02, z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n, 0, y - (i + 1) * y / (n + 1), { move: false, kind: KIND.concrete, color: 0xa09e96, top: 0xb4b1a7 });
    ramp(x0, x1, z0, z1, 'z', y, 0, BODY);
  }

  // ---------- Obstáculos ----------
  const TONES = [COL.crate, 0xb08d60, COL.crateB, 0x9c7850];
  let crateN = 0;
  const M = { surface: 'metal', move: false, kind: KIND.metal };
  const crate = (l, u, v, s, h, y = 0, o = {}) => { l(u - s / 2, u + s / 2, v - s / 2, v + s / 2, y, y + h, { surface: 'wood', kind: KIND.crate, color: TONES[crateN++ % 4], ...o }); if (y === 0 && h > 0.6) l.plan(u - s / 2, u + s / 2, v - s / 2, v + s / 2); };
  /** Caixas de carga em volta de um ponto da planta: [u, v, lado, altura, base]. */
  const pile = (px, py, deg, list, y = 0) => { const l = put(px, py, deg, y); for (const c of list) crate(l, ...c); return l; };
  function container(px, py, deg, color, y = 0, len = 6) {
    const l = put(px, py, deg, y), a = len / 2, b = 1.2, h = 2.6, i = 0.05, w = 0.16, f = { ...M, color: COL.dark };
    l(-a, a, -b, b, 0, h, { ...BODY, surface: 'metal' }); l.plan(-a, a, -b, b);
    l(-a + i, a - i, -b + i, b - i, 0.06, h - 0.04, { surface: 'metal', move: false, kind: KIND.container, color });
    for (const x of [-a, a - w]) for (const z of [-b, b - w]) l(x, x + w, z, z + w, 0, h, f);
    for (const yy of [0, h - w]) { for (const z of [-b, b - w]) l(-a + w, a - w, z, z + w, yy, yy + w, f); for (const x of [-a, a - w]) l(x, x + w, -b + w, b - w, yy, yy + w, f); }
  }
  /** Palete com encomendas: camadas de caixas de papelão num corpo só. */
  function parcels(px, py, deg, layers = 2, y = 0) {
    const l = put(px, py, deg, y), hs = [0.42, 0.5, 0.36, 0.45], pal = { surface: 'wood', kind: KIND.wood, color: COL.pallet, move: false };
    let top = 0.14;
    for (const v of [-0.5, 0, 0.5]) l(-0.6, 0.6, v - 0.05, v + 0.05, 0, 0.1, pal);
    for (let i = 0; i < 5; i++) l(-0.6 + i * 0.255, -0.6 + i * 0.255 + 0.18, -0.6, 0.6, 0.1, 0.14, pal);
    for (let k = 0; k < layers; k++) {
      const h = hs[(k + layers + Math.round(px)) % 4], e = 0.012 + 0.02 * k, o = { surface: 'wood', kind: KIND.parcel, move: false, color: k % 2 ? COL.cardB : COL.card, skip: 'Y' }, cut = k % 2 ? 0.12 : -0.14;
      if (k % 2) { l(-0.58 + e, cut - 0.006, -0.57 + e, 0.57 - e, top, top + h, o); l(cut + 0.006, 0.58 - e, -0.57 + e, 0.57 - e, top, top + h - 0.004, { ...o, color: 0xad8a5e }); }
      else { l(-0.58 + e, 0.58 - e, -0.57 + e, cut - 0.006, top, top + h, o); l(-0.58 + e, 0.58 - e, cut + 0.006, 0.57 - e, top, top + h - 0.004, { ...o, color: 0xa9845a }); }
      top += h;
    }
    l(-0.6, 0.6, -0.6, 0.6, 0, top, { ...BODY, surface: 'wood' }); if (top > 0.7) l.plan(-0.6, 0.6, -0.6, 0.6);
  }
  /** Prateleira industrial cheia de encomendas. */
  function rack(px, py, deg, len = 4, y = 0) {
    const l = put(px, py, deg, y), a = len / 2, b = 0.5, up = [0.12, 1.02, 1.92], n = Math.round(len / 2);
    l(-a, a, -b, b, 0, 2.75, { ...BODY, surface: 'metal' }); l.plan(-a, a, -b, b);
    for (let i = 0; i <= n; i++) for (const v of [-b, b - 0.08]) l(-a + (len - 0.08) * i / n, -a + (len - 0.08) * i / n + 0.08, v, v + 0.08, 0, 2.75, { ...M, color: COL.blue });
    up.forEach((h, k) => {
      for (const v of [-b + 0.01, b - 0.07]) l(-a + 0.01, a - 0.01, v, v + 0.06, h - 0.1, h - 0.002, { ...M, color: COL.orange });
      l(-a + 0.02, a - 0.02, -b + 0.075, b - 0.075, h - 0.05, h, { ...M, surface: 'wood', kind: KIND.wood, color: COL.pallet });
      let u = -a + 0.12, i = k;
      while (u < a - 0.5) {
        const w = [0.62, 0.86, 0.5, 0.74][i % 4], t = [0.6, 0.48, 0.7, 0.4][(i + k) % 4];
        if ((i * 7 + k * 3 + Math.round(px)) % 6) l(u, Math.min(u + w, a - 0.1), -0.4 + (i % 3) * 0.03, 0.42 - (i % 2) * 0.05, h, h + t, { surface: 'wood', kind: KIND.parcel, move: false, skip: 'Y', color: [COL.card, COL.cardB, 0xc4a071, 0x8f9a94][(i + k) % 4] });
        u += w + 0.06; i++;
      }
    });
  }
  function barrels(px, py, list, y = 0) {
    const l = put(px, py, 0, y);
    for (const [u, v, color] of list) {
      l.drum(u, v, 0.31, 0, 0.92, { surface: 'metal', kind: KIND.metal, color, top: color });
      for (const h of [0.28, 0.6]) l.drum(u, v, 0.325, h, h + 0.035, { ...M, color, ray: false });
      l.drum(u, v, 0.27, 0.92, 0.925, { ...M, color: COL.dark, ray: false, skip: 'Y' }, 10);
    }
    if (list.length > 2) l.plan(-0.5, 0.5, -0.5, 0.5);
  }
  /** Mureta de concreto (cobertura baixa). */
  function barrier(px, py, deg, len = 2.4, h = 1.05, y = 0) {
    const l = put(px, py, deg, y), a = len / 2;
    l(-a, a, -0.24, 0.24, 0, h, BODY); l.plan(-a, a, -0.24, 0.24);
    l(-a, a, -0.24, 0.24, 0, 0.32, { move: false, color: 0xa7a49b }); l(-a, a, -0.14, 0.14, 0.32, h, { move: false, color: 0xb4b1a7, bands: [[0.32 + (h - 0.32) * 0.62 + y, 0xb4b1a7], [h - 0.1 + y, COL.yellow], [h + y, 0xb4b1a7]], skip: 'Y' });
  }
  function forklift(px, py, deg, color = COL.yellow, load = true) { // garfos para +u
    const l = put(px, py, deg), dk = { ...M, color: COL.dark }, c = { ...M, color };
    l(-1.25, 0.95, -0.6, 0.6, 0, 1.25, { ...BODY, surface: 'metal' }); l(-0.75, 0.95, -0.55, 0.55, 1.25, 2.15, { ...BODY, surface: 'metal' }); l.plan(-1.25, 0.95, -0.6, 0.6);
    l(-1.25, 0.62, -0.56, 0.56, 0.22, 0.62, c); l(-1.25, -0.3, -0.5, 0.5, 0.62, 1.08, { ...c, skip: 'Y' }); l(-1.29, -1.0, -0.46, 0.46, 0.28, 1.0, dk); // chassi, capô e contrapeso
    l(-0.29, 0.18, -0.26, 0.26, 0.62, 0.8, { ...dk, skip: 'Y' }); l(-0.42, -0.28, -0.25, 0.25, 0.8, 1.32, dk); l(0.42, 0.52, -0.3, 0.3, 0.62, 1.12, { ...c, skip: 'Y' }); // banco e painel
    for (const v of [-0.52, 0.46]) { l(-0.72, -0.66, v, v + 0.06, 1.08, 2.1, dk); l(0.54, 0.6, v, v + 0.06, 0.62, 2.1, { ...dk, skip: 'Y' }); }
    l(-0.78, 0.66, -0.56, 0.56, 2.1, 2.16, dk);
    for (const v of [-0.36, 0.28]) l(0.72, 0.84, v, v + 0.08, 0.08, 2.3, { ...M, color: COL.steel }); // torre
    for (const h of [0.3, 1.2, 2.1]) l(0.74, 0.82, -0.28, 0.28, h, h + 0.1, { ...M, color: COL.steel });
    l(0.85, 0.91, -0.5, 0.5, 0.12, 0.62, dk);
    for (const v of [-0.34, 0.22]) l(0.91, 2.0, v, v + 0.12, 0.12, 0.165, dk);
    for (const u of [-0.8, 0.32]) for (const v of [-0.55, 0.55]) l.wheel(u, v, u > 0 ? 0.3 : 0.25, 0.18, COL.tyre);
    l(-0.7, -0.62, -0.1, 0.1, 2.16, 2.26, { ...M, kind: KIND.paint, color: COL.orange });
    if (load) {
      l(0.95, 2.0, -0.55, 0.55, 0.17, 0.27, { ...M, surface: 'wood', kind: KIND.wood, color: COL.pallet });
      l(0.98, 1.97, -0.5, 0.5, 0.27, 1.02, { surface: 'wood', move: false, kind: KIND.crate, color: COL.crate, skip: 'Y' }); l(0.95, 2.0, -0.55, 0.55, 0, 1.02, { ...BODY, surface: 'wood' });
    } else l(0.95, 2.0, -0.4, 0.4, 0, 0.17, { ...BODY, surface: 'metal' });
  }
  function conveyor(px, py, deg, len = 5) {
    const l = put(px, py, deg), a = len / 2, o = { ...M, color: COL.grey };
    l(-a, a, -0.45, 0.45, 0, 0.85, { ...BODY, surface: 'metal' }); l.plan(-a, a, -0.45, 0.45);
    for (const v of [-0.45, 0.38]) l(-a, a, v, v + 0.07, 0.62, 0.88, { ...o, color: COL.yellow });
    l(-a + 0.03, a - 0.03, -0.38, 0.38, 0.7, 0.82, { ...o, kind: KIND.concrete, color: COL.dark });
    for (let u = -a + 0.3; u < a; u += (len - 0.68) / Math.max(1, Math.round(len / 1.8))) { for (const v of [-0.42, 0.34]) l(u, u + 0.08, v, v + 0.08, 0, 0.62, o); l(u + 0.01, u + 0.07, -0.34, 0.34, 0.2, 0.26, o); }
    [[-a + 0.6, 0.5, 0.42], [-0.2, 0.7, 0.34], [a - 1.3, 0.55, 0.5]].forEach(([u, w, h], i) => l(u, u + w, -0.28, 0.24 + i * 0.03, 0.82, 0.82 + h, { surface: 'wood', kind: KIND.parcel, color: i % 2 ? COL.cardB : COL.card, skip: 'Y' }));
  }
  function machine(px, py, deg, color = COL.sidingC) { // prensa
    const l = put(px, py, deg), o = { ...M, color };
    l(-1.1, 1.1, -0.75, 0.75, 0, 2.7, { ...BODY, surface: 'metal' }); l.plan(-1.1, 1.1, -0.75, 0.75);
    l(-1.1, 1.1, -0.75, 0.75, 0, 0.85, { ...o, bands: [[0.12, COL.dark], [0.85, color]] }); l(-1.05, -0.6, -0.7, 0.7, 0.85, 2.7, { ...o, skip: 'Y' }); l(0.6, 1.05, -0.7, 0.7, 0.85, 2.7, { ...o, skip: 'Y' }); l(-0.6, 0.6, -0.65, 0.65, 1.95, 2.62, o);
    l(-0.35, 0.35, -0.35, 0.35, 1.45, 1.95, { ...o, color: COL.steel, skip: 'y' }); l(-0.55, 0.55, -0.5, 0.5, 0.85, 0.97, { ...o, color: COL.dark, skip: 'Y' }); l(0.68, 0.98, 0.7, 0.8, 1.2, 1.75, { ...o, color: COL.dark });
    l(0.74, 0.8, 0.8, 0.82, 1.55, 1.61, { ...M, kind: KIND.paint, color: COL.comb }); l(0.86, 0.92, 0.8, 0.82, 1.55, 1.61, { ...M, kind: KIND.paint, color: 0x5fae57 });
    l(-1.106, 1.106, -0.756, 0.756, 0.62, 0.72, { ...M, kind: KIND.paint, color: COL.yellow, skip: 'yY', ray: false });
  }
  function van(px, py, deg, color) { // furgão de entregas, frente para +u
    const l = put(px, py, deg), c = { ...M, color }, dk = { ...M, color: COL.dark }, gl = { ...M, kind: KIND.paint, color: 0x3c4b55 };
    l(-2.3, 2.3, -0.95, 0.95, 0, 1.15, { ...BODY, surface: 'metal' }); l(-2.3, 1.35, -0.95, 0.95, 1.15, 2.25, { ...BODY, surface: 'metal' }); l.plan(-2.3, 2.3, -0.95, 0.95);
    l(-2.3, 1.5, -0.95, 0.95, 0.35, 2.25, c); l(1.5, 2.25, -0.93, 0.93, 0.35, 1.15, { ...c, skip: 'X' });
    l(1.5, 1.56, -0.82, 0.82, 1.25, 2.05, gl); for (const v of [-0.96, 0.95]) l(0.55, 1.35, v, v + 0.01, 1.3, 1.95, gl);
    l(2.25, 2.33, -0.93, 0.93, 0.32, 0.55, dk); l(-2.36, -2.3, -0.93, 0.93, 0.32, 0.55, dk); for (const v of [-0.8, 0.5]) l(2.25, 2.27, v, v + 0.3, 0.72, 0.9, { ...M, kind: KIND.paint, color: COL.lamp });
    l(-2.32, -2.299, -0.02, 0.02, 0.6, 2.15, dk); for (const v of [-0.955, 0.95]) l(-2.0, 0.3, v, v + 0.005, 0.95, 1.12, { ...M, kind: KIND.paint, color: COL.orange, ray: false });
    for (const u of [-1.5, 1.45]) for (const v of [-0.86, 0.86]) l.wheel(u, v, 0.36, 0.24, COL.tyre);
  }

  // ---------- Galinhas ----------
  let henN = 0;
  function hen(x, y, z, a, standing = false) {
    const color = [COL.hen, COL.henB, COL.hen, COL.henC, 0xd8b98a][henN++ % 5], k = 0.94 + (henN * 0.37 % 1) * 0.16, c = Math.cos(a), s = Math.sin(a), d = standing ? 0.14 : 0, small = { nu: 5, nv: 3 };
    const b = (u, h, w, rx, ry, rz, col, o) => ball(x + (u * c + w * s) * k, y + (h + d) * k, z + (-u * s + w * c) * k, rx * k, ry * k, rz * k, a, col, o);
    b(0, 0.16, 0, 0.19, 0.14, 0.125, color, { pitch: 0.18 }); b(-0.19, 0.25, 0, 0.12, 0.065, 0.045, color, { ...small, pitch: -0.75 });
    b(0.14, 0.29, 0, 0.065, 0.13, 0.06, color, { nu: 6, nv: 4, pitch: -0.25 }); b(0.18, 0.39, 0, 0.06, 0.055, 0.05, color, { nu: 6, nv: 4 });
    b(0.18, 0.45, 0, 0.045, 0.032, 0.012, COL.comb, small); b(0.2, 0.33, 0, 0.018, 0.035, 0.014, COL.comb, small); b(0.25, 0.385, 0, 0.035, 0.014, 0.016, COL.beak, small);
    if (standing) for (const w of [-0.05, 0.05]) b(0.01, 0, w, 0.012, 0.15, 0.012, COL.beak, small);
  }
  /** Gaiolas empilhadas, grade para +v, uma galinha em cada. */
  function cages(px, py, deg, cols, rows, y = 0) {
    const l = put(px, py, deg, y), w = 0.98, h = 0.74, d = 0.42, a = cols * w / 2, wood = { surface: 'wood', kind: KIND.wood, move: false, color: 0xa58358 }, t = 0.035;
    l(-a, a, -d, d, 0, rows * h, { ...BODY, surface: 'wood' }); l.plan(-a, a, -d, d);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const u0 = -a + i * w + 0.008, u1 = u0 + w - 0.016, y0 = j * h, y1 = y0 + h - 0.012;
      l(u0, u1, -d, d, y0, y0 + 0.07, wood); l(u0, u1, -d, d, y1 - t, y1, wood);
      l(u0, u0 + t, -d, d, y0 + 0.07, y1 - t, { ...wood, skip: 'yY' }); l(u1 - t, u1, -d, d, y0 + 0.07, y1 - t, { ...wood, skip: 'yY' }); l(u0 + t, u1 - t, -d, -d + t, y0 + 0.07, y1 - t, { ...wood, color: 0x86683f, skip: 'yY' });
      l(u0 + t, u1 - t, -d + t, d - 0.05, y0 + 0.07, y0 + 0.085, { ...wood, kind: KIND.paint, color: COL.straw, ray: false, skip: 'Y' });
      for (let q = 1; q < 7; q++) l(u0 + q * (u1 - u0) / 7 - 0.011, u0 + q * (u1 - u0) / 7 + 0.011, d - 0.035, d - 0.013, y0 + 0.07, y1 - t, { ...M, color: COL.bar, skip: 'yY' });
      l(u0 + t, u1 - t, d - 0.03, d - 0.005, y0 + 0.36, y0 + 0.385, { ...M, color: COL.bar });
      if ((i + j * 2 + rows) % 5 !== 4) { const [hx, hz] = l.to(u0 + 0.49 + ((i * 3 + j) % 3 - 1) * 0.07, 0.02); hen(hx, y + y0 + 0.08, hz, (deg - 90 + ((i * 5 + j * 7) % 5 - 2) * 14) * Math.PI / 180); }
    }
  }

  // Base TR: contêiner na boca do Meio, caixas nos cantos
  container(598, 577, 0, COL.blue); pile(532, 576, 4, [[0, 0, 1.6, 1.6], [0.1, 0, 1, 0.9, 1.6], [-1.5, 0.2, 1.1, 1.1]]);
  pile(507, 684, 0, [[0, 0, 1.5, 1.5], [1.5, 0.3, 1, 1]]); pile(803, 684, 0, [[0, 0, 1.5, 1.5], [-1.6, 0.35, 1, 1], [0, -1.5, 1, 1]]); parcels(770, 612, 8, 3); parcels(750, 611, 0, 2); barrels(727, 608, [[0, 0, COL.blue], [0.68, 0.05, COL.green]]);
  // Meio: dois bloqueios desencontrados e coberturas baixas
  container(635, 308, 0, COL.green); pile(561, 285, 0, [[0, 0, 1.6, 1.6], [0, 1.65, 1.6, 1.6], [0.1, 0.7, 1.2, 1.2, 1.6]]); parcels(585, 338, 0, 3); pile(660, 336, 0, [[0, 0, 1.2, 1.2]]);
  container(700, 438, 0, COL.rust); pile(660, 463, 0, [[0, 0, 1.4, 1.4], [0, 0, 1.3, 1.1, 1.4], [-0.1, 1.4, 1.1, 1.1]]); forklift(762, 440, 90, COL.yellow, false); parcels(815, 470, 0, 3); pile(815, 440, 3, [[0, 0, 1.4, 1.4]]);
  barrier(629.5, 395, 0); barrier(686, 520, 0, 2.2); pile(693, 392, 0, [[0, 0, 1.1, 1.1]]); pile(623, 505, 0, [[0, 0, 1.3, 1.3], [0, 1.3, 1, 0.9]]); parcels(622, 212, 0, 2); parcels(697, 236, 0, 3); barrels(620, 545, [[0, 0, COL.green], [0.05, -0.7, COL.grey]]);
  // Base CT
  container(700, 156, 0, COL.blue); pile(655, 163, 0, [[0, 0, 1.6, 1.6], [0, 0, 1.2, 1.2, 1.6]]); pile(520, 97, 0, [[0, 0, 1.4, 1.4]]); pile(518, 55, 0, [[0, 0, 1.4, 1.4], [1.6, 0, 1.1, 1.1]]); pile(797, 57, 0, [[0, 0, 1.5, 1.5], [0, 1.6, 1.2, 1.2], [-1.6, 0, 1, 1]]); van(765, 125, 0, 0xc8ccc8); barrels(800, 178, [[0, 0, COL.orange], [-0.7, 0, COL.grey]]); parcels(560, 176, 0, 3); parcels(577, 176, 0, 2);
  // Ligação CT -> A e Highway
  pile(872, 154, 0, [[0, 0, 1.2, 1.2]]); parcels(900, 179.5, 0, 2);
  pile(462, 172, 41, [[0, 0, 1.4, 1.4], [0.1, 0, 1, 1, 1.4]]); parcels(418, 252, 0, 3); pile(386, 258, 0, [[0, 0, 1.1, 1.1]]); barrels(388, 316, [[0, 0, COL.blue], [0, 0.7, COL.orange]]);
  // Beco Lateral
  pile(478, 448, 0, [[0, 0, 1.2, 1.2]]); parcels(548, 472.5, 0, 3); barrels(592, 445, [[0, 0, COL.grey]]);
  // Garagem
  van(822, 285, 180, 0x5f7f92); conveyor(790, 330, 0, 5); machine(858, 375, 180); rack(745, 377, 180, 4); pile(868, 268, 0, [[0, 0, 1.2, 1.2]]); barrels(724, 268, [[0, 0, COL.orange], [0.7, 0, COL.orange], [0.35, 0.62, COL.grey]]); parcels(722, 318, 0, 2);
  // Depósito e segundo depósito (Quad), na altura da doca
  rack(925, 264.5, 0, 5, DOCK); rack(925, 377.5, 180, 5, DOCK); parcels(938, 302, 0, 3, DOCK); parcels(938, 352, 6, 2, DOCK);
  rack(985, 366, 90, 3, DOCK); pile(1060, 278, 0, [[0, 0, 1.3, 1.3], [0, 1.4, 1.2, 1.2]], DOCK); rack(1061.5, 347, 72, 3, DOCK); parcels(1023, 330, 12, 3, DOCK); parcels(1020, 375, 0, 2, DOCK); pile(985, 268, 0, [[0, 0, 1.3, 1.3]], DOCK);
  // Corredor (Base TR -> Bomb A)
  parcels(868, 610, 20, 2); pile(905, 612, 23, [[0, 0, 1.2, 1.2]]); pile(1008, 545, 12, [[0, 0, 1.6, 1.6], [1.7, 0.1, 1.4, 1.4], [0.3, -1.6, 1.3, 1.3], [0.1, 0, 1.2, 1.1, 1.6]]); forklift(1042, 580, 60, COL.orange, true);
  pile(1052, 470, -14, [[0, 0, 1.2, 1.2]]); parcels(1112, 455, -14, 3); barrels(1128, 385, [[0, 0, COL.blue], [-0.1, 0.72, COL.blue]]); pile(1082, 372, -14, [[0, 0, 1.3, 1.3], [0, 0, 1, 0.9, 1.3]]);
  // Bomb A: empilhadeira, doca alta ao norte e cobertura em volta da área de plantar
  box(X(985), X(1085), Z(85) + 0.25, Z(118), 0, 1, { ...slab, bands: [[0.85, 0xa5a29a], [1, COL.yellow]] }); obstacles.push([[X(985), Z(118)], [X(1085), Z(118)], [X(1085), Z(85)], [X(985), Z(85)]]);
  for (let i = 0; i < 4; i++) box(X(1085) + i * 0.4, X(1085) + i * 0.4 + 0.4, Z(92), Z(118), 0, 0.8 - i * 0.2, { move: false, color: 0xa09e96, top: 0xb4b1a7, skip: 'X' });
  ramp(X(1085), X(1085) + 2, Z(92), Z(118), 'x', 1, 0, BODY);
  pile(1045, 97, 0, [[0, 0, 1.3, 1.3], [1.4, 0.1, 1.1, 1.1]], 1); parcels(1000, 98, 0, 3, 1);
  forklift(1150, 232, 180); pile(1214, 312, 0, [[0, 0, 1.6, 1.6], [-1.7, 0.1, 1.4, 1.4], [0, 0, 1.2, 1.2, 1.6]]); pile(1060, 190, 0, [[0, 0, 1.5, 1.5], [1.5, 0.1, 1.2, 1.2]]); container(1186, 186, 90, COL.green); pile(1115, 160, 10, [[0, 0, 1.4, 1.4]]); parcels(1105, 268, 0, 3); parcels(1122, 270, 5, 2); barrels(948, 212, [[0, 0, COL.orange]]); parcels(962, 133, 0, 3); conveyor(1127, 116, -27, 4);
  // Galinheiro: paredes de gaiolas dos dois lados, desencontradas
  cages(352, 432, 90, 4, 3); cages(416, 445, -90, 4, 2); cages(352, 510, 90, 5, 3); cages(416, 522, -90, 4, 3); cages(385, 478, 0, 2, 2); cages(394, 584, 48, 4, 3); cages(446, 598, -139, 3, 2); cages(462, 658, 180, 3, 2); pile(382, 545, 0, [[0, 0, 1.2, 1.2]]);
  for (const [px, py, a] of [[372, 460, 0.4], [398, 500, 2.6], [380, 520, 4.2], [402, 560, 1.2], [425, 610, 3.4], [376, 415, 5.2], [296, 470, 2.2], [440, 628, 0.3], [215, 480, 4.4]]) hen(X(px), 0, Z(py), a, true);
  // Squeaky, Checkers
  pile(329, 326, 30, [[0, 0, 1.2, 1.2]]); parcels(285, 380, 0, 2); pile(262, 462, 0, [[0, 0, 1.6, 1.6], [1.6, 0.9, 1.4, 1.4], [0, 0, 1.2, 1.1, 1.6]]); cages(195, 498, 180, 4, 3); rack(328, 452, -90, 5); parcels(182, 440, 0, 3); barrels(300, 497, [[0, 0, COL.grey], [0.7, 0, COL.blue]]);
  // Bomb B
  pile(172, 338, 0, [[0, 0, 1.6, 1.6], [1.6, 0.1, 1.4, 1.4], [0.8, -1.48, 1.3, 1.3], [0.1, 0, 1.2, 1.2, 1.6]]); container(112, 398, 0, COL.rust); pile(268, 233, 0, [[0, 0, 1.5, 1.5], [0.9, 1.5, 1.3, 1.3]]); machine(262, 300, 90, 0x86949a); parcels(85, 300, 0, 3); parcels(85, 318, 0, 2); pile(228, 372, 0, [[0, 0, 1.2, 1.2]]); parcels(142, 262, 0, 3); conveyor(190, 262, 0, 4);
  // Céu
  pile(208, 166, 0, [[0, 0, 1.3, 1.3], [-1.4, 0, 1, 1]], SKY_FLOOR); parcels(152, 226, 0, 2, SKY_FLOOR); barrels(120, 164, [[0, 0, COL.grey], [0.7, 0.1, COL.orange]], SKY_FLOOR); hen(X(180), SKY_FLOOR, Z(200), 4, true);
  { // guarda-corpo, com uma abertura para descer pulando
    const y = SKY_FLOOR, rail = (x0, x1, z0, z1) => { const o = { ...M, color: COL.yellow }, alongX = x1 - x0 > z1 - z0, n = Math.max(1, Math.round((alongX ? x1 - x0 : z1 - z0) / 1.5)); box(x0, x1, z0, z1, y, y + 1.05, { ...BODY, surface: 'metal' }); for (const h of [0.5, 1]) box(x0, x1, z0, z1, y + h, y + h + 0.05, o); for (let i = 0; i <= n; i++) { const u = alongX ? x0 + (x1 - x0 - 0.05) * i / n : x0, v = alongX ? z0 : z0 + (z1 - z0 - 0.05) * i / n; box(u, u + 0.05, v, v + 0.05, y, y + 0.5, { ...o, skip: 'y' }); box(u, u + 0.05, v, v + 0.05, y + 0.55, y + 1, { ...o, skip: 'yY' }); } };
    rail(X(108), X(160), Z(236) - 0.05, Z(236)); rail(X(178), X(225), Z(236) - 0.05, Z(236)); rail(X(108), X(108) + 0.05, Z(205), Z(236) - 0.05);
  }

  // ---------- Informações para regras, bots e minimapa ----------
  const SITE = { A: [[1030, 140], [1200, 160], [1200, 285], [1030, 235]], B: [[78, 285], [245, 285], [225, 375], [78, 375]] };
  const ROOMS = [
    ['Base TR', 655, 655, [[487, 597], [823, 597], [823, 703], [487, 703]]], ['Base CT', 640, 95, [[500, 38], [815, 38], [815, 190], [510, 190], [500, 122]]],
    ['Meio', 660, 380, [[612, 190], [708, 190], [708, 387], [835, 387], [835, 492], [708, 492], [708, 597], [505, 597], [505, 550], [612, 550], [612, 352], [543, 352], [543, 262], [612, 262]]],
    ['Beco Lateral', 518, 460, [[425, 437], [612, 437], [612, 483], [425, 483]]],
    ['Galinheiro', 384, 480, [[343, 392], [372, 335], [428, 335], [425, 400], [425, 550], [487, 597], [487, 668], [443, 668], [343, 578]]],
    ['Highway', 430, 215, [[500, 122], [510, 190], [430, 262], [428, 335], [372, 335], [377, 225]]],
    ['Squeaky', 315, 345, [[302, 290], [305, 292], [372, 335], [343, 392], [255, 392]]], ['Checkers', 255, 450, [[168, 392], [343, 392], [343, 508], [168, 508]]],
    ['Bomb B', 165, 320, [[72, 250], [108, 205], [225, 205], [225, 212], [295, 212], [295, 285], [302, 290], [255, 392], [168, 392], [168, 418], [47, 418], [47, 290]]],
    ['Céu', 165, 185, [[72, 180], [108, 150], [225, 150], [225, 236], [108, 236], [72, 236]]],
    ['Duto', 770, 222, [[732, 190], [748, 190], [748, 214], [808, 214], [808, 255], [792, 255], [792, 230], [732, 230]]],
    ['Garagem', 795, 321, [[708, 255], [882, 255], [882, 387], [708, 387]]], ['Depósito', 926, 321, [[882, 255], [970, 255], [970, 387], [882, 387]]],
    ['Quad', 1020, 320, [[970, 255], [1075, 255], [1080, 322], [1059, 387], [970, 387]]],
    ['Bomb A', 1110, 195, [[935, 143], [980, 85], [1093, 85], [1227, 157], [1227, 325], [1080, 325], [1075, 255], [970, 255], [970, 225], [935, 190]]],
    ['Ligação CT', 875, 166, [[815, 143], [935, 143], [935, 190], [815, 190]]],
    ['Corredor', 1000, 545, [[1080, 322], [1155, 325], [1107, 525], [1045, 607], [1000, 603], [850, 667], [823, 667], [823, 597], [955, 545], [995, 487], [1030, 475], [1059, 387]]],
  ];
  // ---------- Pintura, janelas e placas ----------
  const inPoly = (poly, x, z) => { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) odd = !odd; } return odd; };
  const floorsM = ROOMS.map((r) => r[3].map(P)), roomAt = (x, z) => ROOMS[floorsM.findIndex((q) => inPoly(q, x, z))]?.[0];
  const decal = (pos, n, color, polys, o = {}) => decals.push({ at: pos, n, color, polys, scale: 1, rot: 0, lift: 0.012, ...o });
  const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  // Letras em traços, numa caixa de 4 x 6; as curvas viram chanfros, como em estêncil.
  const FONT = {
    A: ['0,0 0,4.6 1.4,6 2.6,6 4,4.6 4,0', '0,2.6 4,2.6'], B: ['0,0 0,6 3,6 4,5 4,4 3,3.1 0,3.1', '3,3.1 4,2.2 4,1 3,0 0,0'], C: ['4,6 1,6 0,5 0,1 1,0 4,0'], D: ['0,0 0,6 2.8,6 4,4.8 4,1.2 2.8,0 0,0'], E: ['4,6 0,6 0,0 4,0', '0,3 3.2,3'],
    F: ['4,6 0,6 0,0', '0,3 3.2,3'], G: ['4,6 1,6 0,5 0,1 1,0 4,0 4,3 2.4,3'], H: ['0,0 0,6', '4,0 4,6', '0,3 4,3'], I: ['2,0 2,6'], K: ['0,0 0,6', '4,6 0,2.6', '1.3,3.6 4,0'], L: ['0,6 0,0 4,0'], V: ['0,6 2,0 4,6'], M: ['0,0 0,6 2,3.4 4,6 4,0'], N: ['0,0 0,6 4,0 4,6'], O: ['1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0'],
    P: ['0,0 0,6 3,6 4,5 4,3.9 3,2.9 0,2.9'], Q: ['1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0', '2.6,1.6 4.2,-0.2'], R: ['0,0 0,6 3,6 4,5 4,3.9 3,2.9 0,2.9', '2,2.9 4,0'], S: ['4,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 0,0'], T: ['0,6 4,6', '2,6 2,0'], U: ['0,6 0,1 1,0 3,0 4,1 4,6'],
    X: ['0,0 4,6', '0,6 4,0'], Y: ['0,6 2,3.2 4,6', '2,3.2 2,0'], '>': ['0,3 4,3', '2.2,4.9 4.1,3 2.2,1.1'], '<': ['4,3 0,3', '1.8,4.9 -0.1,3 1.8,1.1'], "'": ['1.4,7 2.8,8'], '^': ['2,0 2,6', '0.2,4 2,6.1 3.8,4'],
  };
  function text(str, h, bold = 0.9) { // h = altura em metros; devolve polígonos centrados
    const k = h / 6, out = [], adv = (c) => (c === ' ' ? 3 : c === 'I' ? 3.4 : c === "'" ? 0 : 5.6);
    let u = -([...str].reduce((s, c) => s + adv(c), 0) - 1.6) / 2;
    for (const c of str) {
      for (const st of FONT[c] ?? []) {
        const p = st.split(' ').map((q) => q.split(',').map(Number)), t = bold / 2;
        const off = c === "'" ? u - 5.6 : c === 'I' ? u - 1.1 : u, n = p.length, ring = n > 2 && p[0][0] === p[n - 1][0] && p[0][1] === p[n - 1][1];
        const dir = (i) => { const [ax, ay] = p[i], [bx, by] = p[i + 1], l = Math.hypot(bx - ax, by - ay); return [(bx - ax) / l, (by - ay) / l]; };
        const edge = (i) => { // os dois lados do traço no ponto i, em meia-esquadria nas dobras
          const a = i > 0 ? dir(i - 1) : ring ? dir(n - 2) : null, b = i < n - 1 ? dir(i) : ring ? dir(0) : null, d = a ?? b;
          let mx = -d[1] * t, my = d[0] * t, ex = 0, ey = 0;
          if (a && b) { const k = t / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); mx = (-a[1] - b[1]) * k; my = (a[0] + b[0]) * k; } else { ex = d[0] * (a ? t : -t) * 0.9; ey = d[1] * (a ? t : -t) * 0.9; }
          return [[p[i][0] + mx + ex, p[i][1] + my + ey], [p[i][0] - mx + ex, p[i][1] - my + ey]];
        };
        for (let i = 1; i < n; i++) { const a = edge(i - 1), b = edge(i); out.push([a[1], b[1], b[0], a[0]].map(([q, w]) => [(q + off) * k, (w - 3) * k])); }
      }
      u += adv(c);
    }
    return out;
  }
  /** Placa ou pintura na parede mais próxima de um ponto da planta, do lado em que o ponto está. */
  function sign(px, py, y, str, h, color, { back = null, bold, lift = 0.012 } = {}) {
    const [x, z] = P([px, py]); let best = null;
    for (const f of faces) { const u = (x - f.A[0]) * f.d[0] + (z - f.A[1]) * f.d[1], off = (x - f.A[0]) * -f.d[1] + (z - f.A[1]) * f.d[0]; if (u > 0 && u < f.len && (!best || Math.abs(off) < Math.abs(best.off))) best = { f, u, off }; }
    const s = Math.sign(best.off), d = best.f.d, n = [-d[1] * s, 0, d[0] * s], pos = [best.f.A[0] + d[0] * best.u + n[0] * HALF_T, y, best.f.A[1] + d[1] * best.u + n[2] * HALF_T], polys = text(str, h, bold);
    if (back !== null) { const w = Math.max(...polys.flat().map((q) => q[0])) + h * 0.35; decal(pos, n, back, [rect(-w, w, -h * 0.85, h * (str.includes("'") ? 1 : 0.85))], { lift: lift + 0.01 }); lift += 0.018; }
    decal(pos, n, color, polys, { lift });
  }
  const paint = (px, py, y, color, polys, o = {}) => decal([X(px), y, Z(py)], 'up', color, polys, { lift: 0.008, ...o });
  /** Faixa pintada no piso ao longo de pontos da planta. dash = comprimento do traço (0 = contínua). */
  function stripe(points, w, color, { dash = 0, closed = false, y = 0 } = {}) {
    const p = points.map(P), polys = [];
    for (let i = 0; i < (closed ? p.length : p.length - 1); i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], step = dash ? dash * 1.7 : l;
      for (let u = 0; u < l - 0.05; u += step) { const e = Math.min(l, u + (dash || l)); polys.push([[u, 1], [e, 1], [e, -1], [u, -1]].map(([q, s]) => [a[0] + d[0] * q - d[1] * s * w / 2, -(a[1] + d[1] * q + d[0] * s * w / 2)])); }
    }
    decal([0, y, 0], 'up', color, polys, { lift: 0.007 });
  }
  // Áreas de plantar: borda, círculo e letra
  for (const id of ['A', 'B']) {
    const poly = SITE[id], cx = poly.reduce((s, v) => s + v[0], 0) / 4, cz = poly.reduce((s, v) => s + v[1], 0) / 4, spot = id === 'A' ? [1105, 212] : [128, 332];
    void cx; void cz;
    stripe(poly, 0.16, COL.yellow, { closed: true, dash: 0.9 });
    const ring = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.28319, b = (i + 1) / 28 * 6.28319; ring.push([[Math.cos(a) * 1.95, Math.sin(a) * 1.95], [Math.cos(b) * 1.95, Math.sin(b) * 1.95], [Math.cos(b) * 1.72, Math.sin(b) * 1.72], [Math.cos(a) * 1.72, Math.sin(a) * 1.72]].reverse()); }
    paint(...spot, 0, C.white, [...ring.map((q) => [...q].reverse()), ...text(id, 1.9, 1.15)]);
  }
  // Corredores: faixas de circulação
  stripe([[640, 240], [688, 262], [688, 350], [640, 420], [632, 480], [660, 560]], 0.12, COL.yellow, { dash: 1.2 });
  stripe([[845, 641], [1010, 575]], 0.12, COL.yellow, { dash: 1.2 }); stripe([[1070, 500], [1108, 350]], 0.12, COL.yellow, { dash: 1.2 }); stripe([[440, 640], [372, 565], [372, 400]], 0.12, COL.orange, { dash: 1.2 });
  stripe([[500, 158], [402, 240], [398, 340]], 0.12, COL.orange, { dash: 1.2 }); stripe([[430, 460], [606, 460]], 0.1, COL.yellow, { dash: 0.8 });
  // Placas
  const W = C.white, SA = { back: 0x2f5d7c }, SB = { back: 0xb0642a }, SN = { back: 0x3a4145 };
  sign(1160, 130, 3.1, 'A', 1.7, W, SA); sign(1222, 240, 3.3, 'BOMB A', 0.7, W, SA); sign(986, 250, 3.2, 'A', 0.9, W, SA);
  sign(52, 350, 3.1, 'B', 1.7, W, SB); sign(180, 414, 3.3, 'B', 1.0, W, SB); sign(262, 218, 3.2, 'BOMB B', 0.65, W, SB);
  sign(790, 603, 3.3, 'A >', 0.8, W, SA); sign(495, 604, 3.3, '< B', 0.8, W, SB); sign(655, 698, 3.4, 'BASE TR', 0.8, W, SN); sign(640, 44, 3.4, 'BASE CT', 0.8, W, SN);
  sign(702, 318, 3.75, 'GARAGEM', 0.42, W, SN); sign(876, 340, 4.1, "DEPO'SITO", 0.36, W, SN); sign(963, 322, 4.15, 'A >', 0.4, W, SA); sign(850, 194 - 8, 3.2, 'A >', 0.8, W, SA); sign(545, 186, 3.3, 'B >', 0.7, W, SB);
  sign(349, 470, 3.4, 'GALINHEIRO', 0.62, W, SB); sign(1093, 545, 3.3, 'CORREDOR', 0.6, W, SA); sign(520, 443, 3.3, 'BECO', 0.55, W, SN); sign(618, 405, 3.6, "A FA'BRICA", 0.6, COL.dark, { lift: 0.014 }); sign(364, 356, 3.55, 'B', 0.7, W, SB); sign(262, 398, 3.4, 'CHECKERS', 0.42, W, SN); sign(150, 156, 5.7, "CE'U", 0.8, W, SN);
  // Janelas altas e colunas de aço ao longo das paredes, só do lado de dentro do mapa
  const busy = decals.filter((d) => d.n !== 'up').map((d) => [d.at[0], d.at[2], Math.max(...d.polys.flat().map((q) => q[0]))]); // com a meia largura
  for (const f of faces) for (const s of [1, -1]) {
    const n = [-f.d[1] * s, 0, f.d[0] * s], count = Math.floor((f.len - 0.8) / 3.6); if (count < 1) continue;
    const gap = f.len / count;
    for (let i = 0; i <= count; i++) {
      const point = (u, off) => [f.A[0] + f.d[0] * u + n[0] * off, f.A[1] + f.d[1] * u + n[2] * off], free = (u, r) => f.cuts.every((c) => u + r < c.u0 - 0.1 || u - r > c.u1 + 0.1);
      const uc = i * gap; // coluna
      if (i > 0 && i < count && free(uc, 0.2)) { const [x, z] = point(uc, 0.7), room = roomAt(x, z); if (room && room !== 'Duto' && room !== 'Céu' && busy.every((b) => Math.hypot(b[0] - x, b[1] - z) > b[2] + 0.5)) { const q = [[-0.11, HALF_T - 0.02], [0.11, HALF_T - 0.02], [0.11, HALF_T + 0.09], [-0.11, HALF_T + 0.09]].map(([a, b]) => point(uc + a, b)); prism(q, 0, f.top - 0.2, { ...M, color: COL.frame, seam: false }); } }
      const um = uc + gap / 2; if (i === count || !free(um, 1)) continue;
      const [x, z] = point(um, 0.7), room = roomAt(x, z); if (!room || room === 'Duto' || busy.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2] + 1.2)) continue;
      const [px, pz] = point(um, HALF_T), y = f.top - 1.35;
      decal([px, y, pz], n, COL.frame, [rect(-1, 1, -0.5, 0.5)], { lift: 0.01 });
      decal([px, y, pz], n, COL.glass, [0, 1, 2].map((k) => rect(-0.93 + k * 0.63, -0.93 + k * 0.63 + 0.58, -0.43, 0.43)), { lift: 0.018 });
      decal([px, y, pz], n, 0x86a0ac, [0, 1, 2].map((k) => [[-0.93 + k * 0.63, -0.1], [-0.93 + k * 0.63 + 0.58, 0.28], [-0.93 + k * 0.63 + 0.58, 0.43], [-0.93 + k * 0.63, 0.12]]), { lift: 0.024 });
    }
  }
  // Treliças abertas e luminárias nos galpões; canos e dutos altos
  const beam = (x0, x1, z0, z1, y0, y1, color = COL.frame, o = {}) => box(x0, x1, z0, z1, y0, y1, { ...M, color, ...o });
  for (const [ax, bx, az, bz] of [[708, 882, 255, 387], [882, 970, 255, 387], [970, 1062, 255, 387]]) {
    const n = Math.max(1, Math.round((bx - ax) / 45));
    for (let i = 1; i <= n; i++) {
      const x = X(ax + (bx - ax) * i / (n + 1)), z0 = Z(az) + 0.2, z1 = Z(bz) - 0.2;
      beam(x - 0.07, x + 0.07, z0, z1, 4.95, 5.1); beam(x - 0.05, x + 0.05, z0, z1, 4.5, 4.58);
      for (let k = 0; k < 6; k++) { const z = z0 + (z1 - z0) * (k + 0.5) / 6; beam(x - 0.03, x + 0.03, z - 0.04, z + 0.04, 4.58, 4.95, COL.frame, { skip: 'yY' }); }
      for (const t of [0.28, 0.72]) { const z = z0 + (z1 - z0) * t; beam(x - 0.16, x + 0.16, z - 0.6, z + 0.6, 4.36, 4.46, COL.steel); beam(x - 0.11, x + 0.11, z - 0.55, z + 0.55, 4.33, 4.36, COL.lamp, { kind: KIND.paint, skip: 'y' }); }
    }
  }
  const pipe = (a, b, off, y, r, color) => { const [ax, az] = P(a), [bx, bz] = P(b), alongX = Math.abs(bx - ax) > Math.abs(bz - az); if (alongX) box(Math.min(ax, bx), Math.max(ax, bx), az + off - r, az + off + r, y - r, y + r, { ...M, color }); else box(ax + off - r, ax + off + r, Math.min(az, bz), Math.max(az, bz), y - r, y + r, { ...M, color }); };
  pipe([500, 703], [810, 703], -0.45, 4.7, 0.14, COL.steel); pipe([500, 703], [810, 703], -0.36, 4.3, 0.06, COL.orange); pipe([510, 38], [805, 38], 0.45, 4.7, 0.14, COL.steel); pipe([612, 360], [612, 432], 0.42, 4.75, 0.11, COL.steel); pipe([708, 505], [708, 590], -0.42, 4.75, 0.11, COL.steel);
  pipe([343, 400], [343, 570], 0.4, 4.75, 0.1, COL.steel); pipe([1227, 165], [1227, 318], -0.45, 4.7, 0.14, COL.steel); pipe([180, 508], [335, 508], -0.42, 4.7, 0.11, COL.steel); pipe([47, 300], [47, 410], 0.45, 4.7, 0.14, COL.steel);
  // Silhueta da fábrica por cima dos telhados: chaminés, silos, exaustores
  const chimney = (px, py, r, h, color, ring) => { const l = put(px, py, 0); l.drum(0, 0, r, H - 0.7, h, { ...M, color, kind: KIND.concrete, surface: 'concrete', skip: 'Y' }, 14); l.drum(0, 0, r + 0.05, h - 1, h - 0.3, { ...M, kind: KIND.paint, color: ring, surface: 'concrete' }, 14); };
  chimney(480, 300, 0.95, 15, 0xa89f92, COL.orange); chimney(462, 345, 0.75, 13, 0xa89f92, C.white); chimney(900, 222, 0.6, 8.5, COL.steel, COL.yellow);
  for (const [px, py, r, h] of [[555, 520, 1.5, 8.6], [470, 520, 1.5, 8.6]]) { const l = put(px, py, 0); l.drum(0, 0, r, H - 0.7, h, { ...M, color: 0xb4bab9, skip: 'Y' }, 16); l.drum(0, 0, r * 0.55, h, h + 0.5, { ...M, color: COL.steel, skip: 'Y' }, 12); for (const y of [6, 7.4]) l.drum(0, 0, r + 0.03, y, y + 0.08, { ...M, color: COL.frame }, 16); }
  for (const [px, py] of [[500, 400], [560, 225], [760, 545], [880, 470], [960, 430], [860, 225]]) { const l = put(px, py, 0); l(-0.8, 0.8, -0.8, 0.8, H - 0.7, H + 0.25, { ...M, color: COL.grey, skip: 'Y' }); l.drum(0, 0, 0.6, H + 0.25, H + 0.4, { ...M, color: COL.dark }, 12); }
  // Galpões vizinhos, fora do alcance
  const shed = (x0, x1, z0, z1, eave, ridge, axis, color, top) => { const o = { ...M, kind: KIND.siding, color, top }, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; if (axis === 'z') { ramp(x0, x1, z0, mz, 'z', eave, ridge, o); ramp(x0, x1, mz, z1, 'z', ridge, eave, o); } else { ramp(x0, mx, z0, z1, 'x', eave, ridge, o); ramp(mx, x1, z0, z1, 'x', ridge, eave, o); } };
  shed(-46, -20, -40, -31, 6.5, 9, 'z', COL.sidingB, 0x87594a); shed(24, 46, -42, -33, 7, 9.5, 'z', COL.sidingA, COL.roof); shed(-48, -30, 23, 38, 6, 8.4, 'x', COL.sidingC, COL.roof); shed(30, 54, 24, 36, 7, 9.6, 'z', COL.sidingB, COL.roof); shed(56, 66, -16, 12, 7, 9.4, 'x', COL.sidingA, 0x87594a); shed(-66, -55, -18, 14, 6.4, 8.8, 'x', COL.sidingC, 0x87594a);

  const spawns = (list, yaw) => list.map(([px, py]) => ({ x: X(px), y: 0, z: Z(py), yaw }));
  const site = (poly) => { const q = poly.map(P); return { x: q.reduce((s, v) => s + v[0], 0) / 4, y: 0, z: q.reduce((s, v) => s + v[1], 0) / 4, poly: q }; };
  const info = {
    spawns: { tr: spawns([[655, 660], [610, 675], [700, 675], [570, 655], [740, 655]], 0), ct: spawns([[655, 85], [610, 70], [700, 70], [570, 90], [740, 90]], Math.PI) },
    sites: { A: site(SITE.A), B: site(SITE.B) },
    rooms: ROOMS.map(([name, px, py]) => ({ name, x: X(px), z: Z(py) })),
    plan: { floor: ROOMS.map((r) => r[3].map(P)), solids: [...walls, ...obstacles] },
  };
  return {
    solids, floors: [{ x0: -70, x1: 70, z0: -70, z1: 70, surface: 'concrete' }], decals, meshes, info, cull: false,
    BOUNDS: { minX: X(47) - 0.3, maxX: X(1227) + 0.3, minZ: Z(38) - 0.3, maxZ: Z(703) + 0.3 }, capTop: 40, half: 70, shadow: [54, 33, 112], shadowScale: 2,
    concrete: 0xa09e97, dirt: 0x77736a, spawn: info.spawns.tr[0], bots: [],
    menuCamera: { position: [X(1200), 4.2, Z(300)], target: [X(1040), 0.5, Z(170)] },
  };
}
