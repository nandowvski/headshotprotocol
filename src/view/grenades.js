// Granadas em primeira pessoa (he, flash e smoke) e o modelo leve que voa pelo mapa.
// O eixo da granada é Y, com a espoleta em cima; a mão direita a fecha pelo lado +X e a argola fica do lado -X, ao alcance da esquerda.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { matte } from '../look.js';
import { buildHand, grasp, RELAXED } from './hands.js';
import { GRIPS } from './maos.js';
import { piece, box, cyl, prism, turn, loft, mesh, mergePieces, place, setPose, attach, fingers, loosen, smooth } from './util.js';
import { soft } from './pistols.js';

const UP = [Math.PI / 2, 0, 0], PI = Math.PI; // UP: gira o torneado (eixo -Z) para +Y
const OLIVE = 0x59633b, OLIVE_DARK = 0x444c2f, YELLOW = 0xd9a92e, STEEL = 0x9aa3ab, DARK = 0x3a3e43, HOLE = 0x101214, GREY = 0x7d878f, GREY_LIGHT = 0x9aa4ab, BLUE = 0x2f8fc4, SMOKE = 0x6d7873, SMOKE_DARK = 0x4a5350, WHITE = 0xdfe3e0;
const R_HE = 0.0298, H_HE = 0.0365; // meio diâmetro e meia altura do corpo
const TOP = { he: 0.034, flash: 0.047, smoke: 0.046 }; // onde a espoleta começa

/** Corpo ovalado da explosiva: raio na altura y. */
const oval = (y) => R_HE * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y / H_HE), 2.5)), 1 / 2.1);
/** Torneado em pé: [[altura, raio], ...]. */
const lathe = (profile, color, n, finish) => turn(profile, color, undefined, UP, n, finish);
function egg(ys, color, n, grow = 0, finish = 'paint') { return loft(ys.map((y) => [0, 0, -y, oval(y) + grow, oval(y) + grow]), color, undefined, UP, n, finish); }

