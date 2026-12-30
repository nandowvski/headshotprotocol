// Facas em primeira pessoa: M9 (baioneta), Karambit e Butterfly. Nos perfis, f = para a ponta (-Z), y = dorso; origem no cabo.
// Tudo que se mexe fica no grupo `swing` (faca + mão), com ângulos [arfagem, guinada, rolagem] em ordem YXZ.
import * as THREE from 'three';
import { buildHand, chain } from './hands.js';
import { GRIPS } from './maos.js';
import { piece, loft, point, key, place, setPose, fingers, loosen, smooth } from './util.js';
import { soft, facets, panel, disc, block, slab, pin, hatch } from './pistols.js';
import { coat, RIM, CORE } from './skins.js';

const FLAT = 0x7f8c9b, GROUND = 0xa9bacd, EDGE = 0xe3ebf4, DARK = 0x3a3e43, BLACK = 0x1c1d1f, PI = Math.PI;

/** Lâmina de seção real. spine e edge: pontos [f,y] do dorso e do fio, da base à ponta. rows: [fração dorso→fio, meia espessura]; colors: cor
 *  de cada faixa entre duas linhas; thick: afinamento em cada ponto da base à ponta. */
function blade(spine, edge, rows, colors, thick) {
  const at = (r, i, s) => { const [f0, y0] = spine[i], [f1, y1] = edge[i], [k, x] = rows[r]; return [s * x * thick[i], y0 + (y1 - y0) * k, -(f0 + (f1 - f0) * k)]; };
  const out = [], n = spine.length - 1, back = [];
  for (let r = 0; r + 1 < rows.length; r++) {
    const t = [];
    for (let i = 0; i < n; i++) for (const s of [1, -1]) {
      const a = at(r, i, s), b = at(r + 1, i, s), c = at(r + 1, i + 1, s), d = at(r, i + 1, s);
      t.push(...(s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
    }
    out.push(soft(facets(t, colors[r], 'steel')));
  }
  for (let i = 0; i < n; i++) { const a = at(0, i, -1), b = at(0, i, 1), c = at(0, i + 1, 1), d = at(0, i + 1, -1); back.push(a, b, c, a, c, d); }
  out.push(soft(facets(back, colors[0], 'steel')));
  return out;
}

/** Detalhe do cabo que só aparece com skin: faixa de f0 a f1 com pontas em bico, contorno e miolo, nos dois lados (x). */
const stripe = (f0, f1, y, h, x, edge = 0.0009) => [[h, 0, RIM], [h - edge, 0.00012, CORE]].map(([k, up, color]) => panel([[f0 + (h - k), y], [f0 + h, y - k], [f1 - h, y - k], [f1 - (h - k), y], [f1 - h, y + k], [f0 + h, y + k]], x + up, color, 'paint'));

/** Mão esquerda livre: palma para baixo, dedos soltos, à esquerda da tela. Posição a partir da câmera, igual nas três facas. */
const LEFT = [-0.2, -0.11, -0.38, 0.5, -0.6, -1.35, 0.1, 0.38, 0.55, 0.3, 0.02, 0.46, 0.6, 0.35, -0.05, 0.52, 0.66, 0.36, -0.13, 0.6, 0.66, 0.36, 0.62, 0.32, 0.8, 0.2, 0.28];
const HIP = { m9: [0.15, -0.124, -0.36], karambit: [0.094, -0.1, -0.36], butterfly: [0.11, -0.102, -0.36] };
const leftOf = (id) => LEFT.map((v, i) => (i < 3 ? v - HIP[id][i] : v));
function base(id, extra) {
  const root = new THREE.Group(), swing = new THREE.Group(), handR = buildHand(1), handL = buildHand(-1);
  swing.rotation.order = 'YXZ';
  setPose(handR, GRIPS[id].R);
  setPose(handL, leftOf(id));
  swing.add(handR, ...extra);
  root.add(swing, handL);
  return { root, swing, handR, handL };
}

/* ---------- M9 ---------- */
function buildM9() {
  const rings = [];
  for (let i = 0; i < 8; i++) { const z = 0.052 - i * 0.0132; rings.push([0, 0, z, 0.0122, 0.0142], [0, 0, z - 0.0092, 0.0122, 0.0142], [0, 0, z - 0.0112, 0.0109, 0.0129]); }
  rings.push([0, 0, -0.0515, 0.0122, 0.0142]);
  const p = [
    loft(rings, BLACK, undefined, undefined, 10, 'polymer'),
    block([[-0.066, -0.0135], [-0.052, -0.0145], [-0.052, 0.0145], [-0.066, 0.0165], [-0.07, 0.012], [-0.07, -0.01]], 0.0235, DARK, 'metal', 0.0025), // pomo com trava
    slab(-0.0665, -0.0545, 0.0135, 0.0185, 0.009, GROUND, 'steel', 0, 0.001), pin(-0.061, 0, 0.0036, 0.0242, FLAT, 'steel', 0, 8),
    block([[0.0515, -0.0255], [0.0545, -0.0285], [0.0585, -0.027], [0.0585, 0.0215], [0.0515, 0.0215]], 0.0175, DARK, 'metal', 0.0016), // guarda e anel do cano
    piece(new THREE.TorusGeometry(0.0098, 0.0026, 6, 14), DARK, [0, 0.0305, -0.055], undefined, [1, 1, 1.35], 'metal'),
  ], steel = [
    ...blade(
      [[0.056, 0.0155], [0.168, 0.0155], [0.18, 0.0132], [0.19, 0.0098], [0.204, 0.0078], [0.218, 0.0066], [0.233, 0.0052]],
      [[0.056, -0.0165], [0.168, -0.0165], [0.184, -0.0161], [0.198, -0.0137], [0.211, -0.0092], [0.222, -0.0036], [0.233, 0.0052]],
      [[0, 0.0031], [0.17, 0.0031], [0.24, 0.0019], [0.31, 0.0031], [0.6, 0.0031], [0.95, 0.0007], [1, 0.0001]], [FLAT, 0x4a5460, 0x657180, FLAT, GROUND, EDGE], [1, 1, 0.95, 0.85, 0.68, 0.42, 0.05]),
  ];
  for (let i = 0; i < 12; i++) steel.push(block([[0.0655 + i * 0.0082, 0.0148], [0.0735 + i * 0.0082, 0.0148], [0.0665 + i * 0.0082, 0.0186]], 0.0056, FLAT, 'steel', 0)); // serra
  const body = coat(steel, p, stripe(-0.044, 0.044, 0, 0.0034, 0.0124)), knife = new THREE.Group(); body.rotation.z = PI; knife.add(body); const b = base('m9', [knife]); // serrilha para baixo, como na foto do Nando
  const tip = point(0, 0, -0.225); b.swing.add(tip);
  return { root: b.root, parts: { swing: b.swing, knife }, handR: b.handR, handL: b.handL, muzzle: null, eject: null };
}

/* ---------- Karambit ---------- */
const RING = 0.052; // o anel fica atrás do cabo; a faca é modelada com o anel na origem
function buildKarambit() {
  const o = RING, s = (pts) => pts.map(([f, y]) => [f + o, y]);
  const knife = new THREE.Group();
  const scale = s([[-0.036, -0.0065], [-0.03, -0.0115], [-0.017, -0.0145], [-0.002, -0.0128], [0.01, -0.0155], [0.024, -0.0142], [0.034, -0.0098], [0.036, 0.011], [0.018, 0.0088], [0.0, 0.0072], [-0.02, 0.0082], [-0.034, 0.0092]]);
  const steel = [
    ...blade(
      s([[0.0320, 0.0128], [0.0460, 0.0139], [0.0600, 0.0135], [0.0738, 0.0115], [0.0873, 0.0076], [0.1001, 0.0021], [0.1121, -0.0052], [0.1229, -0.0141], [0.1323, -0.0245]]), // curva suave, uns 60 graus no total
      s([[0.0320, -0.0120], [0.0467, -0.0136], [0.0574, -0.0149], [0.0679, -0.0157], [0.0787, -0.0164], [0.0902, -0.0170], [0.1029, -0.0181], [0.1168, -0.0205], [0.1323, -0.0245]]),
      [[0, 0.0029], [0.52, 0.0029], [0.93, 0.0008], [1, 0.0001]], [0x3f4d68, 0xaec4ee, 0xdbe7fb], [1, 1, 1, 0.95, 0.9, 0.8, 0.65, 0.42, 0.05]),
    ...[0, 1, 2, 3].map((i) => block([[o + 0.0395 + i * 0.0036, 0.0132 + i * 0.0006], [o + 0.0416 + i * 0.0036, 0.0136 + i * 0.0006], [o + 0.0416 + i * 0.0036, 0.0156 + i * 0.0006], [o + 0.0395 + i * 0.0036, 0.0152 + i * 0.0006]], 0.0056, FLAT, 'steel', 0)), // apoio do polegar
    disc(o + 0.052, 0.0045, 0.003, 0.003, GROUND, 'steel'),
  ];
  knife.add(coat(steel, [
    piece(new THREE.TorusGeometry(0.0152, 0.0034, 6, 18), FLAT, undefined, [0, PI / 2, 0], [1, 1, 1.15], 'steel'),
    // espiga de aço à vista entre as talas de G10
    block(s([[-0.041, -0.008], [-0.03, -0.0132], [-0.017, -0.0162], [-0.002, -0.0145], [0.01, -0.0172], [0.024, -0.0158], [0.036, -0.0125], [0.038, 0.0135], [0.018, 0.0106], [0.0, 0.009], [-0.02, 0.01], [-0.041, 0.0095]]), 0.0052, FLAT, 'steel', 0.0008),
    block(scale, 0.0185, BLACK, 'polymer', 0.004),
    ...hatch(s([[-0.029, -0.0062], [-0.016, -0.0095], [0.024, -0.0095], [0.029, 0.005], [-0.028, 0.0035]]), 0.00932, 1.1, 0.0062, 0.0014, 0x0e0f10, 'polymer'),
    ...[[-0.022, -0.0025], [0.002, -0.003], [0.0255, -0.001]].flatMap(([f, y]) => [disc(o + f, y, 0.0034, 0.0094, GROUND, 'steel', 10), disc(o + f, y, 0.0017, 0.0095, BLACK, 'rubber', 6)]),
  ], [...stripe(o - 0.019, o - 0.001, -0.0028, 0.0026, 0.0099), ...stripe(o + 0.005, o + 0.0225, -0.0028, 0.0026, 0.0099)]));
  knife.position.set(0, 0, RING);
  const b = base('karambit', [knife]);
  return { root: b.root, parts: { swing: b.swing, knife }, handR: b.handR, handL: b.handL, muzzle: null, eject: null };
}

/* ---------- Butterfly ---------- */
const PIVOT = 0.052, PIN = 0.0085;
function halfHandle(dir) { // meia-empunhadura vazada, pino na origem
  const pts = [[0.0085, -0.004], [0.0085, 0.004], [0.005, 0.0068], [-0.104, 0.0068], [-0.1115, 0.0035 + 0.002 * dir], [-0.1115, -0.0035 + 0.002 * dir], [-0.104, -0.0068], [0.005, -0.0068]];
  const V = (l) => l.map(([f, y]) => new THREE.Vector2(f, y)), shape = new THREE.Shape(V(pts)), b = 0.0011, w = 0.0125;
  for (let i = 0; i < 4; i++) { // rasgos compridos: o cabo é só estrutura
    const f = -0.0245 - i * 0.0215, h = 0.0078, y = 0.0036;
    shape.holes.push(new THREE.Path(V([[f - h, 0], [f - h + y, -y], [f + h - y, -y], [f + h, 0], [f + h - y, y], [f - h + y, y]])));
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: w - 2 * b, steps: 1, bevelEnabled: true, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 });
  g.translate(0, 0, b - w / 2).rotateY(PI / 2);
  return [soft(piece(g, 0x8e9bab, undefined, undefined, undefined, 'steel')), pin(0, 0, 0.0036, 0.0142, DARK, 'steel', 0, 8), pin(0, 0, 0.0018, 0.0146, EDGE, 'steel', 0, 6)];
}
const INLAY = stripe(-0.0985, -0.0148, 0, 0.0043, 0.00636, 0.0011); // cobre os rasgos do cabo
function buildButterfly() {
  const A = coat([], [...halfHandle(1), slab(-0.1185, -0.1105, -0.0125, 0.0035, 0.0062, FLAT, 'steel', 0, 0.001), pin(-0.1075, 0.0028, 0.002, 0.0136, DARK, 'steel', 0, 6)], INLAY); // cabo seguro + trava
  A.position.set(0, PIN, -PIVOT);
  const steel = new THREE.Group(), B = new THREE.Group();
  steel.position.copy(A.position);
  const c = -PIN, at = (pts) => pts.map(([f, y]) => [f, y + c]); // c: centro da lâmina em relação ao pino A
  steel.add(coat([
    block(at([[-0.0065, -0.011], [-0.0035, -0.0135], [0.0145, -0.0135], [0.0185, -0.0105], [0.0185, 0.0118], [-0.0035, 0.0125], [-0.0065, 0.01]]), 0.006, FLAT, 'steel', 0.0008), // talão
    ...blade(
      at([[0.0165, 0.0112], [0.088, 0.0112], [0.1, 0.0102], [0.112, 0.0072], [0.123, 0.0045], [0.138, 0.0022]]),
      at([[0.0165, -0.0142], [0.088, -0.0136], [0.103, -0.0118], [0.117, -0.0082], [0.128, -0.0038], [0.138, 0.0022]]),
      [[0, 0.0021], [0.12, 0.0028], [0.48, 0.0028], [0.94, 0.0006], [1, 0.0001]], [GROUND, 0x8c9aab, GROUND, EDGE], [1, 1, 0.92, 0.75, 0.5, 0.05]),
    panel(at([[0.026, 0.0045], [0.08, 0.0045], [0.083, 0.0035], [0.08, 0.0025], [0.026, 0.0025]]), 0.00285, DARK, 'steel'), // canaleta
  ], []), B);
  B.position.set(0, -2 * PIN, 0);
  B.add(coat([], halfHandle(-1), INLAY));
  const b = base('butterfly', [A, steel]); // costas da mão para cima
  return { root: b.root, parts: { swing: b.swing, blade: steel, B }, handR: b.handR, handL: b.handL, muzzle: null, eject: null };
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
  if (s.action === 'inspect' && A.show) { // erguida enquanto gira: `raise` sobe e desce sozinho, e as voltas emendam
    const k = s.raise * s.raise * (3 - 2 * s.raise), t = s.progress, a = [1, 2, 3, 4, 5, 6].map((c) => key(A.show, t, c));
    g.position.x += a[0] * k; g.position.y += a[1] * k; g.position.z += a[2] * k; g.rotation.x += a[3] * k; g.rotation.y += a[4] * k; g.rotation.z += a[5] * k;
  }
  // Braços: correndo, os dois balançam alternados no ritmo do passo; parado, só respiram. `gait` vem do rig.
  const { swing: w = 0, beat = 0, run = 0, time = 0 } = m.gait ?? {}, L = m.handL, up = s.action === 'inspect' ? s.raise : 0, hit = s.action === 'heavy' || s.action === 'quick' ? Math.sin(PI * Math.min(1, s.progress * 1.15)) : 0;
  setPose(L, A.left); g.position.x -= 0.01 * w; g.position.y += 0.012 * beat + 0.006 * run; g.position.z -= 0.034 * w; g.rotation.x += 0.13 * w - 0.05 * run; g.rotation.y += 0.05 * w; g.rotation.z += 0.07 * w;
  const calm = 1 - run, b1 = Math.sin(time * 1.5 + 0.6) * calm, b2 = Math.sin(time * 0.8) * calm;
  L.position.x += 0.016 * w + 0.03 * run - 0.03 * hit; L.position.y += 0.014 * beat + 0.0035 * b1 - 0.13 * up * up - 0.03 * hit; L.position.z += 0.06 * w + 0.002 * b2 + 0.05 * hit;
  L.rotation.x += -0.2 * w + 0.02 * b1; L.rotation.z += 0.12 * w + 0.02 * b2;
  const c = L.userData.curl, close = 0.55 * run + 0.35 * hit + 0.05 * b2; for (let i = 0; i < 16; i++) if (i % 4) c[i] += 0.6 * close; // o punho fecha um pouco na corrida
}

// M9: direta e firme. Golpe largo; a forte é uma estocada reta.
const RM = [0.4, 1.06, -0.74]; // da foto do Nando: costas da mão para cima, lâmina para a esquerda e um pouco para cima, serrilha embaixo
const M9 = { left: leftOf('m9'),
  show: [[0, -0.05, 0.05, -0.02, 0, 0, 0], [0.22, -0.06, 0.07, -0.03, 0.1, 0.05, 0.45], [0.5, -0.06, 0.075, -0.03, 0.05, 0, -0.35], [0.76, -0.055, 0.06, -0.02, -0.06, 0, -0.15], [1, -0.05, 0.05, -0.02, 0, 0, 0]],
  equip: path(RM, [[0, 0.02, -0.04, 0.03, 0, 0.75, -0.3], [0.24, -0.03, 0.015, 0.0, 0.15, 0.95, -0.45], [0.4, -0.045, 0.045, -0.015, 0.5, 1.1, -0.6], [0.66, -0.035, 0.03, -0.01, 0.35, 1.05, -0.65], [0.8, 0.006, -0.014, 0.004, 0.48, 1.12, -0.86]], 2),
  quick: [
    path(RM, [[0.13, 0.04, 0.11, 0, 0.6, 0.3, 0.1], [0.3, -0.105, 0.13, -0.05, 0, 0.9, -0.25], [0.44, -0.29, 0.01, -0.06, -0.5, 1.6, -0.4], [0.62, -0.22, -0.02, -0.02, -0.15, 1.5, -0.2]]),
    path(RM, [[0.13, -0.25, 0.005, 0, -0.4, 1.75, 0.4], [0.3, -0.106, 0.129, -0.05, 0, 0.9, 0.6], [0.44, 0.03, 0.12, -0.05, 0.4, -0.05, 0.7], [0.62, 0.03, 0.05, -0.02, 0.35, 0.35, 0.4]]),
  ],
  heavy: path(RM, [[0.16, 0, 0.04, 0.05, 0.4, 0.8, -0.2], [0.3, 0.05, 0.0, 0.08, 0.3, 0.7, -0.5], [0.42, -0.035, 0.045, -0.15, 0.33, 0.52, -0.55], [0.5, -0.04, 0.048, -0.16, 0.33, 0.52, -0.6], [0.72, -0.03, 0, -0.02, 0.1, 0.8, -0.7]]),
};
// A faca sai da mão, dá uma volta no ar e volta para a palma: [t, giro, altura]. No saque e no meio da inspeção.
const TOSS = [[0, 0, 0], [0.26, 0, 0], [0.34, 0.5, 0.02], [0.5, 3.3, 0.052], [0.66, 5.9, 0.02], [0.74, 2 * PI + 0.12, 0], [0.84, 2 * PI, 0], [1, 2 * PI, 0]];
const FLIP9 = [[0, 0, 0], [0.4, 0, 0], [0.45, -0.5, 0.02], [0.54, -3.3, 0.06], [0.63, -5.9, 0.02], [0.67, -2 * PI - 0.1, 0], [0.73, -2 * PI, 0], [1, -2 * PI, 0]];
function poseM9(m, s) {
  poseSwing(m, s, M9); setPose(m.handR, GRIPS.m9.R);
  const k = m.parts.knife, T = s.action === 'equip' ? TOSS : s.action === 'inspect' ? FLIP9 : null; k.rotation.x = 0; k.position.set(0, 0, 0); if (!T) return;
  k.rotation.x = key(T, s.progress, 1); const h = key(T, s.progress, 2); k.position.set(-0.35 * h, h, -0.3 * h); loosen(m.handR, Math.min(1, h * 26) * 0.9);
}

// Karambit: garra na pegada invertida, golpes curtos em gancho; a forte rasga de cima para baixo.
const RK = [0.22, -1.63, 3.36]; // da foto que o Nando mandou: costas da mão para a câmera, lâmina saindo pela direita, quase deitada, com a ponta para cima
const KA = { left: leftOf('karambit'),
  show: [[0, -0.03, 0.05, -0.03, 0.1, 0.15, 0], [0.5, -0.035, 0.06, -0.035, 0.14, 0.22, 0.06], [1, -0.03, 0.05, -0.03, 0.1, 0.15, 0]],
  equip: path(RK, [[0, -0.01, -0.03, 0, -0.1, -1.3, 2.9], [0.25, -0.05, 0.04, -0.03, 0.12, -1.3, 2.95], [0.5, -0.06, 0.055, -0.035, 0.02, -1.42, 3.05], [0.72, -0.04, 0.04, -0.02, 0.1, -1.5, 3.18], [0.88, 0.006, -0.012, 0.004, 0.32, -1.66, 3.46]], 2),
  quick: [
    path(RK, [[0.12, 0.09, 0.05, 0.04, 0.0, -1.35, 2.9], [0.3, -0.14, 0.105, -0.08, 0.1, -0.9, 2.8], [0.44, -0.2, 0.05, -0.1, 0.2, -0.15, 2.7], [0.62, -0.15, 0.0, -0.02, 0.1, -0.7, 2.9]]),
    path(RK, [[0.13, -0.2, 0.05, 0.0, 0.0, -0.4, 2.9], [0.3, -0.143, 0.105, -0.1, 0.1, -1.0, 3.3], [0.44, 0.14, 0.06, -0.08, 0.0, -1.9, 3.5], [0.62, 0.08, 0.01, -0.02, -0.1, -1.8, 3.3]]),
  ],
  heavy: path(RK, [[0.18, 0.0, 0.13, 0.04, 0.3, -1.3, 2.9], [0.31, 0.01, 0.17, 0.05, 0.4, -1.1, 2.8], [0.42, -0.127, 0.099, -0.16, 0.3, -0.5, 3.5], [0.52, -0.119, -0.021, -0.17, -0.1, -0.35, 4.2], [0.74, -0.04, -0.02, -0.04, -0.1, -1.2, 3.4]]),
};
const SPIN = [[0, 0], [0.12, 3.2], [0.4, 11.5], [0.65, 16.6], [0.9, 6 * PI], [1, 6 * PI]]; // três voltas, freando
// Para girar, o indicador estica por dentro da argola e vira o eixo: SPUN = pegada nessa hora, AXIS e HUB = direção e ponto do dedo no espaço da faca.
const SPUN = GRIPS.karambit.R.map((v, i) => (i === 7 ? 0.35 : i === 8 || i === 9 ? 0.18 : i > 9 && i < 22 && (i - 6) % 4 ? v * 1.05 : v)), HOME = new THREE.Vector3(0, 0, RING);
const { AXIS, HUB } = (() => { const { P } = chain(SPUN.slice(6), 0), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...SPUN.slice(3, 6))), at = (p) => new THREE.Vector3(...p).applyQuaternion(q).add(new THREE.Vector3(...SPUN.slice(0, 3))), a = at(P[0]), b = at(P[2]); return { AXIS: b.clone().sub(a).normalize(), HUB: a.lerp(b, 0.66) }; })();
const LEVEL = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), AXIS), _tilt = new THREE.Quaternion(); // argola atravessada no dedo
function poseKarambit(m, s) {
  poseSwing(m, s, KA);
  const t = s.action === 'equip' ? s.progress : 1, p = m.parts, spin = s.action === 'inspect', off = spin ? smooth(0, 1, s.raise) : 1 - smooth(0.7, 0.95, t);
  p.knife.quaternion.setFromAxisAngle(AXIS, spin ? 6 * PI * s.progress : key(SPIN, t, 1) - 6 * PI).multiply(_tilt.identity().slerp(LEVEL, off)); // inspeção: três voltas por ciclo, no mesmo ritmo
  p.knife.position.copy(HOME).lerp(HUB, off); // gira no dedo e volta para dentro da mão
  setPose(m.handR, GRIPS.karambit.R); fingers(m.handR, SPUN, off);
}

