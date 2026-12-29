// Mão com luva tática + antebraço, feita de um esqueleto: palma lisa (campo de distância) e cinco dedos em tubo contínuo,
// recalculados a partir dos ângulos das juntas. Eixos da mão direita: +X costas, +Y lado do indicador, -Z dedos, +Z punho;
// na esquerda o X é espelhado. Quem segura algo cilíndrico em volta do eixo Y local está de punho fechado na origem.
// PEGADA = 21 números: 4 dedos x [abre, junta 1, junta 2, junta 3] + polegar [abre, fecha, gira, junta 1, junta 2], em radianos.
import * as THREE from 'three';
import { PALETTE } from '../look.js';
import { mesh, piece, loft, turn, viewMaterial, finishRow } from './util.js';

const KNIT = 0x3b3f3d, LEATHER = PALETTE.glove, SHELL = PALETTE.black, SLEEVE = PALETTE.sleeve, CUFF = 0x4b513a;

/* ---------- esqueleto ---------- */
export const KNUCKLE = [[0.0300, 0.0310, -0.0140], [0.0325, 0.0105, -0.0190], [0.0310, -0.0105, -0.0145], [0.0270, -0.0300, -0.0050]];
export const BONES = [[0.042, 0.026, 0.021], [0.046, 0.030, 0.022], [0.042, 0.028, 0.0215], [0.034, 0.021, 0.019]];
export const RADII = [0.0096, 0.0099, 0.0095, 0.0085];
export const THUMB = { root: [0.0165, 0.0150, 0.0470], bones: [0.041, 0.033, 0.027], radii: [0.0138, 0.0112, 0.0102] };
export const WRIST = [0.0205, 0, 0.0640];
export const FIST = [0.03, 1.1, 1.35, 0.7, 0, 1.15, 1.4, 0.75, -0.03, 1.15, 1.4, 0.75, -0.08, 1.15, 1.35, 0.7, 0.55, 0.75, 0.9, 0.4, 0.5];
export const RELAXED = [0.08, 0.35, 0.5, 0.3, 0, 0.45, 0.55, 0.35, -0.06, 0.5, 0.6, 0.35, -0.14, 0.55, 0.6, 0.35, 0.6, 0.35, 0.8, 0.2, 0.25];

const T0 = [0.55, 0.45]; // polegar na pose em que a palma é gerada
/** Osso do polegar (direção) e o quadro em que ele dobra. */
function thumbFrame(a, b, roll) {
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const d = [-sb, sa * cb, -ca * cb];
  let e = [-cb, -sa * sb, ca * sb]; // fechar mais a palma
  const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
  const c = Math.cos(roll), s = Math.sin(roll);
  e = [e[0] * c + f[0] * s, e[1] * c + f[1] * s, e[2] * c + f[2] * s]; // para onde a polpa olha
  return [d, e];
}
/** Juntas de um dedo (0 a 3; 4 = polegar) na mão direita: pontos, direções e lado de fora de cada osso. */
export function chain(curl, i) {
  const P = [], D = [], N = [];
  let p, u, v, ang, L, o;
  if (i < 4) {
    o = i * 4; L = BONES[i]; p = KNUCKLE[i].slice(); const s = curl[o];
    u = [0, Math.sin(s), -Math.cos(s)]; v = [1, 0, 0]; ang = [curl[o + 1], curl[o + 1] + curl[o + 2], curl[o + 1] + curl[o + 2] + curl[o + 3]];
  } else {
    L = THUMB.bones; p = THUMB.root.slice(); const [d, e] = thumbFrame(curl[16], curl[17], curl[18]);
    u = d; v = [-e[0], -e[1], -e[2]]; ang = [0, curl[19], curl[19] + curl[20]];
  }
  P.push(p);
  for (let k = 0; k < 3; k++) {
    const c = Math.cos(ang[k]), s = Math.sin(ang[k]);
    const d = [u[0] * c - v[0] * s, u[1] * c - v[1] * s, u[2] * c - v[2] * s];
    D.push(d); N.push([v[0] * c + u[0] * s, v[1] * c + u[1] * s, v[2] * c + u[2] * s]);
    p = [p[0] + d[0] * L[k], p[1] + d[1] * L[k], p[2] + d[2] * L[k]]; P.push(p);
  }
  return { P, D, N, ang };
}