/** Faixa pintada: mesma malha do corpo, um fio acima, com normal radial para não parecer um anel inchado. */
function stripe(n, grow) {
  const p = egg([0.0095, 0.0175], YELLOW, n, grow);
  for (let i = 0; i < p.count * 3; i += 3) { const x = p.position[i], z = p.position[i + 2], l = Math.hypot(x, z, 0.007) || 1; p.normal[i] = x / l; p.normal[i + 1] = 0.007 / l; p.normal[i + 2] = z / l; }
  return p;
}
/** Espoleta, alavanca e suporte do pino. A alavanca desce pelo lado +Z, embaixo do polegar. */
function fuze(y, reach, low) {
  const p = [
    lathe(low ? [[y - 0.003, 0.0118], [y + 0.004, 0.0118], [y + 0.0045, 0.0092], [y + 0.0208, 0.0082], [y + 0.0208, 0.0001]] : [[y - 0.003, 0.0118], [y + 0.004, 0.0118], [y + 0.0045, 0.0098], [y + 0.011, 0.0098], [y + 0.0118, 0.0084], [y + 0.0195, 0.0084], [y + 0.0208, 0.0072], [y + 0.0208, 0.0001]], DARK, low ? 6 : 10, 'metal'),
  ];
  // alavanca: chapa dobrada, perfil [f,y] com f para -Z; por isso f negativo desce atrás
  const lever = [[0.0085, y + 0.0222], [-0.0135, y + 0.0222], [-0.0225, y + 0.0155], [-reach, y - 0.012], [-reach - 0.0006, y - 0.05], [-reach + 0.0014, y - 0.05], [-reach + 0.0018, y - 0.012], [-0.0206, y + 0.0142], [-0.0127, y + 0.0202], [0.0085, y + 0.0202]];
  p.push(low ? prism(lever, 0.0125, GREY_LIGHT, undefined, undefined, 0, 'steel') : soft(prism(lever, 0.0125, STEEL, undefined, undefined, 0.0005, 'steel')));
  if (!low) p.push(
    box(0.0024, 0.0085, 0.0095, STEEL, [0.0092, y + 0.0165, -0.001], undefined, 'steel'), box(0.0024, 0.0085, 0.0095, STEEL, [-0.0092, y + 0.0165, -0.001], undefined, 'steel'), // orelhas do pino
    cyl(0.0021, 0.0021, 0.0205, DARK, [0, y + 0.018, 0.0065], [0, PI / 2, 0], 6, 'metal'), // eixo da alavanca
    box(0.0038, 0.0005, 0.013, DARK, [0, y + 0.0224, 0.002], undefined, 'metal'), // vinco de reforço
  );
  return p;
}
function heBody(low) {
  const n = low ? 9 : 16;
  if (low) return [egg([-0.0355, -0.027, -0.008, 0.0095, 0.0175, 0.028, 0.0355], OLIVE, n), stripe(n, 0.0005)];
  return [
    egg([-0.0362, -0.0325, -0.025, -0.012, 0.0095, 0.0175, 0.0265, 0.034], OLIVE, n),
    lathe([[-0.0026, 0.0288], [-0.0022, 0.0306], [0.0004, 0.0306], [0.0008, 0.0288]], OLIVE_DARK, n, 'paint'), // emenda das duas metades
    stripe(n, 0.0003), // faixa: alto explosivo
    lathe([[-0.0372, 0.0001], [-0.0372, 0.0065], [-0.0352, 0.0075]], DARK, 8, 'metal'),
    // letreiro de lote: tracinhos claros pintados embaixo da emenda, no lado que a câmera vê
    ...[0, 1, 2, 3, 4].map((i) => { const a = -PI * 0.86 + i * 0.17, r = oval(-0.012) + 0.00025; return piece(new THREE.PlaneGeometry(0.0034, i === 2 ? 0.0026 : 0.0052), YELLOW, [Math.cos(a) * r, -0.012, -Math.sin(a) * r], [0, a + PI / 2, 0], undefined, 'paint'); }),
  ];
}
function flashBody(low) {
  const n = low ? 8 : 12, r = 0.0238, p = [
    lathe(low ? [[-0.048, 0.0001], [-0.048, 0.0262], [-0.037, 0.0262], [-0.037, r]] : [[-0.049, 0.0001], [-0.049, 0.0235], [-0.0465, 0.0264], [-0.0385, 0.0264], [-0.0365, r]], GREY_LIGHT, low ? 8 : n, 'steel'),
    lathe([[-0.0365, r], [0.0345, r]], GREY, n, 'steel'),
    lathe(low ? [[0.0345, 0.0262], [0.046, 0.0262], [0.048, 0.0001]] : [[0.0345, r], [0.036, 0.0264], [0.044, 0.0264], [0.0478, 0.022], [0.049, 0.011]], GREY_LIGHT, low ? 8 : n, 'steel'),
    lathe([[-0.0055, r + 0.0003], [0.0035, r + 0.0003]], BLUE, n, 'paint'),
  ];
  // furos do corpo: duas fileiras desencontradas, com borda escareada clara
  for (const [k, y] of [[0, -0.021], [1, 0.019]]) for (let i = 0; i < (low ? 5 : 7); i++) {
    const m = low ? 5 : 7, a = (i + k * 0.5 + 0.25) / m * PI * 2, at = (d) => [Math.cos(a) * d, y, Math.sin(a) * d], rot = [0, PI / 2 - a, 0];
    if (!low) p.push(piece(new THREE.CircleGeometry(0.0074, 8), GREY_LIGHT, at(r + 0.0002), rot, undefined, 'steel'));
    p.push(piece(new THREE.CircleGeometry(low ? 0.0066 : 0.0059, low ? 5 : 8), HOLE, at(r + 0.0005), rot, undefined, 'rubber'));
  }
  return p;
}
/** Fumaça: lata lisa, larga, cinza-esverdeada, com faixa clara e furos de saída no topo. */
function smokeBody(low) {
  const n = low ? 9 : 16, r = 0.0262, p = [
    lathe(low ? [[-0.05, 0.0001], [-0.05, r + 0.001], [-0.045, r + 0.001], [-0.045, r]] : [[-0.0515, 0.0001], [-0.0515, r - 0.003], [-0.0495, r + 0.0012], [-0.0455, r + 0.0012], [-0.044, r]], SMOKE_DARK, n, 'metal'),
    lathe([[-0.045, r], [0.037, r]], SMOKE, n, 'paint'),
    lathe(low ? [[0.037, r], [0.041, r + 0.001], [0.0445, r - 0.004], [0.047, 0.0001]] : [[0.037, r], [0.0375, r + 0.0012], [0.0405, r + 0.0012], [0.0435, r - 0.002], [0.046, 0.017], [0.047, 0.0001]], SMOKE_DARK, n, 'metal'),
    lathe([[0.012, r + 0.0003], [0.0215, r + 0.0003]], WHITE, n, 'paint'),
  ];
  if (!low) p.push(lathe([[-0.0265, r + 0.0003], [-0.0245, r + 0.0003]], WHITE, n, 'paint'));
  for (let i = 0; i < (low ? 4 : 6); i++) { const a = (i + 0.5) / (low ? 4 : 6) * PI * 2; p.push(piece(new THREE.CircleGeometry(0.0042, low ? 5 : 8), HOLE, [Math.cos(a) * (r + 0.0005), 0.0305, Math.sin(a) * (r + 0.0005)], [0, PI / 2 - a, 0], undefined, 'rubber')); }
  return p;
}
const BODY = { he: heBody, flash: flashBody, smoke: smokeBody };

