// Pistolas em primeira pessoa: R9, Glock, USP, Five-Seven, Desert Eagle e Python. Nos perfis, f = para a frente (-Z); metros; origem no punho.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildHand } from './hands.js';
import { GRIPS } from './maos.js';
import { piece, cyl, prism, turn, mesh, point, key, place, placeHand, setPose, ajar, loosen, smooth, lerp } from './util.js';

/* ---------- formas (as facas também usam) ---------- */
/** Normais ponderadas pela área: a face grande continua plana e o chanfro vira um brilho contínuo. */
export function soft(p, limit = 0.5) {
  const P = p.position, N = p.normal, n = p.count, at = new Map(), fx = [], out = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    const o = i * 3, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1e-12, f = [x / l, y / l, z / l, l];
    for (let k = 0; k < 3; k++) {
      const q = o + k * 3, id = `${Math.round(P[q] * 2e4)},${Math.round(P[q + 1] * 2e4)},${Math.round(P[q + 2] * 2e4)}`;
      fx.push(id); (at.get(id) ?? at.set(id, []).get(id)).push(f);
    }
  }
  for (let i = 0; i < n; i++) {
    const near = at.get(fx[i]), f = near[0], o = i * 3; let x = 0, y = 0, z = 0;
    const own = at.get(fx[i]).find((g) => g[0] * N[o] + g[1] * N[o + 1] + g[2] * N[o + 2] > 0.999) ?? f;
    for (const g of near) if (g[0] * own[0] + g[1] * own[1] + g[2] * own[2] > limit) { x += g[0] * g[3]; y += g[1] * g[3]; z += g[2] * g[3]; }
    const l = Math.hypot(x, y, z) || 1; out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
  }
  N.set(out);
  return p;
}
/** Triângulos soltos [[x,y,z] x 3n] com normal de face. */
export function facets(pts, color, finish) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.computeVertexNormals();
  return piece(g, color, undefined, undefined, undefined, finish);
}
/** Polígono convexo fino nos dois lados (x e -x): ranhuras, frisos, marcas. sides: 1 só direita, -1 só esquerda, 0 as duas. */
export function panel(pts, x, color, finish, sides = 0) {
  let area = 0;
  pts.forEach(([f, y], i) => { const [g, h] = pts[(i + 1) % pts.length]; area += f * h - g * y; });
  const p = area > 0 ? pts : pts.slice().reverse(), t = [];
  for (const s of sides ? [sides] : [1, -1]) for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[0], p[i], p[i + 1]].map(([f, y]) => [x * s, y, -f]);
    t.push(...(s > 0 ? [a, b, c] : [a, c, b]));
  }
  return facets(t, color, finish);
}
/** Riscos paralelos recortados num polígono convexo: zigrinado e textura do punho. */
export function hatch(poly, x, angle, step, width, color, finish) {
  const c = Math.cos(angle), s = Math.sin(angle), d = poly.map(([f, y]) => -f * s + y * c), out = [];
  for (let k = Math.min(...d) + step * 0.6; k < Math.max(...d); k += step) {
    const hit = [];
    poly.forEach(([f, y], i) => { const j = (i + 1) % poly.length, a = d[i] - k, b = d[j] - k; if (a * b < 0) { const t = a / (a - b); hit.push([f + (poly[j][0] - f) * t, y + (poly[j][1] - y) * t]); } });
    if (hit.length !== 2) continue;
    const [[f0, y0], [f1, y1]] = hit, u = -s * width / 2, v = c * width / 2;
    out.push(panel([[f0 - u, y0 - v], [f1 - u, y1 - v], [f1 + u, y1 + v], [f0 + u, y0 + v]], x, color, finish));
  }
  return out;
}
/** Tira de espessura constante ao longo de um caminho (guarda-mato). */
export function band(path, th, w, color, finish) {
  const inner = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [p[0] - (b[1] - a[1]) / l * th, p[1] + (b[0] - a[0]) / l * th];
  });
  return soft(prism([...path, ...inner.reverse()], w, color, undefined, undefined, 0, finish), 0.6);
}
export const block = (pts, w, color, finish, bevel = 0.002, pos) => soft(prism(pts, w, color, pos, undefined, bevel, finish));
/** Bloco reto. Sem chanfro: 12 triângulos em vez de 28. */
export const slab = (f0, f1, y0, y1, w, color, finish, x = 0, bevel = 0) => block([[f0, y0], [f1, y0], [f1, y1], [f0, y1]], w, color, finish, bevel, [x, 0, 0]);
export const tube = (r, f0, f1, y, color, finish, x = 0, seg = 10, r2 = r) => cyl(r, r2, f1 - f0, color, [x, y, -(f0 + f1) / 2], undefined, seg, finish);
/** Rebite, pino ou parafuso atravessado em X. */
export const pin = (f, y, r, w, color, finish, x = 0, seg = 8) => cyl(r, r, w, color, [x, y, -f], [0, Math.PI / 2, 0], seg, finish);
/** Cabeça de pino ou parafuso rente à superfície, nos dois lados. */
export const disc = (f, y, r, x, color, finish, seg = 8) => panel(Array.from({ length: seg }, (_, i) => { const a = (i + 0.5) / seg * Math.PI * 2; return [f + Math.cos(a) * r, y + Math.sin(a) * r]; }), x, color, finish);
/** Disco virado para o atirador. */
const dot = (x, y, f, r, color, finish, seg = 6) => piece(new THREE.CircleGeometry(r, seg), color, [x, y, -f], undefined, undefined, finish);
/** Seção [x,y] esticada de f0 a f1. */
function section(pts, f0, f1, color, finish, b = 0.0015, limit = 0.8) {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: f1 - f0 - 2 * b, steps: 1, bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 });
  g.translate(0, 0, b - f1);
  return soft(piece(g, color, undefined, undefined, undefined, finish), limit);
}
const mirror = (half) => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
const trigger = (f, y, color, finish) => block([[f - 0.001, y], [f + 0.006, y], [f + 0.0048, y - 0.009], [f + 0.0068, y - 0.017], [f + 0.0095, y - 0.0225], [f + 0.006, y - 0.0225], [f + 0.0018, y - 0.015], [f, y - 0.008]], 0.006, color, finish, 0);
/** Ranhuras inclinadas do ferrolho: fundo escuro e aresta polida. */
function serrations(f, n, step, y0, y1, x, lean, dark, light, finish) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = f + i * step, q = (o, w) => [[a + o, y0], [a + o + w, y0], [a + o + w + lean, y1], [a + o + lean, y1]];
    p.push(panel(q(0, step * 0.5), x, dark, finish), panel(q(step * 0.5, step * 0.14), x, light, finish));
  }
  return p;
}

/* ---------- animação comum das automáticas ---------- */
/** Recuo do ferrolho depois do tiro: 0 → 1 → 0; sem munição fica atrás. */
function slideShot(age, empty, go, back) {
  if (!(age >= 0)) return empty ? 1 : 0;
  if (age < go) return smooth(0, go, age);
  return empty ? 1 : 1 - smooth(go, go + back, age);
}
/** Trava "estava vazia" no começo da recarga: a lógica repõe a munição antes de o ferrolho fechar. */
function latchEmpty(m, s) {
  if (s.action !== 'reload' || m.empty === undefined) m.empty = s.mag <= 0;
  return m.empty;
}
const REST = [0, 0, 0, 0, 0, 0];

