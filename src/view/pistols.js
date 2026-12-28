// Pistolas em primeira pessoa: R9, Desert Eagle e Python. Nos perfis, f = para a frente (-Z); metros; origem no punho.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { PALETTE } from '../look.js';
import { buildHand } from './hands.js';
import { piece, cyl, prism, mesh, point, key, place, smooth, clamp01, lerp } from './util.js';

/* ---------- peças ---------- */
/** Bloco. Detalhes finos (chanfro < 0,9 mm) saem sem chanfro: 12 triângulos em vez de 28. */
const slab = (f0, f1, y0, y1, w, color, x = 0, bevel = 0.002) => prism([[f0, y0], [f1, y0], [f1, y1], [f0, y1]], w, color, [x, 0, 0], undefined, bevel < 0.0009 ? 0 : bevel);
const tube = (r, f0, f1, y, color, x = 0, seg = 10, r2 = r) => cyl(r, r2, f1 - f0, color, [x, y, -(f0 + f1) / 2], undefined, seg);
/** Seção [x,y] esticada de f0 a f1. */
function section(pts, f0, f1, color, b = 0.002) {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: f1 - f0 - 2 * b, steps: 1, bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 });
  g.translate(0, 0, b - f1);
  return piece(g, color);
}
const mirror = (half) => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
const guard = (f0, f1, y0, y1, color, w = 0.011) => [ // guarda-mato em três barras
  prism([[f0, y0], [f1 - 0.006, y0], [f1 + 0.002, y0 + 0.008], [f1 - 0.004, y0 + 0.009], [f1 - 0.009, y0 + 0.005], [f0, y0 + 0.005]], w, color, undefined, undefined, 0),
  prism([[f1 - 0.004, y0 + 0.006], [f1 + 0.002, y0 + 0.006], [f1 + 0.001, y1], [f1 - 0.005, y1]], w, color, undefined, undefined, 0),
];
const trigger = (f, y, color) => prism([[f, y], [f + 0.006, y], [f + 0.005, y - 0.012], [f + 0.009, y - 0.02], [f + 0.004, y - 0.02], [f, y - 0.011]], 0.006, color, undefined, undefined, 0);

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
  const hold = g.left, M = g.magHand, SL = g.slideHand;
  const L = (t, p, r) => [t, p[0], p[1], p[2], r[0], r[1], r[2]];
  const onMag = (d, x = 0, y = 0, z = 0) => { const q = at(d, x, y, z); return [q[0] + M[0], q[1] + M[1], q[2] + M[2]]; };
  const mr = M.slice(3), hr = hold.slice(3), sr = SL.slice(3);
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
      L(a * 0.6, [hold[0] - 0.05, hold[1] - 0.05, hold[2] + 0.0], hr),
      L(a + 0.14, onMag(0.33, -0.13, 0, 0.05), mr),
      L(b - 0.17, onMag(0.15, -0.045, 0, 0.02), mr),
      L(b - 0.09, onMag(0.075), mr), L(b - 0.035, onMag(0.05), mr), L(b, onMag(0), mr),
      L(b + 0.04, onMag(0.004), mr),
      L((b + c) / 2 + 0.01, [SL[0] - 0.07, SL[1] - 0.05, SL[2] + 0.01], sr),
      L(c - 0.075, SL, sr),
      L(c - 0.012, [SL[0], SL[1], SL[2] + g.travel], sr),
      L(c + 0.045, [SL[0] - 0.02, SL[1] + 0.004, SL[2] + g.travel + 0.018], sr),
      L(c + 0.13, [hold[0] - 0.05, hold[1] + 0.02, hold[2] + 0.005], hr),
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
    place(m.handL, R.hand, t);
    if (t < R.a + 0.135) { d = key(R.fall, t, 1); rx = d * 1.2; }
    else if (t < R.b) { d = key(R.carry, t, 1); mx = key(R.carry, t, 2); mz = key(R.carry, t, 3); }
    if (t < R.c) sl = Math.max(sl, key(R.rack, t, 1)); else sl = lerp(1, 0, smooth(R.c - 0.004, R.c + 0.028, t));
  } else setHand(m.handL, g.left);
  p.mag.position.set(g.axis[0] * d + mx, g.axis[1] * d, g.axis[2] * d + mz);
  p.mag.rotation.x = rx;
  p.slide.position.z = sl * g.travel;
}
const setHand = (h, a) => { h.position.set(a[0], a[1], a[2]); h.rotation.set(a[3], a[4], a[5]); };
function hands(root, right, left) {
  const handR = buildHand(1), handL = buildHand(-1);
  setHand(handR, right); setHand(handL, left);
  root.add(handR, handL);
  return { handR, handL };
}