/* ---------- palma: campo de distância + malha regular ---------- */
const cap = (x, y, z, a, b, ra, rb) => { // cápsula cônica
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  let h = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); h = h < 0 ? 0 : h > 1 ? 1 : h;
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
};
const join = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const CARPAL = [[0.0235, 0.0130, 0.0480], [0.0250, 0.0045, 0.0480], [0.0245, -0.0050, 0.0480], [0.0220, -0.0140, 0.0470]];
const TT = (() => { const [d] = thumbFrame(...T0, 0), r = THUMB.root, l = THUMB.bones[0]; return [r[0] + d[0] * l, r[1] + d[1] * l, r[2] + d[2] * l]; })();
const back = (x, y, z) => {
  let d = 1;
  for (let i = 0; i < 4; i++) d = join(d, cap(x, y, z, CARPAL[i], KNUCKLE[i], 0.0128, 0.0112), 0.012);
  d = join(d, cap(x, y, z, [0.0165, -0.021, 0.042], [0.0195, -0.0275, 0.012], 0.0120, 0.0100), 0.012); // borda do mindinho
  return join(d, cap(x, y, z, [0.0205, -0.0035, 0.052], [0.0205, 0.0035, 0.060], 0.0205, 0.0205), 0.014);
};
const thenar = (x, y, z) => cap(x, y, z, THUMB.root, TT, 0.0155, 0.0128);
const palmField = (x, y, z) => join(back(x, y, z), thenar(x, y, z), 0.016);