/** Todas as curvas da recarga, montadas uma vez a partir das fases do CONFIG. */
function autoReload(id, g) {
  const { magout: a, magin: b, bolt: c } = CONFIG.weapons[id].phases;
  const [dx, dy, dz] = g.axis; // direção do poço do carregador, para baixo
  const at = (d, x = 0, y = 0, z = 0) => [dx * d + x, dy * d + y, dz * d + z];
  const { L: hold, mag: M, bolt: SL } = GRIPS[id];
  const L = (t, p, grip) => [t, p[0], p[1], p[2], ...grip.slice(3)];
  const onMag = (d, x = 0, y = 0, z = 0) => { const q = at(d, x, y, z); return [q[0] + M[0], q[1] + M[1], q[2] + M[2]]; };
  const mr = M, hr = hold, sr = SL, free = ajar(hold), reach = ajar(SL);
  return {
    a, b, c,
    gun: [
      [0, ...REST],
      [a * 0.85, -0.055, 0.1, -0.01, 0.16, 0.42, -0.42],
      [a + 0.07, -0.06, 0.115, -0.01, 0.2, 0.5, -0.5],
      [b - 0.05, -0.06, 0.11, -0.01, 0.18, 0.5, -0.48],
      [b + 0.015, -0.06, 0.13, -0.01, 0.24, 0.5, -0.46], // tranco do encaixe
      [b + 0.08, -0.056, 0.105, -0.01, 0.16, 0.34, -0.3],
      [c - 0.05, -0.05, 0.075, -0.01, 0.12, 0.42, -0.1],
      [c + 0.03, -0.045, 0.068, -0.028, 0.05, 0.4, -0.05],
      [c + 0.09, -0.024, 0.034, -0.002, 0.05, 0.14, -0.02],
      [1, ...REST],
    ],
    fall: [[a, 0], [a + 0.045, 0.03], [a + 0.13, 0.42]],       // o vazio cai
    carry: [[a + 0.14, 0.33, -0.13, 0.05], [b - 0.17, 0.15, -0.045, 0.02], [b - 0.09, 0.075, 0, 0], [b - 0.035, 0.05, 0, 0], [b, 0, 0, 0]], // d, x, z
    hand: [
      L(0, hold, hr),
      L(a * 0.6, [hold[0] - 0.06, hold[1] - 0.05, hold[2] + 0.0], free),
      L(a + 0.14, onMag(0.33, -0.13, 0, 0.05), mr),
      L(b - 0.17, onMag(0.15, -0.045, 0, 0.02), mr),
      L(b - 0.09, onMag(0.075), mr), L(b - 0.035, onMag(0.05), mr), L(b, onMag(0), mr),
      L(b + 0.04, onMag(0.004), mr),
      L((b + c) / 2 + 0.01, [SL[0] - 0.07, SL[1] - 0.02, SL[2] + 0.01], reach),
      L(c - 0.075, SL, sr),
      L(c - 0.012, [SL[0], SL[1], SL[2] + g.travel], sr),
      L(c + 0.045, [SL[0] - 0.02, SL[1] + 0.012, SL[2] + g.travel + 0.018], reach),
      L(c + 0.13, [hold[0] - 0.06, hold[1] + 0.02, hold[2] + 0.005], free),
      L(0.97, hold, hr), L(1, hold, hr),
    ],
    rack: [[c - 0.075, 0], [c - 0.012, 1]],
  };
}
function poseAuto(m, s, out, R, g) {
  const p = m.parts, t = s.action === 'reload' ? s.progress : -1, empty = latchEmpty(m, s);
  let sl = slideShot(s.shotAge, empty, g.go, g.back) * (empty ? 0.86 : 1), d = 0, mx = 0, mz = 0, rx = 0;
  if (t >= 0) {
    out.px += key(R.gun, t, 1); out.py += key(R.gun, t, 2); out.pz += key(R.gun, t, 3);
    out.rx += key(R.gun, t, 4); out.ry += key(R.gun, t, 5); out.rz += key(R.gun, t, 6);
    placeHand(m.handL, R.hand, t);
    if (t < R.a + 0.135) { d = key(R.fall, t, 1); rx = d * 1.2; }
    else if (t < R.b) { d = key(R.carry, t, 1); mx = key(R.carry, t, 2); mz = key(R.carry, t, 3); }
    if (t < R.c) sl = Math.max(sl, key(R.rack, t, 1)); else sl = lerp(1, 0, smooth(R.c - 0.004, R.c + 0.028, t));
  } else setPose(m.handL, m.handL.userData.rest);
  p.mag.position.set(g.axis[0] * d + mx, g.axis[1] * d, g.axis[2] * d + mz);
  p.mag.rotation.x = rx;
  p.slide.position.z = sl * g.travel;
}
function hands(root, id) {
  const handR = buildHand(1), handL = buildHand(-1);
  setPose(handR, GRIPS[id].R); setPose(handL, GRIPS[id].L);
  handL.userData.rest = GRIPS[id].L; root.add(handR, handL);
  return { handR, handL };
}

// Cores: aço claro, fosco e escuro; GROOVE é o fundo das ranhuras e EDGE a aresta gasta.
const BLACK = 0x202225, GUN = 0x2c3035, POLY = 0x26292d, GROOVE = 0x0e0f11, EDGE = 0x565d66, STEEL = 0x92a5be, STEELD = 0x68727d, BRASS = 0xc39a45, DOT = 0xe9e6da;