/* ---------- R9 ---------- */
const R9 = {
  go: 0.032, back: 0.07, travel: 0.034, axis: [0, -0.985, 0.17],
  right: [-0.004, -0.006, 0.004, 0.16, -0.4, 0], left: [-0.012, -0.02, -0.02, 0.2, -0.35, 0.12],
  magHand: [-0.004, -0.088, 0.016, 0.1, -0.5, 0.1], slideHand: [-0.008, 0.052, 0.046, 1.3, -0.3, 0.15],
};
function buildR9() {
  const root = new THREE.Group(), slate = 0x5d6b82, dark = 0x2d323f, black = 0x1d2029;
  const frame = [
    prism([[-0.04, 0.046], [-0.044, 0.04], [-0.03, 0.028], [-0.044, -0.062], [-0.04, -0.068], [0.004, -0.068], [0.024, 0.02], [0.03, 0.028], [0.108, 0.029], [0.112, 0.034], [0.112, 0.046]], 0.027, slate),
    slab(0.066, 0.106, 0.024, 0.03, 0.018, dark, 0, 0.001), // trilho
    ...guard(0.02, 0.064, 0.0, 0.03, slate),
    prism([[-0.031, 0.02], [0.014, 0.02], [0.0, -0.055], [-0.037, -0.055]], 0.0295, black, undefined, undefined, 0.0015), // talas
    trigger(0.036, 0.03, black),
    tube(0.0075, 0.06, 0.119, 0.0615, 0x8d99ab), // cano
    slab(0.0, 0.026, 0.034, 0.039, 0.0305, black, 0, 0.001),
  ];
  const s = [
    section(mirror([[0.0135, 0.0465], [0.0135, 0.068], [0.0095, 0.0755]]), -0.045, 0.116, dark),
    slab(0.012, 0.04, 0.064, 0.0742, 0.0215, 0xc9a24a, 0.0035, 0.001), // janela de ejeção
    slab(0.115, 0.1172, 0.054, 0.069, 0.014, black, 0, 0.0005),
  ];
  for (let i = 0; i < 5; i++) s.push(slab(-0.039 + i * 0.0065, -0.0363 + i * 0.0065, 0.049, 0.068, 0.0285, 0x4a5265, 0, 0.0004));
  s.push(...irons(-0.036, 0.104, 0.0755, 0.0835, 0.021, black));
  const slide = mesh(s);
  const mag = mesh([
    prism([[-0.03, 0.02], [0.008, 0.02], [-0.004, -0.066], [-0.04, -0.066]], 0.018, 0x98a4b6, undefined, undefined, 0.001),
    slab(-0.046, 0.007, -0.077, -0.068, 0.028, dark, 0, 0.0015),
    slab(-0.024, 0.006, 0.02, 0.025, 0.009, 0xffc02e, 0, 0.001),
  ]);
  root.add(mesh(frame), slide, mag);
  const muzzle = point(0, 0.0615, -0.122), eject = point(0.016, 0.07, -0.026);
  root.add(muzzle, eject);
  return { root, parts: { slide, mag }, ...hands(root, R9.right, R9.left), muzzle, eject };
}
/** Alça e massa: o topo das duas fica na altura y1, que é a linha de mira. */
function irons(fr, ff, y0, y1, w, color, fy0 = y0) {
  const t = (w - 0.0074) / 2;
  return [
    slab(fr - 0.004, fr + 0.004, y0 - 0.002, y1, t, color, (w - t) / 2, 0.0005), slab(fr - 0.004, fr + 0.004, y0 - 0.002, y1, t, color, -(w - t) / 2, 0.0005),
    slab(fr - 0.004, fr + 0.004, y0 - 0.002, y0 + 0.0022, w, color, 0, 0.0005),
    slab(ff - 0.004, ff + 0.004, fy0 - 0.002, y1, 0.0034, color, 0, 0.0003),
    slab(ff - 0.0046, ff - 0.0038, y1 - 0.0034, y1 - 0.0006, 0.0026, 0xfff3d6, 0, 0.0001),
  ].map((q) => { q.ink.fill(0); return q; }); // sem contorno: nada pode engrossar a mira
}

