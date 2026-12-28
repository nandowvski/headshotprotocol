// Facas em primeira pessoa: M9 (baioneta), Karambit e Butterfly. Nos perfis, f = para a ponta (-Z), y = dorso; origem no cabo.
// Tudo que se mexe fica no grupo `swing` (faca + mão), com ângulos [arfagem, guinada, rolagem] em ordem YXZ.
import * as THREE from 'three';
import { PALETTE } from '../look.js';
import { buildHand } from './hands.js';
import { piece, cyl, prism, mesh, point, key, place, smooth } from './util.js';

const STEEL = 0x8fa0b8, EDGE = 0xd9e6f2, BLACK = 0x23262f, PI = Math.PI;
const slab = (f0, f1, y0, y1, w, color, bevel = 0.0015) => prism([[f0, y0], [f1, y0], [f1, y1], [f0, y1]], w, color, undefined, undefined, bevel);
const pin = (f, y, r, w, color) => cyl(r, r, w, color, [0, y, -f], [0, PI / 2, 0], 8); // rebite atravessado
const bare = (p) => { p.ink.fill(0); return p; };

function base(handPose, extra) {
  const root = new THREE.Group(), swing = new THREE.Group(), handR = buildHand(1), handL = buildHand(-1);
  swing.rotation.order = 'YXZ';
  handR.position.set(handPose[0], handPose[1], handPose[2]);
  handR.rotation.set(handPose[3], handPose[4], handPose[5]);
  handL.visible = false; // a esquerda descansa fora da tela
  handL.position.set(-0.3, -0.35, 0.1);
  swing.add(handR, ...extra);
  root.add(swing, handL);
  return { root, swing, handR, handL };
}

/* ---------- M9 ---------- */
function buildM9() {
  const olive = 0x4c5f3c, dark = 0x35452d;
  const p = [
    prism([[-0.058, -0.0135], [0.052, -0.0135], [0.052, 0.0135], [-0.058, 0.0135]], 0.025, olive, undefined, undefined, 0.005),
    slab(-0.072, -0.057, -0.0155, 0.0155, 0.026, BLACK, 0.003),
    prism([[0.051, -0.03], [0.06, -0.032], [0.062, 0.027], [0.056, 0.036], [0.05, 0.034]], 0.02, BLACK, undefined, undefined, 0.002), // guarda
    pin(0.056, 0.029, 0.0055, 0.022, STEEL),
    // lâmina: ponta em clip e serra no dorso
    prism([[0.06, -0.016], [0.185, -0.016], [0.208, -0.008], [0.228, 0.007], [0.2, 0.0085], [0.178, 0.016], [0.06, 0.016]], 0.0075, STEEL, undefined, undefined, 0.0012),
    bare(prism([[0.066, -0.0168], [0.186, -0.0168], [0.209, -0.0085], [0.226, 0.0056], [0.2, -0.0035], [0.182, -0.0095], [0.066, -0.0095]], 0.0082, EDGE, undefined, undefined, 0.0002)),
    bare(slab(0.068, 0.165, 0.0015, 0.0065, 0.0084, 0x5f6f86, 0.0002)), // canaleta
  ];
  for (let i = 0; i < 5; i++) p.push(slab(-0.044 + i * 0.02, -0.036 + i * 0.02, -0.0145, 0.0145, 0.0262, dark, 0.004));
  for (let i = 0; i < 7; i++) p.push(prism([[0.074 + i * 0.013, 0.0145], [0.085 + i * 0.013, 0.0145], [0.076 + i * 0.013, 0.0215]], 0.0058, STEEL, undefined, undefined, 0.0004));
  const b = base([0, 0.002, 0.004, -1.2, 0, 0], [mesh(p)]);
  const tip = point(0, 0, -0.225); b.swing.add(tip);
  return { root: b.root, parts: { swing: b.swing }, handR: b.handR, handL: b.handL, muzzle: null, eject: null };
}