/* ---------- R9 ---------- */
const R9 = {
  go: 0.032, back: 0.07, travel: 0.034, axis: [0, -0.985, 0.17], 
};
function buildR9() {
  const root = new THREE.Group(), grip = [[-0.033, 0.013], [0.012, 0.013], [0.002, -0.02], [-0.006, -0.057], [-0.041, -0.057]];
  const frame = [
    block([[-0.046, 0.0455], [-0.0525, 0.0405], [-0.047, 0.0345], [-0.0345, 0.026], [-0.0335, 0.012], [-0.041, -0.022], [-0.046, -0.055], [-0.046, -0.066], [-0.004, -0.068], [0.002, -0.045], [0.011, -0.012], [0.02, 0.014], [0.0225, 0.0235], [0.03, 0.0285], [0.107, 0.0295], [0.113, 0.034], [0.113, 0.0455]], 0.0245, POLY, 'polymer', 0.0025),
    block([[-0.036, 0.019], [0.016, 0.019], [0.0035, -0.02], [-0.0035, -0.061], [-0.0475, -0.061], [-0.0425, -0.022]], 0.029, POLY, 'polymer', 0.0035), // talas
    ...hatch(grip, 0.01458, 0.72, 0.0058, 0.0013, GROOVE, 'polymer'), ...hatch(grip, 0.0146, -0.72, 0.0058, 0.0013, GROOVE, 'polymer'),
    band([[0.0185, 0.012], [0.0235, 0.002], [0.031, -0.0012], [0.053, -0.0015], [0.0615, 0.0025], [0.0645, 0.012], [0.0635, 0.03]], 0.0042, 0.0105, POLY, 'polymer'),
    trigger(0.036, 0.031, BLACK, 'metal'),
    slab(0.07, 0.107, 0.0255, 0.0305, 0.0185, POLY, 'polymer', 0, 0.001), // trilho
    panel([[0.083, 0.0258], [0.087, 0.0258], [0.087, 0.03], [0.083, 0.03]], 0.0094, GROOVE, 'polymer'), panel([[0.094, 0.0258], [0.098, 0.0258], [0.098, 0.03], [0.094, 0.03]], 0.0094, GROOVE, 'polymer'),
    // comandos: retém do ferrolho, desmontagem, botão do carregador e pinos
    block([[-0.006, 0.037], [0.02, 0.0365], [0.022, 0.0405], [0.008, 0.0415], [-0.004, 0.0425]], 0.0036, STEELD, 'metal', 0.0006, [-0.0128, 0, 0]),
    block([[0.046, 0.036], [0.056, 0.036], [0.056, 0.0415], [0.05, 0.0425]], 0.003, STEELD, 'metal', 0, [-0.0128, 0, 0]),
    pin(0.0195, 0.021, 0.0036, 0.028, BLACK, 'metal'), disc(0.032, 0.034, 0.0016, 0.0124, STEELD, 'metal'), disc(-0.024, 0.031, 0.0016, 0.0124, STEELD, 'metal'),
    tube(0.0068, 0.09, 0.119, 0.0618, STEEL, 'steel', 0, 12), tube(0.0046, 0.118, 0.1193, 0.0618, BLACK, 'rubber', 0, 8), tube(0.0036, 0.1, 0.1168, 0.051, STEELD, 'metal', 0, 6), // cano e guia
  ];
  const s = [
    section(mirror([[0.0128, 0.0462], [0.0128, 0.0665], [0.0108, 0.0722], [0.0072, 0.0755]]), -0.045, 0.116, GUN, 'metal'),
    slab(0.012, 0.043, 0.0655, 0.0759, 0.0176, STEELD, 'steel', 0.0036, 0.001), // câmara na janela de ejeção
    slab(0.0085, 0.0122, 0.0655, 0.0757, 0.0174, BLACK, 'rubber', 0.0038),
    panel([[0.0085, 0.0625], [0.0435, 0.0625], [0.0435, 0.0662], [0.0085, 0.0662]], 0.01285, BLACK, 'rubber', 1),
    slab(-0.0458, -0.0445, 0.0495, 0.0695, 0.0165, POLY, 'polymer', 0, 0.0005), dot(0, 0.0605, -0.0459, 0.0024, BLACK, 'rubber'), // tampa traseira e percussor
    slab(0.1152, 0.1162, 0.0545, 0.0692, 0.0148, BLACK, 'rubber'),
    panel([[-0.045, 0.0474], [0.1145, 0.0474], [0.1145, 0.0482], [-0.045, 0.0482]], 0.01285, EDGE, 'metal'),
    ...serrations(-0.0405, 6, 0.0053, 0.05, 0.0655, 0.01285, 0.0025, GROOVE, EDGE, 'metal'), ...serrations(0.082, 4, 0.0053, 0.05, 0.0655, 0.01285, 0.0025, GROOVE, EDGE, 'metal'),
  ];
  s.push(...irons(-0.036, 0.104, 0.0755, 0.0835, 0.0205, DOT));
  const slide = mesh(s);
  const mag = mesh([
    block([[-0.03, 0.02], [0.008, 0.02], [-0.004, -0.066], [-0.04, -0.066]], 0.018, STEELD, 'steel', 0.001),
    block([[-0.05, -0.067], [0.0, -0.069], [0.0015, -0.076], [-0.05, -0.0755]], 0.0275, POLY, 'polymer', 0.002),
    ...[0, 1, 2].map((i) => disc(-0.019 - i * 0.006, -0.01 - i * 0.017, 0.0022, 0.0091, BLACK, 'rubber')),
    tube(0.0045, -0.024, 0.006, 0.0222, BRASS, 'brass', 0, 7),
  ]);
  root.add(mesh(frame), slide, mag);
  const muzzle = point(0, 0.0618, -0.122), eject = point(0.016, 0.07, -0.026);
  root.add(muzzle, eject);
  return { root, parts: { slide, mag }, ...hands(root, 'r9'), muzzle, eject };
}
/** Alça e massa: o topo das duas fica na altura y1, que é a linha de mira. dots: cor dos três pontos (null = sem). */
function irons(fr, ff, y0, y1, w, dots, fy0 = y0) {
  const gap = 0.0074, t = (w - gap) / 2, wing = [[fr - 0.0045, y0 - 0.002], [fr + 0.006, y0 - 0.002], [fr + 0.002, y1], [fr - 0.0045, y1]], my = y1 - 0.0024;
  return [
    block(wing, t, BLACK, 'metal', 0, [(w - t) / 2, 0, 0]), block(wing, t, BLACK, 'metal', 0, [-(w - t) / 2, 0, 0]),
    slab(fr - 0.0045, fr + 0.005, y0 - 0.002, y0 + 0.0022, gap, BLACK, 'metal'),
    ...(dots ? [dot(gap / 2 + 0.0026, my, fr - 0.0047, 0.0013, dots, 'polymer'), dot(-gap / 2 - 0.0026, my, fr - 0.0047, 0.0013, dots, 'polymer')] : []),
    block([[ff - 0.005, fy0 - 0.002], [ff + 0.007, fy0 - 0.002], [ff + 0.002, y1], [ff - 0.004, y1]], 0.0034, BLACK, 'metal', 0),
    ...(dots ? [dot(0, my, ff - 0.0053, 0.0013, dots, 'polymer')] : []),
  ];
}