/* ---------- Desert Eagle ---------- */
const DE = {
  go: 0.045, back: 0.12, travel: 0.046, axis: [0, -0.985, 0.17],
  right: [-0.003, -0.008, 0.005, 0.16, -0.4, 0], left: [-0.014, -0.022, -0.022, 0.2, -0.35, 0.12],
  magHand: [-0.004, -0.092, 0.016, 0.1, -0.5, 0.1], slideHand: [-0.01, 0.062, 0.062, 1.3, -0.3, 0.15],
};
function buildDeagle() {
  const root = new THREE.Group(), silver = 0xaab9cc, steel = 0x8493a9, black = 0x23262f;
  const frame = [
    prism([[-0.052, 0.05], [-0.058, 0.04], [-0.036, 0.027], [-0.048, -0.066], [-0.044, -0.073], [0.008, -0.073], [0.028, 0.018], [0.034, 0.026], [0.14, 0.028], [0.146, 0.036], [0.146, 0.05]], 0.031, steel),
    prism([[-0.037, 0.022], [0.021, 0.022], [0.004, -0.064], [-0.044, -0.064]], 0.036, black, undefined, undefined, 0.003),
    ...guard(0.024, 0.076, -0.004, 0.03, steel, 0.013),
    trigger(0.042, 0.03, black),
    // cano fixo, triangular, com trilho no topo
    section(mirror([[0.0165, 0.066], [0.0165, 0.071], [0.0075, 0.0905]]), 0.0375, 0.196, silver),
    section(mirror([[0.0145, 0.047], [0.0145, 0.066]]), 0.146, 0.192, silver),
    tube(0.0088, 0.19, 0.1972, 0.0715, black, 0, 10),
    tube(0.0085, -0.02, 0.055, 0.0705, 0x6d7a90),
    slab(-0.043, -0.03, 0.057, 0.063, 0.038, black, 0, 0.001),
  ];
  for (let i = 0; i < 6; i++) frame.push(slab(0.066 + i * 0.017, 0.074 + i * 0.017, 0.089, 0.0932, 0.0125, steel, 0, 0.0008));
  const s = [
    section(mirror([[0.0175, 0.051], [0.0175, 0.071], [0.0085, 0.0915]]), -0.062, 0.036, silver),
    section(mirror([[0.0175, 0.051], [0.0175, 0.066]]), 0.016, 0.146, silver),
        tube(0.0095, 0.034, 0.0366, 0.0705, black),
  ];
  for (let i = 0; i < 6; i++) s.push(slab(-0.056 + i * 0.0075, -0.0525 + i * 0.0075, 0.054, 0.0705, 0.0368, 0x7e8ba0, 0, 0.0004));
  const ir = irons(-0.05, 0.184, 0.0915, 0.1, 0.022, black);
  s.push(...ir.slice(0, 3)); frame.push(...ir.slice(3));
  const slide = mesh(s);
  const mag = mesh([
    prism([[-0.034, 0.02], [0.012, 0.02], [-0.001, -0.07], [-0.045, -0.07]], 0.02, 0x8d99ab, undefined, undefined, 0.001),
    slab(-0.052, 0.012, -0.083, -0.073, 0.034, black, 0, 0.002),
    slab(-0.028, 0.01, 0.02, 0.027, 0.0115, 0xffc02e, 0, 0.001),
  ]);
  root.add(mesh(frame), slide, mag);
  const muzzle = point(0, 0.0715, -0.2), eject = point(0.018, 0.078, -0.028);
  root.add(muzzle, eject);
  return { root, parts: { slide, mag }, ...hands(root, DE.right, DE.left), muzzle, eject };
}