// Butterfly: solta e fluida. Abre, dá a volta na mão e fecha os cabos.
const RB = [0.4, 1.06, -0.74]; // da foto do Nando, inclinada para a frente (costas da mão para cima, dedos escondidos): cabo atravessado na palma, lâmina saindo pela esquerda, apontada para o meio da tela
const BU = { left: leftOf('butterfly'),
  show: [[0, -0.05, 0.06, -0.01, 0, 0, 0], [0.3, -0.06, 0.085, -0.02, 0.15, 0.1, 0.35], [0.65, -0.055, 0.05, 0, -0.08, -0.05, -0.2], [1, -0.05, 0.06, -0.01, 0, 0, 0]],
  equip: path(RB, [[0, 0.01, -0.01, 0.02, 0.1, 0.7, 0.1], [0.18, -0.02, 0.03, 0.0, 0.05, 0.8, 0.35], [0.32, -0.05, 0.06, -0.015, 0.5, 1.0, 0.25], [0.48, -0.065, 0.045, -0.01, 0.2, 0.8, -0.35], [0.64, -0.06, 0.07, -0.015, 0.5, 1.0, -0.2], [0.78, -0.035, 0.05, -0.005, 0.2, 0.95, -0.55], [0.88, 0.006, -0.014, 0.004, 0.5, 1.12, -0.86]], 2),
  quick: [
    path(RB, [[0.13, 0.04, 0.12, 0, 0.6, 0.3, 0.1], [0.3, -0.07, 0.115, -0.05, 0, 0.9, -0.25], [0.44, -0.27, -0.005, -0.06, -0.5, 1.6, -0.4], [0.62, -0.2, -0.035, -0.02, -0.15, 1.5, -0.2]]),
    path(RB, [[0.13, -0.23, -0.01, 0, -0.4, 1.75, 0.4], [0.3, -0.071, 0.114, -0.05, 0, 0.9, 0.6], [0.44, 0.05, 0.12, -0.05, 0.4, -0.05, 0.7], [0.62, 0.05, 0.05, -0.02, 0.35, 0.35, 0.4]]),
  ],
  heavy: path(RB, [[0.16, 0, 0.04, 0.05, 0.4, 0.9, 0.2], [0.3, 0.02, 0.04, 0.09, -0.05, 0.7, -0.2], [0.42, -0.076, 0.118, -0.18, -0.13, 0.72, -0.3], [0.5, -0.081, 0.123, -0.185, -0.15, 0.7, -1.3], [0.72, -0.03, 0, -0.02, 0.05, 0.85, -0.3]]),
};
// Ângulos da lâmina (em volta do cabo seguro) e do cabo solto (em volta da lâmina).
// Fechada até a mão aparecer; estala aberta, dá a volta por cima dos dedos, volta e fecha com um tranco.
const FLIP = [[0, PI, -PI], [0.17, PI, -PI], [0.3, 0.2, -2.1], [0.4, -0.55, -0.45], [0.56, -PI - 0.35, 0.4], [0.7, -2 * PI + 0.6, -1.7], [0.8, -2 * PI - 0.2, -0.55], [0.87, -2 * PI + 0.05, 0.08], [0.93, -2 * PI, 0], [1, -2 * PI, 0]];
// Inspeção, uma volta por ciclo, alternando: a lâmina roda em volta da mão; os cabos fecham e abrem de novo.
const TRICKS = [
  [[0, 0, 0], [0.2, -1.3, 0.9], [0.45, -PI - 0.3, 0.4], [0.66, -2 * PI + 0.9, -1.7], [0.84, -2 * PI - 0.12, -0.45], [1, -2 * PI, 0]],
  [[0, 0, 0], [0.16, 0.5, -1.4], [0.42, PI, -PI], [0.52, PI, -PI], [0.74, 0.7, -2.0], [0.88, -0.14, -0.4], [1, 0, 0]],
];
function poseButterfly(m, s) {
  poseSwing(m, s, BU); setPose(m.handR, GRIPS.butterfly.R);
  loosen(m.handR, s.action === 'inspect' ? 0.55 * s.raise : s.action === 'equip' ? 0.6 * (1 - smooth(0.78, 0.92, s.progress)) : 0); // solta os dedos enquanto o cabo dá a volta
  if (s.action === 'inspect') { const T = TRICKS[s.turn % 2]; m.parts.blade.rotation.x = key(T, s.progress, 1); m.parts.B.rotation.x = key(T, s.progress, 2); return; }
  const t = s.action === 'equip' ? s.progress : 1;
  m.parts.blade.rotation.x = key(FLIP, t, 1) + 2 * PI;
  let b = key(FLIP, t, 2);
  if (s.action === 'heavy') b -= 0.9 * smooth(0.02, 0.14, s.progress) * (1 - smooth(0.14, 0.28, s.progress)); // o cabo solto estala no preparo
  m.parts.B.rotation.x = b;
}

const hip = { p: [0.18, -0.145, -0.36], r: [0, 0, 0] };
export const MODELS = {
  m9: { build: buildM9, hip: { p: HIP.m9, r: [0, 0, 0] }, ads: null, pose: poseM9 },
  karambit: { build: buildKarambit, hip: { p: HIP.karambit, r: [0, 0, 0] }, ads: null, pose: poseKarambit },
  butterfly: { build: buildButterfly, hip: { p: HIP.butterfly, r: [0, 0, 0] }, ads: null, pose: poseButterfly },
};