/* ---------- Glock, USP e Five-Seven: mesma mecânica da R9, contornos próprios ---------- */
const HOLD = { go: 0.032, back: 0.07, axis: [0, -0.985, 0.17] };
const GL = { ...HOLD, go: 0.028, back: 0.06, travel: 0.034 };
const US = { ...HOLD, travel: 0.036 };
const FS = { ...HOLD, go: 0.03, back: 0.066, travel: 0.036 };
/** Pente reto ou bifilar: corpo de aço, fundo de polímero e o cartucho de cima. */
const magBody = (w, f, depth, base, round) => mesh([
  block([[f - depth, 0.02], [f, 0.02], [f - 0.012, -0.066], [f - depth - 0.01, -0.066]], w, STEELD, 'steel', 0.001),
  block([[f - depth - 0.02, -0.067], [f - 0.006, -0.069], [f - 0.005, base], [f - depth - 0.02, base + 0.0005]], w + 0.009, POLY, 'polymer', 0.002),
  tube(round, f - depth * 0.85, f - 0.003, 0.0222, BRASS, 'brass', 0, 7),
]);
/** Monta frame + ferrolho + pente. slideParts já no lugar; axis = altura do cano. */
function autoModel(frame, slideParts, mag, id, muzzleF, axis, ejectAt) {
  const root = new THREE.Group(), slide = mesh(slideParts);
  root.add(mesh(frame), slide, mag);
  const muzzle = point(0, axis, -muzzleF), eject = point(...ejectAt);
  root.add(muzzle, eject);
  return { root, parts: { slide, mag }, ...hands(root, id), muzzle, eject };
}
function buildGlock() {
  const tex = [[-0.034, 0.008], [0.004, 0.008], [-0.004, -0.024], [-0.012, -0.054], [-0.042, -0.054], [-0.0385, -0.022]], T = 0x3a3e43;
  const frame = [
    // armação quadrada de polímero, guarda-mato reto e trilho
    block([[-0.046, 0.0455], [-0.049, 0.039], [-0.042, 0.032], [-0.0345, 0.022], [-0.0385, 0.0], [-0.0425, -0.022], [-0.0485, -0.057], [-0.048, -0.067], [-0.007, -0.069], [-0.0035, -0.05], [0.003, -0.036], [0.0015, -0.028], [0.0085, -0.012], [0.0065, -0.004], [0.0165, 0.014], [0.0215, 0.0255], [0.03, 0.0295], [0.112, 0.0295], [0.114, 0.033], [0.114, 0.0455]], 0.0265, POLY, 'polymer', 0.0024),
    ...hatch(tex, 0.01331, 0.3, 0.0052, 0.0016, T, 'polymer'),
    band([[0.0165, 0.012], [0.0215, 0.0015], [0.03, -0.0015], [0.058, -0.0015], [0.064, 0.0], [0.0655, 0.006], [0.0635, 0.016], [0.0635, 0.031]], 0.0042, 0.0115, POLY, 'polymer'),
    trigger(0.034, 0.031, BLACK, 'polymer'), slab(0.036, 0.0385, 0.012, 0.028, 0.0024, T, 'polymer'), // gatilho com a lâmina de segurança
    slab(0.07, 0.112, 0.0262, 0.0302, 0.0205, POLY, 'polymer', 0, 0.001), panel([[0.09, 0.0262], [0.0945, 0.0262], [0.0945, 0.0302], [0.09, 0.0302]], 0.0103, GROOVE, 'polymer'),
    block([[0.0, 0.0375], [0.017, 0.0365], [0.019, 0.0405], [0.002, 0.042]], 0.003, STEELD, 'metal', 0, [-0.0138, 0, 0]), block([[0.046, 0.0365], [0.054, 0.0365], [0.054, 0.0415], [0.046, 0.0415]], 0.0024, STEELD, 'metal', 0, [-0.0138, 0, 0]),
    pin(0.0165, 0.02, 0.0034, 0.0292, BLACK, 'polymer'), ...[[0.026, 0.0345], [-0.029, 0.03], [0.033, 0.0405]].map(([f, y]) => disc(f, y, 0.0016, 0.01336, GROOVE, 'polymer', 6)),
    tube(0.0066, 0.09, 0.1155, 0.0615, STEELD, 'steel', 0, 12), tube(0.0044, 0.115, 0.1158, 0.0615, BLACK, 'rubber', 0, 8), tube(0.0034, 0.1, 0.1155, 0.0505, BLACK, 'polymer', 0, 6),
  ];
  const s = [
    section(mirror([[0.0136, 0.0462], [0.0136, 0.0728], [0.0112, 0.0758]]), -0.046, 0.113, 0x25282c, 'metal', 0.0012), // ferrolho: um tijolo
    slab(0.01, 0.042, 0.064, 0.0762, 0.0188, STEELD, 'steel', 0.0036), slab(0.0068, 0.0102, 0.064, 0.0761, 0.0186, BLACK, 'rubber', 0.0038), panel([[0.0068, 0.0615], [0.0425, 0.0615], [0.0425, 0.066], [0.0068, 0.066]], 0.01365, BLACK, 'rubber', 1),
    slab(-0.0467, -0.0455, 0.048, 0.072, 0.0205, BLACK, 'polymer'), panel([[-0.0445, 0.0474], [0.112, 0.0474], [0.112, 0.0482], [-0.0445, 0.0482]], 0.01365, EDGE, 'metal'), slab(0.112, 0.113, 0.0545, 0.0685, 0.0165, BLACK, 'rubber'),
    ...serrations(-0.0415, 7, 0.0046, 0.049, 0.0712, 0.01365, 0, GROOVE, EDGE, 'metal'),
    ...irons(-0.037, 0.103, 0.0757, 0.0832, 0.021, DOT),
  ];
  return autoModel(frame, s, magBody(0.0195, 0.006, 0.036, -0.077, 0.0044), 'glock', 0.119, 0.0615, [0.016, 0.07, -0.026]);
}
function buildUSP() {
  const tex = [[-0.034, 0.008], [0.008, 0.008], [0.0, -0.024], [-0.007, -0.056], [-0.043, -0.056], [-0.039, -0.022]], S = 0x34393f, CAN = 0x1b1d20;
  const frame = [
    block([[-0.047, 0.0465], [-0.054, 0.0425], [-0.05, 0.036], [-0.036, 0.027], [-0.0345, 0.012], [-0.0415, -0.022], [-0.0465, -0.058], [-0.046, -0.068], [-0.004, -0.07], [0.001, -0.048], [0.0105, -0.012], [0.0195, 0.014], [0.0225, 0.0255], [0.03, 0.03], [0.074, 0.03], [0.08, 0.0265], [0.118, 0.0275], [0.122, 0.032], [0.122, 0.0465]], 0.0262, POLY, 'polymer', 0.0024),
    ...hatch(tex, 0.01316, 0.72, 0.0056, 0.0013, GROOVE, 'polymer'), ...hatch(tex, 0.01318, -0.72, 0.0056, 0.0013, GROOVE, 'polymer'),
    band([[0.0185, 0.012], [0.0235, -0.0005], [0.031, -0.003], [0.062, -0.003], [0.0705, -0.0005], [0.073, 0.012], [0.071, 0.031]], 0.0044, 0.0122, POLY, 'polymer'), // guarda-mato grande, para luva
    trigger(0.038, 0.031, BLACK, 'metal'), panel([[0.084, 0.031], [0.116, 0.032], [0.116, 0.0355], [0.084, 0.0345]], 0.01316, GROOVE, 'polymer'),
    block([[-0.03, 0.0375], [-0.012, 0.0365], [-0.01, 0.0405], [-0.022, 0.0445], [-0.03, 0.0435]], 0.0036, STEELD, 'metal', 0.0006, [-0.0138, 0, 0]), block([[0.012, 0.0385], [0.044, 0.038], [0.045, 0.0425], [0.014, 0.0435]], 0.003, STEELD, 'metal', 0, [-0.0138, 0, 0]),
    block([[-0.041, 0.041], [-0.036, 0.052], [-0.049, 0.0655], [-0.0565, 0.066], [-0.056, 0.062], [-0.05, 0.057], [-0.048, 0.043]], 0.008, STEELD, 'steel', 0), // cão aparente
    disc(0.03, 0.0345, 0.0017, 0.0132, STEELD, 'metal', 6), disc(-0.023, 0.0145, 0.002, 0.0133, STEELD, 'metal', 6),
    // cano com rosca e silenciador curto
    tube(0.0066, 0.09, 0.132, 0.0622, STEEL, 'steel', 0, 12), tube(0.0034, 0.1, 0.1235, 0.0508, STEELD, 'metal', 0, 6),
    turn([[0.1262, 0.0066], [0.1264, 0.0125], [0.128, 0.0142], [0.136, 0.0142], [0.137, 0.0134], [0.14, 0.0134], [0.141, 0.0142], [0.2085, 0.0142], [0.2105, 0.0126], [0.211, 0.0055], [0.2, 0.0052]], CAN, [0, 0.0622, 0], undefined, 16, 'metal'), slab(0.158, 0.186, 0.061, 0.0634, 0.0288, 0x8f9498, 'paint'),
  ];
  const s = [
    section(mirror([[0.0136, 0.0472], [0.0136, 0.0625], [0.0112, 0.0665], [0.0102, 0.0748], [0.008, 0.077]]), -0.046, 0.124, S, 'metal', 0.0014), // degrau ao longo do ferrolho
    slab(0.012, 0.044, 0.0655, 0.0774, 0.018, STEELD, 'steel', 0.0034), slab(0.0085, 0.0122, 0.0655, 0.0773, 0.0178, BLACK, 'rubber', 0.0036), panel([[0.0085, 0.0565], [0.0445, 0.0565], [0.0445, 0.0628], [0.0085, 0.0628]], 0.01365, BLACK, 'rubber', 1),
    panel([[-0.0445, 0.0484], [0.123, 0.0484], [0.123, 0.0491], [-0.0445, 0.0491]], 0.01365, EDGE, 'metal'), slab(0.123, 0.124, 0.054, 0.0695, 0.0155, BLACK, 'rubber'),
    ...serrations(-0.0415, 7, 0.0045, 0.0505, 0.0618, 0.01365, 0.002, GROOVE, EDGE, 'metal'),
    ...irons(-0.036, 0.114, 0.0768, 0.0862, 0.0195, DOT),
  ];
  return autoModel(frame, s, magBody(0.018, 0.0095, 0.038, -0.0785, 0.0048), 'usp', 0.214, 0.0622, [0.016, 0.07, -0.028]);
}
function buildFiveSeven() {
  const T = 0x57503d, D = 0x2b2f33, tex = [[-0.036, 0.008], [0.013, 0.008], [0.004, -0.024], [-0.003, -0.054], [-0.046, -0.054], [-0.042, -0.022]], cut = 0x3e392b;
  const frame = [
    // armação areia, comprida, com punho fundo e guarda-mato largo
    block([[-0.05, 0.046], [-0.058, 0.041], [-0.052, 0.034], [-0.0385, 0.026], [-0.037, 0.012], [-0.044, -0.022], [-0.05, -0.057], [-0.05, -0.067], [-0.001, -0.069], [0.005, -0.046], [0.0145, -0.012], [0.0235, 0.014], [0.026, 0.024], [0.034, 0.029], [0.13, 0.0295], [0.136, 0.034], [0.136, 0.046]], 0.0262, T, 'polymer', 0.0032),
    ...hatch(tex, 0.01316, 0.15, 0.0062, 0.0018, cut, 'polymer'),
    band([[0.0225, 0.012], [0.0275, -0.0005], [0.036, -0.0035], [0.064, -0.0035], [0.0745, 0.0], [0.0775, 0.012], [0.076, 0.03]], 0.0044, 0.012, T, 'polymer'),
    trigger(0.041, 0.031, BLACK, 'polymer'), slab(0.084, 0.128, 0.0258, 0.0302, 0.0195, T, 'polymer', 0, 0.001), ...[0.094, 0.106, 0.118].map((f) => panel([[f, 0.0258], [f + 0.004, 0.0258], [f + 0.004, 0.0302], [f, 0.0302]], 0.0099, GROOVE, 'polymer')),
    block([[0.004, 0.0365], [0.026, 0.036], [0.028, 0.0405], [0.006, 0.0415]], 0.0034, D, 'polymer', 0.0006, [-0.0138, 0, 0]), block([[0.05, 0.0355], [0.062, 0.0355], [0.062, 0.0415], [0.05, 0.0415]], 0.0034, D, 'polymer', 0, [-0.0138, 0, 0]),
    pin(0.022, 0.02, 0.0036, 0.029, D, 'polymer'), disc(0.036, 0.0345, 0.0017, 0.0132, cut, 'polymer', 6),
    tube(0.0056, 0.11, 0.1425, 0.0608, STEELD, 'steel', 0, 12), tube(0.0032, 0.142, 0.1428, 0.0608, BLACK, 'rubber', 0, 8),
  ];
  const s = [
    section(mirror([[0.0126, 0.0466], [0.0134, 0.05], [0.0134, 0.0615], [0.0118, 0.0688], [0.0082, 0.0738], [0.0042, 0.0755]]), -0.052, 0.138, D, 'polymer', 0.0022), // ferrolho comprido, arredondado, coberto de polímero
    slab(0.016, 0.052, 0.064, 0.0752, 0.017, STEELD, 'steel', 0.0036), slab(0.0128, 0.0162, 0.064, 0.0751, 0.0168, BLACK, 'rubber', 0.0038), panel([[0.0128, 0.0565], [0.0525, 0.0565], [0.0525, 0.0615], [0.0128, 0.0615]], 0.0135, BLACK, 'rubber', 1),
    panel([[0.062, 0.052], [0.132, 0.052], [0.128, 0.0595], [0.062, 0.0595]], 0.0135, 0x363b40, 'polymer'), panel([[-0.05, 0.0476], [0.1365, 0.0476], [0.1365, 0.0484], [-0.05, 0.0484]], 0.0131, EDGE, 'polymer'),
    slab(0.1372, 0.1382, 0.0535, 0.0675, 0.0155, BLACK, 'rubber'),
    ...serrations(-0.047, 6, 0.0056, 0.0505, 0.0612, 0.0135, 0.0045, GROOVE, EDGE, 'polymer'),
    ...irons(-0.042, 0.126, 0.0752, 0.0832, 0.0195, DOT),
  ];
  return autoModel(frame, s, magBody(0.0185, 0.0125, 0.044, -0.077, 0.0038), 'fiveseven', 0.146, 0.0608, [0.016, 0.069, -0.034]);
}