/** Argola com o pino; origem no centro da argola, pino para +X. */
function ringPieces() {
  return [
    piece(new THREE.TorusGeometry(0.0118, 0.0011, 4, 13), STEEL, undefined, [0, 0.35, 0], undefined, 'steel'),
    cyl(0.0011, 0.0011, 0.026, STEEL, [0.0245, 0, -0.003], [0, PI / 2, 0], 5, 'steel'),
    piece(new THREE.TorusGeometry(0.0026, 0.0009, 3, 5), STEEL, [0.0125, 0, -0.0035], [PI / 2, 0, 0], undefined, 'steel'),
  ];
}

/* ---------- animação ---------- */
// Linhas [t, x,y,z, arfagem,guinada,rolagem] da mão direita com a granada (grupo `swing`), em relação ao repouso `hip`.
const READY = [0, 0, 0, 0.18, 0.72, -0.12];
const BELOW = [0.03, -0.36, 0.06, 0.75, 0.5, 0.1]; // fora da tela: fim do arremesso = começo do saque
const BACK = { long: [0.042, 0.085, 0.075, 0.62, 0.55, -0.42], short: [0.05, 0.004, 0.06, 0.72, 0.42, -0.2] }; // armada
const EQUIP = [[0, ...BELOW], [0.62, -0.004, 0.012, -0.01, 0.12, 0.76, -0.16], [1, ...READY]];
const PULL = {}, THROW = {};
for (const kind in BACK) PULL[kind] = [[0, ...READY], [0.38, -0.022, 0.012, -0.004, 0.16, 0.66, -0.06], [0.55, -0.012, 0.014, 0.004, 0.2, 0.7, -0.14], [1, ...BACK[kind]]];
/** Curvas dos dois arremessos, presas ao instante em que a granada sai da mão. */
function throwRows(releaseAt) {
  const r = releaseAt;
  THROW.long = [[0, ...BACK.long], [r * 0.3, 0.055, 0.11, 0.1, 0.85, 0.52, -0.46], [r, -0.06, 0.135, -0.16, -0.55, 0.42, -0.1], [r + 0.16, -0.15, 0.0, -0.19, -1.25, 0.5, 0.25], [r + 0.4, -0.15, -0.27, -0.06, -1.0, 0.6, 0.3], [1, ...BELOW]];
  THROW.short = [[0, ...BACK.short], [r * 0.35, 0.05, -0.04, 0.085, 0.85, 0.4, -0.18], [r, -0.03, 0.02, -0.13, 0.1, 0.5, -0.1], [r + 0.18, -0.055, 0.045, -0.17, 0.45, 0.6, -0.1], [r + 0.42, -0.03, -0.16, -0.07, 0.6, 0.6, 0], [1, ...BELOW]];
}
throwRows(CONFIG.weapons.he.releaseAt);

// Mão esquerda, em relação ao mesmo ponto: descansa fora da tela, busca a argola, puxa para a esquerda e desce com ela.
const REST_L = [-0.34, -0.3, 0.1, 0.3, -0.5, 0.2];
const LEFT = [[0, ...REST_L], [0.3, -0.12, 0.0, 0.03, 0.25, -0.35, 0.15], [0.55, -0.17, 0.045, 0.045, 0.2, -0.3, 0.3], [0.72, -0.27, -0.03, 0.07, 0.2, -0.4, 0.4], [0.95, ...REST_L], [1, ...REST_L]];
const GRAB = 0.36; // fração do 'pull' em que os dedos fecham na argola
const PINCH = new THREE.Vector3(-GRIPS.he.pinca[0], GRIPS.he.pinca[1], GRIPS.he.pinca[2]); // entre o polegar e o indicador da mão esquerda
const GRIP_ROT = [0.1, -0.85, 0.35];