/** Malha lisa do campo: um vértice por célula cortada, uma face por aresta cortada. */
function surface(f, lo, hi, h) {
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / h) + 1), id = new Int32Array(n[0] * n[1] * n[2]).fill(-1), val = new Float32Array(id.length), P = [], Q = [];
  const at = (i, j, k) => (k * n[1] + j) * n[0] + i;
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) val[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  for (let k = 0; k + 1 < n[2]; k++) for (let j = 0; j + 1 < n[1]; j++) for (let i = 0; i + 1 < n[0]; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    const edge = (i0, j0, k0, i1, j1, k1) => { const a = val[at(i + i0, j + j0, k + k0)], b = val[at(i + i1, j + j1, k + k1)]; if (a < 0 === b < 0) return; const t = a / (a - b); sx += i0 + (i1 - i0) * t; sy += j0 + (j1 - j0) * t; sz += k0 + (k1 - k0) * t; c++; };
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { edge(0, a, b, 1, a, b); edge(a, 0, b, a, 1, b); edge(a, b, 0, a, b, 1); }
    if (!c) continue;
    let p = [lo[0] + (i + sx / c) * h, lo[1] + (j + sy / c) * h, lo[2] + (k + sz / c) * h];
    for (let r = 0; r < 2; r++) { const d = f(...p), g = grad(f, p); p = [p[0] - g[0] * d, p[1] - g[1] * d, p[2] - g[2] * d]; }
    id[at(i, j, k)] = P.length; P.push(p);
  }
  for (let k = 1; k + 1 < n[2]; k++) for (let j = 1; j + 1 < n[1]; j++) for (let i = 1; i + 1 < n[0]; i++) {
    const a = val[at(i, j, k)] < 0;
    if (a !== val[at(i + 1, j, k)] < 0) { const q = [id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]]; Q.push(a ? q : q.reverse()); }
    if (a !== val[at(i, j + 1, k)] < 0) { const q = [id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)]]; Q.push(a ? q : q.reverse()); }
    if (a !== val[at(i, j, k + 1)] < 0) { const q = [id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]]; Q.push(a ? q : q.reverse()); }
  }
  return { P, Q };
}
function grad(f, [x, y, z]) {
  const e = 0.0006, a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
}
/** Palma pronta: pontos, normais, faces com a cor de cada uma e quanto cada ponto acompanha o polegar. */
function makePalm(h) {
  const { P, Q } = surface(palmField, [-0.024, -0.052, -0.040], [0.052, 0.068, 0.090], h), N = P.map((p) => grad(palmField, p)), S = Q.map((q) => {
    const x = q.reduce((s, i) => s + N[i][0], 0) / 4, y = q.reduce((s, i) => s + P[i][1], 0) / 4;
    return x < -0.1 || (x < 0.35 && y > 0.02) ? 1 : 0; // couro na palma e na base do polegar, malha nas costas
  });
  const W = P.map((p) => { const t = (back(...p) - thenar(...p)) / 0.018; const s = Math.min(1, Math.max(0, 0.5 + t * 0.5)); return s * s * (3 - 2 * s); });
  // Proteção dos nós: uma chapa só, moldada por cima das quatro juntas
  const nu = h < 0.005 ? 21 : 9, nv = h < 0.005 ? 7 : 4, o = P.length;
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
    const y = 0.0375 - 0.0745 * u / (nu - 1), kz = y > 0.0105 ? -0.019 + (y - 0.0105) * 0.24 : -0.019 + (0.0105 - y) * 0.32, z = kz - 0.0045 + 0.021 * v / (nv - 1);
    let x = 0.06; for (let r = 0; r < 24; r++) x -= palmField(x, y, z);
    const edge = Math.min(u, nu - 1 - u, v, nv - 1 - v), bumpy = Math.abs(Math.cos((y - 0.0105) / 0.0207 * Math.PI));
    P.push([x + (edge ? 0.0014 + 0.0024 * bumpy * Math.sin(Math.PI * v / (nv - 1)) : -0.0012), y, z]); W.push(0);
  }
  const plate = [];
  for (let v = 0; v + 1 < nv; v++) for (let u = 0; u + 1 < nu; u++) { const a = o + v * nu + u; Q.push([a, a + nu, a + nu + 1, a + 1]); S.push(2); plate.push(Q[Q.length - 1]); }
  const acc = P.slice(o).map(() => [0, 0, 0]);
  for (const q of plate) { const n = quadNormal(q.map((i) => P[i])); for (const i of q) for (let c = 0; c < 3; c++) acc[i - o][c] += n[c]; }
  for (const n of acc) { const l = Math.hypot(...n) || 1; N.push([n[0] / l, n[1] / l, n[2] / l]); }
  return { P, N, Q, S, W };
}
const quadNormal = ([a, b, c, d]) => { const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; return [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; };

/* ---------- dedos em tubo ---------- */
// Anéis ao longo do dedo: [osso, fração, raio]; as juntas são arredondadas com pontos próprios.
const RINGS = [[[0, -0.18, 1.02], [0, 0.12, 1.08], [0, 0.36, 1.03], [0, 0.6, 0.97], [1, 0.42, 0.95], [1, 0.62, 0.92], [2, 0.42, 0.95], [2, 0.62, 0.93]], [[0, -0.18, 1.02], [0, 0.3, 1.04], [1, 0.5, 0.95], [2, 0.5, 0.93]]];
const TIP = [[[0.78, 0.86], [0.9, 0.7], [0.98, 0.42]], [[0.84, 0.78]]]; // [fração do último osso, raio]
const BEND = [[0, 0.25, 0.5, 0.75, 1], [0, 0.5, 1]];
const layout = {};
function rows(light) { // ordem dos anéis: reta, curva, reta, curva, reta, ponta
  if (layout[light]) return layout[light];
  const R = [], A = RINGS[+light];
  for (let k = 0; k < 3; k++) { for (const r of A) if (r[0] === k) R.push({ k, u: r[1], r: r[2] }); if (k < 2) for (const t of BEND[+light]) R.push({ k, t, r: k ? 0.97 : 1.02 }); }
  for (const [u, r] of TIP[+light]) R.push({ k: 2, u, r, tip: true });
  return layout[light] = R;
}
/** Escreve os pontos de um dedo em P; devolve o próximo índice. O último ponto é a ponta. */
function finger(P, o, curl, i, light) {
  const { P: J, D, N, ang } = chain(curl, i), L = i < 4 ? BONES[i] : THUMB.bones, seg = light ? 7 : 12, R = rows(light);
  const A = [N[0][1] * D[0][2] - N[0][2] * D[0][1], N[0][2] * D[0][0] - N[0][0] * D[0][2], N[0][0] * D[0][1] - N[0][1] * D[0][0]]; // lado do dedo
  for (const q of R) {
    const k = q.k, base = i < 4 ? RADII[i] : THUMB.radii[k] * (q.t !== undefined ? 0.98 : 1);
    let r = base * q.r, c, n;
    if (q.t === undefined) { const s = L[k] * q.u; c = [0, 1, 2].map((a) => J[k][a] + D[k][a] * s); n = N[k]; } else {
      const b = ang[k + 1] - ang[k], f0 = L[k] * 0.24, f1 = L[k + 1] * 0.26, t = q.t, w0 = (1 - t) * (1 - t), w1 = t * t, push = 4 * t * (1 - t) * Math.sin(Math.min(1.6, Math.abs(b)) / 2);
      const h = b * t, ch = Math.cos(h), sh = Math.sin(h); n = [0, 1, 2].map((a) => N[k][a] * ch + D[k][a] * sh);
      c = [0, 1, 2].map((a) => J[k + 1][a] - D[k][a] * f0 * w0 + D[k + 1][a] * f1 * w1 + n[a] * push * 0.0028); // o nó salta para fora quando dobra
      if (i < 4) r = base * (q.r - 0.02 + (t === 0.5 ? 0.03 : 0)); else r = (THUMB.radii[k] + (THUMB.radii[k + 1] - THUMB.radii[k]) * t);
    }
    const flat = q.tip ? 0.0012 * (1 - q.r) : 0;
    for (let s = 0; s < seg; s++) {
      const a = s / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), rn = r * (ca > 0 ? 0.93 : 1) * ca - flat, ra = r * 1.02 * sa;
      P[o] = c[0] + n[0] * rn + A[0] * ra; P[o + 1] = c[1] + n[1] * rn + A[1] * ra; P[o + 2] = c[2] + n[2] * rn + A[2] * ra; o += 3;
    }
  }
  for (let a = 0; a < 3; a++) P[o + a] = J[3][a] + N[2][a] * -0.0012;
  return o + 3;
}
/** Faces e cores dos dedos (0 malha, 1 couro, 2 placa rígida) e as plaquinhas das falanges. */
function fingerFaces(light, i, o) {
  const seg = light ? 7 : 12, R = rows(light), n = R.length, Q = [], S = [];
  for (let r = 0; r + 1 < n; r++) for (let s = 0; s < seg; s++) {
    const a = o + r * seg + s, b = o + r * seg + (s + 1) % seg, mid = Math.cos((s + 0.5) / seg * Math.PI * 2);
    Q.push([a, a + seg, b + seg, b]); S.push(R[r].k === 2 && R[r].u !== undefined || mid < -0.05 ? 1 : 0);
  }
  const e = o + n * seg, l = o + (n - 1) * seg;
  for (let s = 0; s < seg; s++) { Q.push([l + s, e, e, l + (s + 1) % seg]); S.push(1); }
  return { Q, S, count: n * seg + 1 };
}
// Placa: um retalho das costas do dedo, levantado e com borda chanfrada. [primeiro anel, último anel]
const PLATES = [[[1, 3], [9, 10]], []];
const COLORS = [[KNIT, 'cloth'], [LEATHER, 'rubber'], [SHELL, 'polymer']];