/* ---------- Python ---------- */
const PY = {
  right: [-0.004, -0.012, 0.006, 0.2, -0.4, 0], left: [-0.013, -0.024, -0.02, 0.2, -0.35, 0.12],
  pivot: [-0.004, 0.026], cyl: 0.0505, // dobradiça e centro do tambor
};
const CHAMBER = 0.0128, TURN = Math.PI / 3;
function roundsMesh() { // seis cartuchos, base em f = 0
  const p = [];
  for (let i = 0; i < 6; i++) {
    const a = i * TURN + Math.PI / 2, x = Math.cos(a) * CHAMBER, y = Math.sin(a) * CHAMBER;
    p.push(cyl(0.0044, 0.0054, 0.032, 0xffc02e, [x, y, -0.0145], undefined, 5));
  }
  return p;
}
function buildPython() {
  const root = new THREE.Group(), blue = 0x3d5288, deep = 0x2c3a63, wood = 0xb4622f, light = 0xd9853f, black = 0x1b1e2b;
  const f0 = 0.05, f1 = 0.19, by = 0.0633; // cano
  const frame = [
    prism([[-0.03, 0.036], [-0.026, 0.014], [0.03, 0.012], [0.05, 0.022], [0.052, 0.034], [0.006, 0.031], [0.003, 0.07], [-0.012, 0.074], [-0.022, 0.06]], 0.02, blue), // caixa e escudo
    prism([[-0.014, 0.0715], [0.056, 0.0715], [0.056, 0.0785], [-0.008, 0.0785]], 0.015, blue, undefined, undefined, 0), // ponte
    prism([[0.047, 0.022], [0.06, 0.03], [0.06, 0.0785], [0.047, 0.0785]], 0.019, blue),
    ...guard(0.0, 0.05, -0.012, 0.02, blue),
    trigger(0.017, 0.018, 0xc7d0de),
    // coronha de madeira
    prism([[-0.03, 0.034], [-0.036, 0.018], [-0.028, 0.0], [-0.044, -0.05], [-0.05, -0.072], [-0.004, -0.078], [0.006, -0.05], [0.004, -0.02], [0.016, 0.012], [0.0, 0.024]], 0.03, wood, undefined, undefined, 0.003),
    cyl(0.005, 0.005, 0.0315, light, [0, -0.02, 0.012], [0, Math.PI / 2, 0], 6),
    // cano, lastro inteiriço e fita ventilada
    tube(0.0105, f0 + 0.008, f1, by, blue, 0, 9),
    section(mirror([[0.0055, 0.037], [0.0082, 0.041], [0.0092, 0.058]]), 0.058, f1 - 0.004, blue),
    tube(0.0062, f1 - 0.001, f1 + 0.0009, by, black, 0, 8),
    slab(0.056, f1 - 0.002, 0.0785, 0.0835, 0.0085, deep, 0, 0.001),
  ];
  for (let i = 0; i < 5; i++) frame.push(slab(0.062 + i * 0.0278, 0.072 + i * 0.0278, 0.071, 0.08, 0.006, blue, 0, 0.0008));
  frame.push(...irons(-0.006, f1 - 0.012, 0.0795, 0.0905, 0.021, black, 0.083));
  // rampa vermelha da massa, marca da Python
  const fr = prism([[f1 - 0.032, 0.083], [f1 - 0.0165, 0.083], [f1 - 0.0165, 0.0885]], 0.0034, PALETTE.coral, undefined, undefined, 0); fr.ink.fill(0); frame.push(fr);

  // Suporte: gira na dobradiça. Dentro dele, o tambor gira no próprio eixo.
  const crane = new THREE.Group(), drum = new THREE.Group();
  crane.position.set(PY.pivot[0], PY.pivot[1], 0);
  drum.position.set(-PY.pivot[0], PY.cyl - PY.pivot[1], 0);
  const flute = [];
  for (let i = 0; i < 6; i++) { // perfil com seis canais entre as câmaras
    const a = i * TURN + Math.PI / 2;
    for (const [o, r] of [[-0.27, 0.021], [0.27, 0.021], [0.5236, 0.0165]]) flute.push([Math.cos(a + o) * r, Math.sin(a + o) * r]);
  }
  const drumMesh = mesh([
    section(flute, 0.0085, 0.036, blue, 0),
    tube(0.0208, 0.036, 0.0452, 0, deep, 0, 10, 0.0212),
    tube(0.0196, 0.0062, 0.009, 0, 0x8d99ab, 0, 10),
  ]);
  const rounds = mesh(roundsMesh());
  rounds.position.z = -0.0055;
  const loader = mesh([tube(0.0165, -0.014, -0.004, 0, black, 0, 8), tube(0.0075, -0.03, -0.012, 0, PALETTE.coral, 0, 6)]);
  loader.visible = false;
  drum.add(drumMesh, rounds, loader);
  const yoke = mesh([slab(0.0452, 0.049, -0.004, 0.03, 0.012, blue, 0.002, 0)]);
  crane.add(drum, yoke);

  const hammer = mesh([prism([[-0.004, -0.004], [0.007, -0.002], [0.007, 0.016], [0.002, 0.019], [-0.016, 0.0215], [-0.017, 0.0175], [-0.004, 0.012]], 0.009, 0xaab6c8, undefined, undefined, 0)]);
  hammer.position.set(0, 0.056, 0.017);
  root.add(mesh(frame), crane, hammer);
  const muzzle = point(0, by, -(f1 + 0.004));
  root.add(muzzle);
  return { root, parts: { crane, drum, rounds, loader, hammer }, ...hands(root, PY.right, PY.left), muzzle, eject: null };
}
const OPEN = 1.42; // giro do suporte aberto
const spin = (rows) => rows.map(([t, x, y, z]) => [t, x * Math.cos(OPEN) + y * Math.sin(OPEN), -x * Math.sin(OPEN) + y * Math.cos(OPEN), z]);
const PR = (() => {
  const { magout: a, magin: b, bolt: c } = CONFIG.weapons.python.phases, h = PY.left, hr = h.slice(3);
  const L = (t, x, y, z, r) => [t, x, y, z, r[0], r[1], r[2]];
  const KX = -0.068, KY = 0.008, KZ = 0.026, push = [0.1, -0.5, 0.2], load = [0.25, -0.35, 0.5], shut = [0.15, -0.5, 0.1];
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
      L(0, h[0], h[1], h[2], hr), L(a * 0.34, -0.03, 0.02, -0.03, push), L(a * 0.72, -0.075, 0.012, -0.035, push),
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
function posePython(m, s, out) {
  const p = m.parts, t = s.action === 'reload' ? s.progress : -1, age = s.shotAge >= 0 ? s.shotAge : 9;
  // O tambor gira uma câmara por tiro (seis câmaras iguais: voltar a zero é a mesma imagem) e o cão bate e rearma.
  p.drum.rotation.z = TURN * (1 - smooth(0.05, 0.2, age));
  p.hammer.rotation.x = 0.62 * (age < 0.03 ? 0 : smooth(0.05, 0.19, age) * (1 - smooth(0.2, 0.3, age)));
  let open = 0, x = 0, y = 0, z = 0, lx = 0, ly = 0, lz = 0, vis = false;
  if (t >= 0) {
    out.px += key(PR.gun, t, 1); out.py += key(PR.gun, t, 2); out.pz += key(PR.gun, t, 3);
    out.rx += key(PR.gun, t, 4); out.ry += key(PR.gun, t, 5); out.rz += key(PR.gun, t, 6);
    place(m.handL, PR.hand, t);
    open = key(PR.open, t, 1);
    if (t < PR.b) { // as cápsulas saem; as novas vêm presas no carregador rápido
      const rows = t < PR.a + 0.1205 ? PR.out : PR.in;
      x = key(rows, t, 1); y = key(rows, t, 2); z = key(rows, t, 3);
      if (rows === PR.in) { lx = x; ly = y; lz = z; vis = true; }
    } else { lx = key(PR.away, t, 1); ly = key(PR.away, t, 2); lz = key(PR.away, t, 3); vis = t < (PR.b + PR.c) / 2 + 0.02; if (!vis) lx = ly = lz = 0; }
  } else setHand(m.handL, PY.left);
  p.crane.rotation.z = open * OPEN;
  p.crane.position.x = PY.pivot[0] - open * 0.013;
  p.rounds.position.set(x, y, -0.0055 + z);
  p.loader.position.set(lx, ly, -0.0055 + lz);
  p.loader.visible = vis;
}

const RR = autoReload('r9', R9), RD = autoReload('deagle', DE);
const HIP = [0.045, 0.075, 0];
export const MODELS = {
  r9: { build: buildR9, hip: { p: [0.11, -0.13, -0.345], r: HIP }, ads: { p: [0, -0.0835, -0.33], r: [0, 0, 0] }, pose: (m, s, o) => poseAuto(m, s, o, RR, R9) },
  deagle: { build: buildDeagle, hip: { p: [0.115, -0.145, -0.36], r: HIP }, ads: { p: [0, -0.1, -0.345], r: [0, 0, 0] }, pose: (m, s, o) => poseAuto(m, s, o, RD, DE) },
  python: { build: buildPython, hip: { p: [0.115, -0.138, -0.35], r: HIP }, ads: { p: [0, -0.0905, -0.34], r: [0, 0, 0] }, pose: posePython },
};