/* ---------- Karambit ---------- */
const RING = 0.052; // o anel fica atrás do cabo; a faca é modelada com o anel na origem
function buildKarambit() {
  const o = RING, grip = 0x2b2f3b;
  const s = (pts) => pts.map(([f, y]) => [f + o, y]);
  const ring = piece(new THREE.TorusGeometry(0.0155, 0.0046, 6, 14), STEEL, undefined, [0, PI / 2, 0]);
  const knife = new THREE.Group();
  knife.add(mesh([
    ring,
    prism(s([[-0.04, -0.01], [-0.018, -0.0155], [0.008, -0.0165], [0.034, -0.0115], [0.04, 0.013], [0.012, 0.0095], [-0.014, 0.0105], [-0.038, 0.011]]), 0.02, grip, undefined, undefined, 0.004),
    pin(o - 0.022, -0.002, 0.004, 0.022, PALETTE.coral), pin(o + 0.004, -0.004, 0.004, 0.022, PALETTE.coral), pin(o + 0.027, 0, 0.004, 0.022, PALETTE.coral),
    prism(s([[0.034, -0.0125], [0.055, -0.0125], [0.077, -0.0175], [0.094, -0.031], [0.104, -0.05], [0.106, -0.076], [0.119, -0.052], [0.119, -0.026], [0.108, -0.003], [0.088, 0.012], [0.06, 0.018], [0.034, 0.014]]), 0.0075, STEEL, undefined, undefined, 0.001),
    bare(prism(s([[0.038, -0.0132], [0.055, -0.0132], [0.0775, -0.0182], [0.0945, -0.0315], [0.1045, -0.05], [0.1065, -0.074], [0.1115, -0.05], [0.102, -0.026], [0.084, -0.0105], [0.06, -0.006], [0.038, -0.006]]), 0.0082, EDGE, undefined, undefined, 0.0002)),
  ]));
  knife.position.set(0, 0, RING);
  // indicador esticado: eixo do giro
  const finger = mesh([piece(new THREE.CapsuleGeometry(0.0095, 0.05, 2, 7), PALETTE.cream, [0.022, 0, 0], [0, 0, PI / 2])]);
  finger.position.set(-0.004, -0.004, RING);
  const b = base([0, 0.02, 0.012, -1.25, 0, PI], [knife, finger]);
  return { root: b.root, parts: { swing: b.swing, knife, finger }, handR: b.handR, handL: b.handL, muzzle: null, eject: null };
}

/* ---------- Butterfly ---------- */
const PIVOT = 0.052, PIN = 0.0085;
function halfHandle(color, dark, dir) { // meia-empunhadura, pino na origem
  const p = [prism([[0.009, -0.007], [0.009, 0.007], [-0.1, 0.007], [-0.112, 0.004 * dir + 0.002], [-0.112, 0.004 * dir - 0.006], [-0.1, -0.007]], 0.014, color, undefined, undefined, 0.0025)];
  for (let i = 0; i < 4; i++) p.push(bare(pin(-0.022 - i * 0.021, 0, 0.0042, 0.0148, dark)));
  p.push(pin(0, 0, 0.0035, 0.0165, EDGE));
  return p;
}
function buildButterfly() {
  const teal = 0x12939c, dark = 0x0b4a55;
  const A = mesh([...halfHandle(teal, dark, 1), slab(-0.118, -0.111, -0.012, 0.004, 0.009, EDGE, 0.0015)]); // cabo seguro + trava
  A.position.set(0, PIN, -PIVOT);
  const blade = new THREE.Group(), B = new THREE.Group();
  blade.position.copy(A.position);
  const c = -PIN; // centro da lâmina em relação ao pino A
  blade.add(mesh([
    prism([[-0.006, c - 0.013], [0.012, c - 0.013], [0.02, c - 0.016], [0.095, c - 0.0145], [0.118, c - 0.006], [0.134, c + 0.006], [0.108, c + 0.0115], [0.02, c + 0.0125], [0.012, c + 0.012], [-0.006, c + 0.012]], 0.0066, STEEL, undefined, undefined, 0.001),
    bare(prism([[0.02, c - 0.0167], [0.0955, c - 0.0152], [0.1185, c - 0.0066], [0.1325, c + 0.0045], [0.112, c - 0.002], [0.092, c - 0.0075], [0.02, c - 0.0085]], 0.0072, EDGE, undefined, undefined, 0.0002)),
    bare(slab(0.026, 0.09, c + 0.002, c + 0.006, 0.0074, 0x5f6f86, 0.0002)),
  ]), B);
  B.position.set(0, -2 * PIN, 0);
  B.add(mesh(halfHandle(teal, dark, -1)));
  const b = base([0, 0.002, 0.004, -1.2, 0, 0], [A, blade]);
  return { root: b.root, parts: { swing: b.swing, blade, B }, handR: b.handR, handL: b.handL, muzzle: null, eject: null };
}