const kits = {};
/** Tudo o que não depende da pegada: palma, faces, cores e o mapa dos pontos. */
function kit(light) {
  if (kits[light]) return kits[light];
  const palm = makePalm(light ? 0.0066 : 0.0036), Q = [...palm.Q], S = [...palm.S], start = [], seg = light ? 7 : 12;
  let n = palm.P.length;
  for (let i = 0; i < 5; i++) { const f = fingerFaces(light, i, n); start.push(n); Q.push(...f.Q); S.push(...f.S); n += f.count; }
  const smoothQ = Q.length, plates = [];
  for (let i = 0; i < 4; i++) for (const [r0, r1] of PLATES[+light]) {
    const cols = [seg - 2, seg - 1, 0, 1, 2], rs = []; for (let r = r0; r <= r1; r++) rs.push(r);
    const p = { from: [], o: n, rows: rs.length + 2, cols: cols.length };
    for (let r = -1; r <= rs.length; r++) for (let c = 0; c < cols.length; c++) { const q = rs[Math.max(0, Math.min(rs.length - 1, r))]; p.from.push([start[i] + q * seg + cols[c], r < 0 ? -1 : r === rs.length ? 1 : 0, c === 0 || c === cols.length - 1 || r < 0 || r === rs.length ? 0 : 1]); }
    for (let r = 0; r + 1 < p.rows; r++) for (let c = 0; c + 1 < p.cols; c++) { const a = n + r * p.cols + c; Q.push([a, a + p.cols, a + p.cols + 1, a + 1]); S.push(2); }
    n += p.from.length; plates.push(p);
  }
  // um ponto de desenho por (ponto da malha, cor): a divisa entre materiais fica nítida
  const map = new Map(), src = [], col = [], fin = [], idx = [[], []], tone = COLORS.map(([c, f]) => finishRow(c, f));
  Q.forEach((q, k) => {
    const v = q.map((p) => { const id = p * 3 + S[k]; let m = map.get(id); if (m === undefined) { m = src.length; map.set(id, m); src.push(p); col.push(...tone[S[k]].color); fin.push(...tone[S[k]].finish); } return m; });
    if (q[1] === q[2]) { idx[0].push(v[0], v[1], v[3]); idx[1].push(v[0], v[3], v[1]); } else { idx[0].push(v[0], v[1], v[2], v[0], v[2], v[3]); idx[1].push(v[0], v[2], v[1], v[0], v[3], v[2]); }
  });
  const tris = []; for (let k = palm.Q.length; k < Q.length; k++) tris.push(Q[k]);
  return kits[light] = { light, palm, n, start, plates, src: Uint16Array.from(src), color: new THREE.BufferAttribute(Float32Array.from(col), 3), finish: new THREE.BufferAttribute(Float32Array.from(fin), 4), index: idx.map((l) => new THREE.BufferAttribute(Uint16Array.from(l), 1)), tris, P: new Float32Array(n * 3), N: new Float32Array(n * 3) };
}
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
function basis(out, [d, e]) { return out.set(d[0], e[0], d[1] * e[2] - d[2] * e[1], 0, d[1], e[1], d[2] * e[0] - d[0] * e[2], 0, d[2], e[2], d[0] * e[1] - d[1] * e[0], 0, 0, 0, 0, 1); }