/* ---------- Desert Eagle ---------- */
const DE = {
  go: 0.045, back: 0.12, travel: 0.046, axis: [0, -0.985, 0.17], 
};
function buildDeagle() {
  const root = new THREE.Group(), grip = [[-0.036, 0.012], [0.014, 0.012], [0.005, -0.022], [-0.003, -0.059], [-0.044, -0.059], [-0.039, -0.022]], dark = 0x434a54, mid = 0x798aa1;
  const frame = [
    block([[-0.054, 0.0505], [-0.0605, 0.044], [-0.054, 0.037], [-0.04, 0.026], [-0.038, 0.012], [-0.045, -0.025], [-0.051, -0.062], [-0.05, -0.072], [0.002, -0.074], [0.008, -0.048], [0.017, -0.012], [0.026, 0.014], [0.029, 0.0235], [0.036, 0.028], [0.138, 0.0285], [0.1465, 0.036], [0.1465, 0.0505]], 0.029, mid, 'steel', 0.0025),
    block([[-0.0415, 0.021], [0.021, 0.021], [0.0095, -0.02], [0.0015, -0.066], [-0.0535, -0.066], [-0.0475, -0.022]], 0.0355, BLACK, 'rubber', 0.0045),
    ...hatch(grip, 0.01783, 0.75, 0.0068, 0.0015, 0x34363a, 'rubber'), ...hatch(grip, 0.01785, -0.75, 0.0068, 0.0015, 0x34363a, 'rubber'),
    disc(-0.012, 0.0155, 0.003, 0.0179, STEELD, 'steel'), disc(-0.025, -0.0605, 0.003, 0.0179, STEELD, 'steel'),
    band([[0.0245, 0.01], [0.0285, -0.0015], [0.037, -0.005], [0.071, -0.0055], [0.078, -0.007], [0.0785, 0.004], [0.075, 0.014], [0.0755, 0.03]], 0.0046, 0.0125, mid, 'steel'),
    trigger(0.043, 0.031, dark, 'steel'),
    // cano fixo: nariz triangular, fita com ranhuras
    section(mirror([[0.0155, 0.0475], [0.0165, 0.052], [0.0165, 0.0705], [0.0078, 0.0885], [0.006, 0.0905]]), 0.1485, 0.196, STEEL, 'steel', 0.0022, 0.97),
    section(mirror([[0.0162, 0.0665], [0.0162, 0.071], [0.0078, 0.0882], [0.006, 0.0902]]), 0.0385, 0.15, STEEL, 'steel', 0.0015, 0.97),
    turn([[0.1961, 0.0098], [0.1968, 0.0092], [0.1968, 0.0066]], dark, [0, 0.0705, 0], undefined, 14, 'steel'), turn([[0.1964, 0.0067], [0.1964, 0]], BLACK, [0, 0.0705, 0], undefined, 12, 'rubber'),
    turn([[-0.02, 0], [-0.02, 0.0085], [0.045, 0.0085]], dark, [0, 0.0705, 0], undefined, 8, 'steel'),
    // cão, retém do ferrolho, trava de desmontagem e pinos
    block([[-0.05, 0.043], [-0.044, 0.056], [-0.058, 0.07], [-0.0665, 0.0705], [-0.0665, 0.0665], [-0.06, 0.062], [-0.057, 0.044]], 0.0085, dark, 'steel', 0),
    block([[0.0, 0.0395], [0.034, 0.039], [0.036, 0.0435], [0.012, 0.0455], [0.0, 0.0455]], 0.0036, dark, 'steel', 0.0006, [-0.0153, 0, 0]),
    pin(0.066, 0.0395, 0.0048, 0.0318, dark, 'steel', 0, 10), pin(0.024, 0.0215, 0.0034, 0.0322, dark, 'steel'), disc(0.04, 0.036, 0.0016, 0.0146, dark, 'steel'),
    panel([[0.082, 0.0352], [0.138, 0.0352], [0.14, 0.0365], [0.082, 0.0365]], 0.01455, dark, 'steel'),
  ];
  for (let i = 0; i < 9; i++) frame.push(slab(0.062 + i * 0.0125, 0.0695 + i * 0.0125, 0.0895, 0.0922, 0.0105, STEEL, 'steel'));
  frame.push(slab(0.06, 0.17, 0.0898, 0.0906, 0.0098, dark, 'steel'));
  const s = [
    section(mirror([[0.0172, 0.0512], [0.0172, 0.0725], [0.0088, 0.089], [0.0068, 0.0915]]), -0.062, 0.037, STEEL, 'steel', 0.0018, 0.97),
    section(mirror([[0.0172, 0.0512], [0.0172, 0.0662]]), 0.034, 0.1475, STEEL, 'steel'),
    panel([[-0.012, 0.0655], [0.0365, 0.0655], [0.0365, 0.0722], [-0.012, 0.0722]], 0.01725, BLACK, 'rubber', 1), // janela de ejeção
    facets([[0.0174, 0.0724, 0.012], [0.0174, 0.0724, -0.0365], [0.0092, 0.0885, -0.0365], [0.0174, 0.0724, 0.012], [0.0092, 0.0885, -0.0365], [0.0092, 0.0885, 0.012]], dark, 'steel'),
    // alavancas da trava nos dois lados e fundo com o rebaixo do cão
    block([[-0.05, 0.0555], [-0.043, 0.054], [-0.034, 0.0565], [-0.024, 0.0555], [-0.024, 0.0595], [-0.036, 0.062], [-0.044, 0.064], [-0.05, 0.0615]], 0.0382, dark, 'steel', 0.0008),
    slab(-0.0626, -0.061, 0.053, 0.0735, 0.0115, BLACK, 'rubber'),
    panel([[-0.06, 0.0525], [0.146, 0.0525], [0.146, 0.0532], [-0.06, 0.0532]], 0.01725, dark, 'steel'),
    ...serrations(-0.0585, 7, 0.0052, 0.0655, 0.0718, 0.01725, 0, dark, 0xe0e4e6, 'steel'),
  ];
  const ir = irons(-0.05, 0.184, 0.0915, 0.1, 0.022, null);
  s.push(...ir.slice(0, 3)); frame.push(...ir.slice(3));
  const slide = mesh(s);
  const mag = mesh([
    block([[-0.034, 0.02], [0.012, 0.02], [-0.001, -0.07], [-0.045, -0.07]], 0.02, STEELD, 'steel', 0.001),
    block([[-0.0555, -0.073], [0.006, -0.075], [0.0075, -0.083], [-0.0555, -0.0825]], 0.0325, BLACK, 'rubber', 0.002),
    ...[0, 1, 2].map((i) => disc(-0.021 - i * 0.006, -0.01 - i * 0.018, 0.0026, 0.0101, BLACK, 'rubber')),
    tube(0.0058, -0.028, 0.004, 0.0225, BRASS, 'brass', 0, 7), tube(0.003, 0.004, 0.012, 0.0225, 0xa8643c, 'brass', 0, 7, 0.0056),
  ]);
  const gun = new THREE.Group(); gun.add(mesh(frame), slide, mag); root.add(gun); // gun: tudo menos as mãos, para girar no dedo ao sacar
  const muzzle = point(0, 0.0705, -0.2), eject = point(0.018, 0.078, -0.028);
  root.add(muzzle, eject);
  return { root, parts: { slide, mag, gun }, ...hands(root, 'deagle'), muzzle, eject };
}