/* ---------- animação ---------- */
/** Linhas [t, dx,dy,dz, arfagem,guinada,rolagem]; REST entra no começo e no fim. */
const path = (ready, rows, ends = 3) => {
  const r = [0, 0, 0, ...ready];
  return [...(ends & 1 ? [[0, ...r]] : []), ...rows, ...(ends & 2 ? [[1, ...r]] : [])];
};
/** Alterna o lado do golpe a cada novo golpe rápido. */
function side(m, s) {
  if (m.flip === undefined) { m.flip = 1; m.was = false; m.at = 0; }
  const on = s.action === 'quick';
  if (on && (!m.was || s.progress < m.at - 1e-4)) m.flip ^= 1;
  m.was = on; m.at = s.progress;
  return m.flip;
}
function poseSwing(m, s, A) {
  const flip = side(m, s), g = m.parts.swing;
  if (s.action === 'quick') place(g, A.quick[flip], s.progress);
  else if (s.action === 'heavy') place(g, A.heavy, s.progress);
  else if (s.action === 'equip') place(g, A.equip, s.progress);
  else place(g, A.equip, 1);
}

// M9: direta e firme. Golpe largo; a forte é uma estocada reta.
const RM = [0.8, 0.75, -0.55];
const M9 = {
  equip: path(RM, [[0, 0.03, -0.05, 0.03, 0.2, 0.2, -0.2], [0.55, -0.006, 0.006, -0.012, 0.86, 0.8, -0.6]], 2),
  quick: [
    path(RM, [[0.13, 0.05, 0.09, 0.0, 0.95, -0.35, -0.75], [0.3, -0.11, 0.075, -0.04, 0.5, 0.55, -0.95], [0.45, -0.3, -0.02, -0.05, 0.1, 1.45, -1.0], [0.6, -0.24, -0.06, -0.02, 0.35, 1.35, -0.85]]),
    path(RM, [[0.13, -0.24, 0.05, 0.0, 0.5, 1.5, -0.3], [0.3, -0.115, 0.075, -0.04, 0.5, 0.55, 0.0], [0.45, 0.07, 0.03, -0.05, 0.3, -0.45, 0.2], [0.6, 0.07, -0.02, -0.02, 0.45, -0.1, -0.1]]),
  ],
  heavy: path(RM, [[0.16, 0.02, 0.02, 0.06, 0.6, 0.45, -0.8], [0.3, 0.02, 0.035, 0.1, 0.4, 0.35, -1.0], [0.42, -0.1, 0.05, -0.19, 0.4, 0.42, -1.2], [0.5, -0.105, 0.052, -0.2, 0.4, 0.42, -1.25], [0.72, -0.02, -0.01, -0.02, 0.6, 0.6, -0.75]]),
};
const poseM9 = (m, s) => poseSwing(m, s, M9);

// Karambit: garra na pegada invertida, golpes curtos em gancho; a forte rasga de cima para baixo.
const RK = [0.35, 1.25, -2.4];
const KA = {
  equip: path(RK, [[0, -0.05, 0.04, -0.05, 0.25, 1.35, -2.75], [0.35, -0.075, 0.07, -0.09, 0.3, 1.4, -2.7], [0.68, -0.06, 0.055, -0.07, 0.3, 1.35, -2.6], [0.88, 0.004, -0.008, 0.0, 0.37, 1.24, -2.37]], 2),
  quick: [
    path(RK, [[0.12, 0.07, 0.07, 0.02, 0.35, 0.75, -2.3], [0.3, -0.085, 0.1, -0.08, 0.2, 1.1, -2.1], [0.44, -0.24, 0.045, -0.06, 0.05, 1.7, -2.0], [0.62, -0.17, 0.0, -0.02, 0.2, 1.6, -2.2]]),
    path(RK, [[0.13, -0.18, 0.05, 0.0, 0.2, 1.75, -2.6], [0.3, -0.085, 0.09, -0.08, 0.3, 1.15, -2.9], [0.44, 0.1, 0.08, -0.06, 0.45, 0.5, -3.0], [0.62, 0.06, 0, -0.02, 0.4, 0.85, -2.7]]),
  ],
  heavy: path(RK, [[0.18, 0.01, 0.15, 0.04, 0.75, 1.0, -2.2], [0.31, 0.02, 0.18, 0.05, 0.9, 0.95, -2.1], [0.42, -0.08, 0.13, -0.13, 0.15, 1.05, -1.9], [0.52, -0.13, 0.015, -0.13, -0.3, 1.25, -1.8], [0.74, -0.06, -0.02, -0.04, 0.1, 1.25, -2.2]]),
};
const SPIN = [[0, 0], [0.12, 3.2], [0.4, 11.5], [0.65, 16.6], [0.9, 6 * PI], [1, 6 * PI]]; // três voltas, freando
function poseKarambit(m, s) {
  poseSwing(m, s, KA);
  const t = s.action === 'equip' ? s.progress : 1, p = m.parts, off = 1 - smooth(0.7, 0.95, t);
  p.knife.rotation.x = key(SPIN, t, 1) - 6 * PI;
  p.knife.position.x = off * 0.034; // gira ao lado do punho e volta para dentro da mão
  p.finger.position.x = -0.004 - (1 - off) * 0.026;
}