/** Recalcula a malha da mão para a pegada. */
function flex(geo, K, curl, side) {
  const { P, N, palm } = K, W = palm.W, r = THUMB.root;
  _q.setFromRotationMatrix(basis(_m, thumbFrame(...T0, 0))).invert(); _q2.setFromRotationMatrix(basis(_m2, thumbFrame(curl[16], curl[17], 0))).multiply(_q);
  for (let i = 0; i < palm.P.length; i++) { // só a base do polegar mexe
    const p = palm.P[i], n = palm.N[i], w = W[i], o = i * 3;
    if (w > 0.001) {
      _q.identity().slerp(_q2, w); _a.set(p[0] - r[0], p[1] - r[1], p[2] - r[2]).applyQuaternion(_q); _b.set(n[0], n[1], n[2]).applyQuaternion(_q);
      P[o] = _a.x + r[0]; P[o + 1] = _a.y + r[1]; P[o + 2] = _a.z + r[2]; N[o] = _b.x; N[o + 1] = _b.y; N[o + 2] = _b.z;
    } else { P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2]; N[o] = n[0]; N[o + 1] = n[1]; N[o + 2] = n[2]; }
  }
  for (let i = 0; i < 5; i++) finger(P, K.start[i] * 3, curl, i, K.light);
  const from = palm.P.length * 3; N.fill(0, from);
  normals(P, N, K.tris, 0);
  if (K.plates.length) { // as placas nascem da pele já dobrada
    for (const p of K.plates) p.from.forEach(([s, , up], k) => { const o = (p.o + k) * 3, l = Math.hypot(N[s * 3], N[s * 3 + 1], N[s * 3 + 2]) || 1, h = up ? 0.0019 : -0.0006; for (let c = 0; c < 3; c++) P[o + c] = P[s * 3 + c] + N[s * 3 + c] / l * h; });
    N.fill(0, K.plates[0].o * 3); normals(P, N, K.tris, K.plates[0].o);
  }
  const gp = geo.attributes.position, gn = geo.attributes.normal, a = gp.array, b = gn.array, src = K.src;
  for (let i = 0; i < src.length; i++) {
    const s = src[i] * 3, o = i * 3, l = Math.hypot(N[s], N[s + 1], N[s + 2]) || 1;
    a[o] = P[s] * side; a[o + 1] = P[s + 1]; a[o + 2] = P[s + 2]; b[o] = N[s] / l * side; b[o + 1] = N[s + 1] / l; b[o + 2] = N[s + 2] / l;
  }
  gp.needsUpdate = gn.needsUpdate = true;
}
function normals(P, N, Q, from) {
  for (const q of Q) {
    if (q[0] < from) continue;
    const a = q[0] * 3, b = q[1] * 3, c = q[2] * 3, d = q[3] * 3;
    const ex = P[c] - P[a], ey = P[c + 1] - P[a + 1], ez = P[c + 2] - P[a + 2], fx = P[d] - P[b], fy = P[d + 1] - P[b + 1], fz = P[d + 2] - P[b + 2];
    const x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx;
    for (const o of q[1] === q[2] ? [a, b, d] : [a, b, c, d]) { N[o] += x; N[o + 1] += y; N[o + 2] += z; }
  }
}
/** Pontos da palma na mão direita, para o encaixe (tools/maos.js). */
export const palmPoints = () => kit(true).palm.P.filter((_, i) => kit(true).palm.W[i] < 0.2);
function handGeometry(light, side) {
  const K = kit(light), g = new THREE.BufferGeometry(), n = K.src.length;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('color', K.color); g.setAttribute('finish', K.finish); g.setIndex(K.index[side > 0 ? 0 : 1]);
  return g;
}