/* ---------- Python ---------- */
const PY = {
  pivot: [-0.004, 0.026], cyl: 0.0505, // dobradiça e centro do tambor
};
const CHAMBER = 0.0128, TURN = Math.PI / 3;
function roundsMesh() { // seis cartuchos com aro e espoleta, base em f = 0
  const p = [];
  for (let i = 0; i < 6; i++) {
    const a = i * TURN + Math.PI / 2, x = Math.cos(a) * CHAMBER, y = Math.sin(a) * CHAMBER;
    p.push(turn([[0, 0], [0, 0.0056], [0.0305, 0.0046], [0.036, 0]], BRASS, [x, y, 0], undefined, 5, 'brass'), dot(x, y, -0.0002, 0.0019, 0x8d7a58, 'brass', 5));
  }
  return p;
}
function buildPython() {
  const root = new THREE.Group(), blue = 0x293039, deep = 0x161b22, shine = 0x73859d, wood = 0x573927, cut = 0x2c1a10;
  const f0 = 0.05, f1 = 0.19, by = 0.0633; // cano
  const grip = [[-0.03, 0.006], [0.0, 0.006], [-0.004, -0.022], [-0.006, -0.05], [-0.042, -0.05], [-0.0325, -0.02]];
  const frame = [
    block([[-0.0285, 0.04], [-0.031, 0.026], [-0.022, 0.0125], [0.036, 0.0115], [0.055, 0.0225], [0.0575, 0.034], [0.006, 0.0305], [0.0035, 0.07], [-0.008, 0.0735], [-0.0165, 0.068], [-0.0215, 0.057]], 0.0195, blue, 'metal', 0.0022), // caixa
    turn([[-0.0045, 0], [-0.0045, 0.016], [0.0042, 0.0205]], blue, [0, PY.cyl, 0], undefined, 12, 'metal'), // escudo atrás do tambor
    block([[-0.0145, 0.071], [0.058, 0.071], [0.058, 0.079], [-0.0085, 0.079]], 0.0135, blue, 'metal', 0.0012), // ponte
    block([[0.0475, 0.022], [0.06, 0.03], [0.0615, 0.079], [0.0475, 0.079]], 0.0185, blue, 'metal', 0.0018),
    band([[0.004, 0.006], [0.0095, -0.006], [0.024, -0.0135], [0.043, -0.0105], [0.0515, 0.003], [0.0525, 0.02]], 0.0036, 0.0085, blue, 'metal'),
    trigger(0.021, 0.0165, shine, 'steel'),
    // coronha de nogueira zigrinada, com medalhão e parafuso
    block([[-0.0285, 0.0365], [-0.036, 0.0235], [-0.0335, 0.008], [-0.0365, -0.018], [-0.046, -0.047], [-0.054, -0.069], [-0.0505, -0.078], [-0.012, -0.084], [-0.0025, -0.079], [0.002, -0.056], [0.0, -0.028], [0.005, -0.012], [0.0125, 0.003], [0.0105, 0.0125], [-0.004, 0.02], [-0.0135, 0.034]], 0.0295, wood, 'wood', 0.005),
    ...hatch(grip, 0.01483, 0.95, 0.0064, 0.0014, cut, 'wood'), ...hatch(grip, 0.01485, -0.5, 0.0064, 0.0014, cut, 'wood'),
    disc(-0.0115, 0.0135, 0.0036, 0.0149, BRASS, 'brass', 10), disc(-0.026, -0.0605, 0.0026, 0.0149, STEELD, 'steel'),
    // cano, lastro inteiriço com o rasgo da vareta e fita ventilada
    turn([[f0 + 0.01, 0.0098], [f1 - 0.0012, 0.0098], [f1, 0.0086], [f1, 0.0062]], blue, [0, by, 0], undefined, 12, 'metal'),
    section(mirror([[0.0045, 0.0385], [0.0078, 0.0425], [0.0088, 0.0595]]), 0.06, f1 - 0.0025, blue, 'metal', 0),
    panel([[0.064, 0.0435], [0.108, 0.0435], [0.111, 0.0465], [0.108, 0.0495], [0.064, 0.0495]], 0.00845, deep, 'rubber'),
    turn([[f1 - 0.0006, 0.0063], [f1 - 0.0006, 0]], BLACK, [0, by, 0], undefined, 10, 'rubber'),
    slab(0.056, f1 - 0.003, 0.0792, 0.0833, 0.0078, blue, 'metal'),
    // trava do tambor e parafusos da placa lateral
    block([[-0.015, 0.0425], [-0.0015, 0.0425], [-0.0015, 0.0515], [-0.015, 0.0515]], 0.0052, deep, 'metal', 0.0012, [-0.0108, 0, 0]),
    disc(-0.0165, 0.049, 0.002, 0.00985, shine, 'steel', 7), disc(0.03, 0.019, 0.0022, 0.00985, shine, 'steel', 7),
  ];
  for (let i = 0; i < 4; i++) frame.push(slab(0.0615 + i * 0.038, 0.0715 + i * 0.038, 0.0715, 0.0798, 0.0058, blue, 'metal'));
  frame.push(...irons(-0.006, f1 - 0.012, 0.0795, 0.0905, 0.0195, null, 0.083));
  frame.push(block([[f1 - 0.034, 0.083], [f1 - 0.0165, 0.083], [f1 - 0.0165, 0.0885]], 0.0033, 0xa5321f, 'polymer', 0)); // rampa vermelha da massa

  // Suporte: gira na dobradiça. Dentro dele, o tambor gira no próprio eixo.
  const crane = new THREE.Group(), drum = new THREE.Group();
  crane.position.set(PY.pivot[0], PY.pivot[1], 0);
  drum.position.set(-PY.pivot[0], PY.cyl - PY.pivot[1], 0);
  const flute = [], stops = [], R = 0.0212;
  for (let i = 0; i < 6; i++) { // canais entre as câmaras, abertos para a frente
    const a = i * TURN + Math.PI / 2;
    for (const [o, r] of [[-0.27, R], [0.27, R], [0.42, 0.0181], [0.627, 0.0181]]) flute.push([Math.cos(a + o) * r, Math.sin(a + o) * r]);
    stops.push(piece(new THREE.PlaneGeometry(0.0032, 0.0052).rotateX(-Math.PI / 2), BLACK, [Math.cos(a) * (R + 0.0001), Math.sin(a) * (R + 0.0001), -0.0125], [0, 0, a - Math.PI / 2], undefined, 'rubber'));
  }
  const drumMesh = mesh([
    section(flute, 0.0175, 0.0455, blue, 'metal', 0),
    turn([[0.0076, R], [0.0177, R], [0.0177, 0.0175]], blue, undefined, undefined, 16, 'metal'), turn([[0.0062, 0], [0.0062, 0.0202], [0.0076, R]], shine, undefined, undefined, 16, 'steel'), ...stops,
  ]);
  const rounds = mesh(roundsMesh());
  rounds.position.z = -0.0055;
  const loader = mesh([turn([[-0.014, 0.0068], [-0.014, 0.0165], [-0.004, 0.0165]], BLACK, undefined, undefined, 10, 'polymer'), turn([[-0.03, 0], [-0.03, 0.0085], [-0.025, 0.0085], [-0.023, 0.0068], [-0.014, 0.0068]], STEELD, undefined, undefined, 8, 'steel')]);
  loader.visible = false;
  drum.add(drumMesh, rounds, loader);
  const yoke = mesh([slab(0.0455, 0.049, -0.004, 0.03, 0.011, blue, 'metal', 0.002), turn([[0.049, 0.0028], [0.103, 0.0028], [0.103, 0]], STEELD, [-PY.pivot[0], PY.cyl - PY.pivot[1] - 0.004, 0], undefined, 6, 'steel')]);
  crane.add(drum, yoke);

  const hammer = mesh([block([[-0.004, -0.004], [0.007, -0.002], [0.007, 0.015], [0.002, 0.0185], [-0.008, 0.0185], [-0.0175, 0.0215], [-0.0185, 0.018], [-0.01, 0.0135], [-0.005, 0.008]], 0.0078, shine, 'steel', 0),
    ...[0, 1].map((i) => slab(-0.016 + i * 0.0034, -0.0145 + i * 0.0034, 0.0203 - i * 0.001, 0.0216 - i * 0.001, 0.0084, deep, 'steel'))]);
  hammer.position.set(0, 0.056, 0.017);
  const muzzle = point(0, by, -(f1 + 0.004)), gun = new THREE.Group(); // gun: tudo menos as mãos, para girar no dedo ao sacar
  gun.add(mesh(frame), crane, hammer, muzzle); root.add(gun);
  return { root, parts: { crane, drum, rounds, loader, hammer, gun }, ...hands(root, 'python'), muzzle, eject: null };
}
const OPEN = 1.42; // giro do suporte aberto
const spin = (rows) => rows.map(([t, x, y, z]) => [t, x * Math.cos(OPEN) + y * Math.sin(OPEN), -x * Math.sin(OPEN) + y * Math.cos(OPEN), z]);
// Mão esquerda na recarga do revólver: polegar no extrator, ponta dos dedos no carregador rápido e palma no tambor.
const POKE = [0.05, 0.9, 1.2, 0.6, 0, 1, 1.3, 0.65, -0.03, 1, 1.3, 0.65, -0.08, 1, 1.25, 0.6, 0.35, 0.35, 0.7, 0.1, 0.1], HOLDER = [0.06, 0.75, 0.75, 0.4, 0, 0.8, 0.8, 0.45, -0.05, 0.85, 0.85, 0.45, -0.12, 0.9, 0.9, 0.45, 0.6, 0.7, 0.9, 0.3, 0.3], FLAT = [0.05, 0.25, 0.3, 0.2, 0, 0.28, 0.32, 0.2, -0.04, 0.3, 0.35, 0.2, -0.1, 0.35, 0.4, 0.25, 0.7, 0.3, 0.7, 0.15, 0.2];
const PR = (() => {
  const { magout: a, magin: b, bolt: c } = CONFIG.weapons.python.phases, h = GRIPS.python.L, hr = h.slice(3), free = ajar(h).slice(3);
  const L = (t, x, y, z, r) => [t, x, y, z, ...r];
  const KX = -0.068, KY = 0.008, KZ = 0.026, push = [0.1, -0.5, 0.2, ...POKE], load = [0.25, -0.35, 0.5, ...HOLDER], shut = [0.15, -0.5, 0.1, ...FLAT];
  return {
    a, b, c,
    gun: [
      [0, ...REST],
      [a * 0.55, -0.035, 0.045, 0, 0.12, -0.05, -0.12],
      [a - 0.03, -0.045, 0.085, 0.0, 0.62, -0.18, -0.1],
      [a + 0.02, -0.045, 0.1, 0.0, 0.8, -0.2, -0.08],   // cano para cima: as cápsulas caem
      [a + 0.1, -0.045, 0.08, 0.0, 0.5, -0.18, -0.1],
      [b - 0.14, -0.05, 0.07, 0.0, -0.18, -0.2, 0.05],  // cano para baixo: entram as novas
      [b, -0.05, 0.062, -0.012, -0.24, -0.2, 0.05],
      [b + 0.08, -0.048, 0.066, 0, -0.1, -0.15, 0.04],
      [c - 0.03, -0.04, 0.05, 0, 0.08, -0.06, 0.2],
      [c + 0.02, -0.034, 0.044, 0, 0.06, -0.04, -0.12],   // tranco do fechamento
      [c + 0.1, -0.02, 0.02, 0, 0.04, -0.02, -0.04],
      [1, ...REST],
    ],
    open: [[a * 0.36, 0], [a * 0.72, 1.05], [a * 0.86, 1], [c - 0.07, 1], [c, 0]],
    hand: [
      L(0, h[0], h[1], h[2], hr), L(a * 0.17, h[0] - 0.04, h[1] - 0.01, h[2], free), L(a * 0.34, -0.03, 0.02, -0.03, push), L(a * 0.72, -0.075, 0.012, -0.035, push),
      L(a, -0.1, -0.02, -0.03, push), L(a + 0.121, KX - 0.16, KY - 0.38, KZ + 0.05, load),
      L(b - 0.13, KX - 0.05, KY - 0.03, KZ + 0.075, load), L(b - 0.05, KX, KY, KZ + 0.034, load), L(b, KX, KY, KZ, load), L(b + 0.012, KX, KY, KZ, load),
      L(b + 0.05, KX - 0.02, KY - 0.006, KZ + 0.02, load), L((b + c) / 2 + 0.02, -0.15, -0.09, 0.05, shut), L(c - 0.07, -0.082, 0.03, -0.022, shut), L(c, -0.038, 0.034, -0.022, shut), L(c + 0.03, -0.036, 0.034, -0.022, shut),
      L(0.96, h[0], h[1], h[2], hr), L(1, h[0], h[1], h[2], hr),
    ],
    // Caminhos [t, x, y, z] no espaço do gatilho, convertidos para o tambor aberto.
    out: spin([[a - 0.045, 0, 0, 0], [a, 0, 0, 0.022], [a + 0.025, 0, -0.012, 0.036], [a + 0.12, 0.01, -0.42, 0.12]]),
    in: spin([[a + 0.121, -0.16, -0.38, 0.05], [b - 0.13, -0.05, -0.03, 0.075], [b - 0.05, 0, 0, 0.034], [b, 0, 0, 0]]),
    away: spin([[b + 0.012, 0, 0, 0], [b + 0.05, -0.02, -0.006, 0.02], [(b + c) / 2 + 0.02, -0.17, -0.36, 0.05]]),
  };
})();
const TWIRL = [[0, 0], [0.12, 0.35], [0.7, 2 * Math.PI + 0.12], [0.82, 2 * Math.PI - 0.05], [1, 2 * Math.PI]]; // ângulo da volta
/** Saque da Python e da Desert Eagle: uma volta rápida no indicador (y, z = o gatilho) e o cabo cai na mão; a esquerda só chega depois. */
function twirl(m, s, out, y, z) {
  const on = s.action === 'equip', turn = on ? key(TWIRL, s.progress, 1) : 0, c = Math.cos(turn), n = Math.sin(turn), g = m.parts.gun;
  g.rotation.x = turn; g.position.set(0, y - (y * c - z * n), z - (y * n + z * c));
  if (!on) return;
  const away = 1 - smooth(0.72, 0.98, s.progress), up = Math.sin(Math.PI * smooth(0.05, 0.9, s.progress));
  m.handL.position.x -= away * 0.12; m.handL.position.y -= away * 0.2; out.py += up * 0.035; out.px -= up * 0.03;
  const free = smooth(0.02, 0.14, s.progress) * (1 - smooth(0.7, 0.86, s.progress)), k = m.handR.userData.curl, keep = [k[0], k[1], k[2], k[3]];
  loosen(m.handR, 0.8 * free); for (let i = 0; i < 4; i++) k[i] = keep[i]; // só o indicador continua fechado, dentro do guarda-mato
}
function posePython(m, s, out) {
  const p = m.parts, t = s.action === 'reload' ? s.progress : -1, age = s.shotAge >= 0 ? s.shotAge : 9;
  // O tambor gira uma câmara por tiro (seis câmaras iguais: voltar a zero é a mesma imagem) e o cão bate e rearma.
  p.drum.rotation.z = TURN * (1 - smooth(0.05, 0.2, age));
  p.hammer.rotation.x = 0.62 * (age < 0.03 ? 0 : smooth(0.05, 0.19, age) * (1 - smooth(0.2, 0.3, age)));
  let open = 0, x = 0, y = 0, z = 0, lx = 0, ly = 0, lz = 0, vis = false;
  if (t >= 0) {
    out.px += key(PR.gun, t, 1); out.py += key(PR.gun, t, 2); out.pz += key(PR.gun, t, 3);
    out.rx += key(PR.gun, t, 4); out.ry += key(PR.gun, t, 5); out.rz += key(PR.gun, t, 6);
    placeHand(m.handL, PR.hand, t);
    open = key(PR.open, t, 1);
    if (t < PR.b) { // as cápsulas saem; as novas vêm presas no carregador rápido
      const rows = t < PR.a + 0.1205 ? PR.out : PR.in;
      x = key(rows, t, 1); y = key(rows, t, 2); z = key(rows, t, 3);
      if (rows === PR.in) { lx = x; ly = y; lz = z; vis = true; }
    } else { lx = key(PR.away, t, 1); ly = key(PR.away, t, 2); lz = key(PR.away, t, 3); vis = t < (PR.b + PR.c) / 2 + 0.02; if (!vis) lx = ly = lz = 0; }
  } else setPose(m.handL, GRIPS.python.L);
  twirl(m, s, out, 0.001, -0.026);
  p.crane.rotation.z = open * OPEN;
  p.crane.position.x = PY.pivot[0] - open * 0.013;
  p.rounds.position.set(x, y, -0.0055 + z);
  p.loader.position.set(lx, ly, -0.0055 + lz);
  p.loader.visible = vis;
}