// Butterfly: solta e fluida. Abre, dá a volta na mão e fecha os cabos.
const RB = [0.85, 0.65, -0.6];
const BU = {
  equip: path(RB, [[0, 0.0, 0.0, 0.02, 0.5, 0.4, -0.4], [0.25, -0.03, 0.05, 0.0, 0.75, 0.75, -0.2], [0.5, -0.05, 0.07, -0.01, 0.95, 0.55, -0.7], [0.72, -0.03, 0.045, 0, 0.75, 0.75, -0.35], [0.9, 0.004, -0.008, 0.004, 0.88, 0.63, -0.64]], 2),
  quick: [
    path(RB, [[0.13, 0.04, 0.12, 0.0, 1.15, 0.0, -0.5], [0.3, -0.105, 0.085, -0.05, 0.55, 0.6, -0.85], [0.44, -0.27, -0.005, -0.06, 0.05, 1.3, -1.0], [0.62, -0.2, -0.035, -0.02, 0.4, 1.2, -0.8]]),
    path(RB, [[0.13, -0.23, -0.01, 0.0, 0.15, 1.45, -0.2], [0.3, -0.115, 0.075, -0.05, 0.55, 0.6, 0.0], [0.44, 0.05, 0.12, -0.05, 0.95, -0.35, 0.1], [0.62, 0.05, 0.05, -0.02, 0.9, 0.05, -0.2]]),
  ],
  heavy: path(RB, [[0.16, 0.0, 0.04, 0.05, 0.95, 0.6, -0.4], [0.3, 0.02, 0.04, 0.09, 0.5, 0.4, -0.8], [0.42, -0.105, 0.06, -0.18, 0.42, 0.42, -0.9], [0.5, -0.11, 0.065, -0.185, 0.4, 0.4, -1.9], [0.72, -0.03, 0, -0.02, 0.6, 0.55, -0.9]]),
};
// Ângulos da lâmina (em volta do cabo seguro) e do cabo solto (em volta da lâmina).
const FLIP = [[0, PI, -PI], [0.2, 0.25, -2.0], [0.32, -0.5, -0.5], [0.52, -PI - 0.3, 0.35], [0.7, -2 * PI + 0.5, -1.5], [0.8, -2 * PI - 0.12, -0.5], [0.9, -2 * PI, 0], [1, -2 * PI, 0]];
function poseButterfly(m, s) {
  poseSwing(m, s, BU);
  const t = s.action === 'equip' ? s.progress : 1;
  m.parts.blade.rotation.x = key(FLIP, t, 1) + 2 * PI;
  let b = key(FLIP, t, 2);
  if (s.action === 'heavy') b -= 0.9 * smooth(0.02, 0.14, s.progress) * (1 - smooth(0.14, 0.28, s.progress)); // o cabo solto estala no preparo
  m.parts.B.rotation.x = b;
}

const hip = { p: [0.18, -0.145, -0.36], r: [0, 0, 0] };
export const MODELS = {
  m9: { build: buildM9, hip: { p: [0.188, -0.155, -0.36], r: [0, 0, 0] }, ads: null, pose: poseM9 },
  karambit: { build: buildKarambit, hip, ads: null, pose: poseKarambit },
  butterfly: { build: buildButterfly, hip, ads: null, pose: poseButterfly },
};