function build(id) {
  const top = TOP[id], root = new THREE.Group(), swing = new THREE.Group(), nade = mesh([...BODY[id](false), ...fuze(top, id === 'he' ? 0.0312 : 0.0282, false)]);
  const ring = mesh(ringPieces()), handR = buildHand(1), handL = buildHand(-1);
  swing.rotation.order = 'YXZ';
  setPose(handR, GRIPS[id].R);
  swing.add(nade, handR);
  root.add(swing, ring, handL);
  handL.visible = false;
  // Onde a argola fica na granada, e onde a mão esquerda precisa estar para segurá-la.
  const seat = [-0.0345, top + 0.0165, 0.001, 0, 0, 0];
  const e = new THREE.Euler(...GRIP_ROT), q = new THREE.Quaternion().setFromEuler(e), h = new THREE.Vector3(seat[0], seat[1], seat[2]).sub(PINCH.clone().applyQuaternion(q));
  const grip = [h.x, h.y, h.z, ...GRIP_ROT];
  const back = new THREE.Euler().setFromQuaternion(q.clone().invert()); // argola vista da mão (a posição é PINCH)
  const pinched = [PINCH.x, PINCH.y, PINCH.z, back.x, back.y, back.z];
  return { root, parts: { swing, ring }, handR, handL, muzzle: null, eject: null, nade, seat, grip, pinched };
}

function pose(m, s) {
  const { swing, ring } = m.parts, t = s.progress, act = s.action, kind = s.throwKind === 'short' ? 'short' : 'long';
  let armed = false, held = !(s.mag <= 0), left = false;
  if (act === 'pull') {
    place(swing, PULL[kind], t);
    left = t < 0.96; held = true;
  } else if (act === 'hold') { setPose(swing, BACK[kind]); armed = held = true; }
  else if (act === 'throw') { place(swing, THROW[kind], t); armed = true; held = t < CONFIG.weapons[m.id].releaseAt; }
  else place(swing, EQUIP, act === 'equip' ? t : 1);
  m.nade.visible = held;
  setPose(m.handR, GRIPS[m.id].R); if (act === 'throw') loosen(m.handR, smooth(CONFIG.weapons[m.id].releaseAt - 0.04, CONFIG.weapons[m.id].releaseAt + 0.06, t)); // a mão abre ao largar
  m.handL.visible = left;
  if (left) {
    place(m.handL, LEFT, t);
    grasp(m.handL, RELAXED); fingers(m.handL, GRIPS.he.pinca, smooth(0.1, GRAB, t)); // a pinça fecha na argola e não solta mais
    attach(m.handL, swing, m.grip, smooth(0.04, GRAB, t) * (1 - smooth(GRAB + 0.05, 0.7, t)));
  } else setPose(m.handL, REST_L);
  // A argola fica na granada até os dedos fecharem; depois vai embora com a mão esquerda.
  const taken = armed || (act === 'pull' && t >= GRAB);
  attach(ring, taken ? m.handL : swing, taken ? m.pinched : m.seat, 1);
  ring.visible = taken ? left : held;
}

const hip = { p: [0.135, -0.125, -0.36], r: [0, 0, 0] };
export const MODELS = {
  he: { build: () => build('he'), hip, ads: null, pose, freeze: true },
  smoke: { build: () => build('smoke'), hip, ads: null, pose, freeze: true },
  flash: { build: () => build('flash'), hip, ads: null, pose, freeze: true }, // freeze: ao guardar, para no gesto em que estava (a mão vazia não volta cheia)
};

/* ---------- modelo do cenário ---------- */
const WORLD_HEIGHT = 0.12, worldGeo = {};
/** Granada que voa e quica: um Mesh novo por chamada, com geometria e material divididos. Origem no meio, espoleta para +Y. */
export function worldModel(id) {
  let g = worldGeo[id];
  if (!g) {
    g = worldGeo[id] = mergePieces([...BODY[id](true), ...fuze(TOP[id], id === 'he' ? 0.0312 : 0.0282, true)]);
    g.deleteAttribute('finish');
    g.computeBoundingBox();
    const b = g.boundingBox, k = WORLD_HEIGHT / (b.max.y - b.min.y);
    g.translate(0, -(b.max.y + b.min.y) / 2, 0).scale(k, k, k);
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
  return new THREE.Mesh(g, matte(0xffffff, { vertexColors: true }));
}