/* ---------- antebraço ---------- */
function armGeometry(side, light) {
  const round = light ? 7 : 14, folded = light ? 4 : 12, folds = [];
  for (let i = 0; i <= folded; i++) { // a manga tem dobras de tecido
    const u = i / folded, r = 0.031 + 0.019 * Math.min(1, u * 1.7) + (i % 2 ? 0.0022 : -0.0012) * (1 - u * 0.5);
    folds.push([Math.sin(i * 2.1) * 0.0016, Math.cos(i * 1.7) * 0.0016, 0.070 + u * 0.43, r, r * 0.95]);
  }
  return mesh([
    loft([[0, 0, -0.004, 0.017, 0.018], [0, 0, 0.004, 0.0212, 0.0225], [0, 0, 0.020, 0.0232, 0.0250], [0, 0, 0.055, 0.0268, 0.0280], [0, 0, 0.078, 0.0282, 0.0285]], KNIT, undefined, undefined, round, 'cloth'),
    ...(light ? [] : [turn([[-0.040, 0.0245], [-0.038, 0.0278], [-0.021, 0.0262], [-0.019, 0.0225]], SHELL, undefined, undefined, round, 'rubber')]), // tira de velcro
    piece(new THREE.BoxGeometry(0.004, 0.015, 0.012), LEATHER, [0.0262 * side, 0.004, 0.029], undefined, undefined, 'polymer'),
    turn([[-0.086, 0.031], [-0.084, light ? 0.037 : 0.0345], [-0.068, light ? 0.0355 : 0.0335], [-0.065, 0.027]], CUFF, undefined, undefined, round, 'cloth'), // punho da manga
    loft(folds, SLEEVE, undefined, undefined, round, 'cloth'),
  ]).geometry;
}

const arms = {};
/** side: 1 direita, -1 esquerda; curl: pegada inicial (21 números). Para mudar depois: grasp(mão, pegada[, quanto]). */
export function buildHand(side = 1, curl = FIST) {
  const g = new THREE.Group(), K = arms[side] ??= [armGeometry(side, true), armGeometry(side, false)];
  const levels = [handGeometry(true, side), handGeometry(false, side)], hand = new THREE.Mesh(levels[1], viewMaterial), arm = new THREE.Mesh(K[1], viewMaterial);
  hand.userData.levels = levels; arm.userData.levels = K; // [Baixo, Médio e Alto]: o rig escolhe em setQuality
  arm.position.set(WRIST[0] * side, WRIST[1], WRIST[2]); arm.rotation.set(0.5, 0, 0);
  g.add(hand, arm);
  const u = g.userData; u.arm = arm; u.curl = Float32Array.from(curl); u.done = [new Float32Array(21).fill(9), new Float32Array(21).fill(9)];
  /** Refaz a malha se os dedos mudaram desde o último quadro. */
  u.flex = () => {
    const l = hand.geometry === levels[0] ? 0 : 1, d = u.done[l]; let e = 0;
    for (let i = 0; i < 21; i++) e = Math.max(e, Math.abs(d[i] - u.curl[i]));
    if (e > 1e-3) { flex(hand.geometry, kit(!l), u.curl, side); d.set(u.curl); }
  };
  u.flex();
  return g;
}
/** Dedos na pegada `curl`, por inteiro ou só uma parte (w). */
export function grasp(hand, curl, w = 1) { const c = hand.userData.curl; for (let i = 0; i < 21; i++) c[i] += (curl[i] - c[i]) * w; }