const RR = autoReload('r9', R9), RD = autoReload('deagle', DE), RG = autoReload('glock', GL), RU = autoReload('usp', US), RF = autoReload('fiveseven', FS);
const HIP = [0.045, 0.075, 0];
export const MODELS = {
  glock: { build: buildGlock, hip: { p: [0.11, -0.13, -0.345], r: HIP }, ads: { p: [0, -0.0832, -0.33], r: [0, 0, 0] }, pose: (m, s, o) => poseAuto(m, s, o, RG, GL) },
  usp: { build: buildUSP, hip: { p: [0.112, -0.133, -0.345], r: HIP }, ads: { p: [0, -0.0862, -0.33], r: [0, 0, 0] }, pose: (m, s, o) => poseAuto(m, s, o, RU, US) },
  fiveseven: { build: buildFiveSeven, hip: { p: [0.112, -0.131, -0.35], r: HIP }, ads: { p: [0, -0.0832, -0.335], r: [0, 0, 0] }, pose: (m, s, o) => poseAuto(m, s, o, RF, FS) },
  r9: { build: buildR9, hip: { p: [0.11, -0.13, -0.345], r: HIP }, ads: { p: [0, -0.0835, -0.33], r: [0, 0, 0] }, pose: (m, s, o) => poseAuto(m, s, o, RR, R9) },
  deagle: { build: buildDeagle, hip: { p: [0.115, -0.145, -0.36], r: HIP }, ads: { p: [0, -0.1, -0.345], r: [0, 0, 0] }, pose: (m, s, o) => { poseAuto(m, s, o, RD, DE); twirl(m, s, o, 0.008, -0.05); } },
  python: { build: buildPython, hip: { p: [0.115, -0.138, -0.35], r: HIP }, ads: { p: [0, -0.0905, -0.34], r: [0, 0, 0] }, pose: posePython },
};
