// Mão com luva tática + antebraço. A mão fecha em volta do eixo Y local (indicador em +Y, dedos na frente, em -Z);
// a palma fica do lado `side` e o punho sai para +Z. O antebraço (userData.arm) é apontado para o cotovelo pelo rig.
import * as THREE from 'three';
import { PALETTE } from '../look.js';
import { mesh, piece, loft, turn } from './util.js';

const KNIT = 0x3b3f3d, LEATHER = PALETTE.glove, SHELL = PALETTE.black, SLEEVE = PALETTE.sleeve, CUFF = 0x4b513a;
const _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

let simple = false; // true só enquanto monta a versão leve (qualidade Baixo)
/** Falange: cápsula entre dois pontos. */
function limb(a, b, r, color, finish = 'cloth', seg = 7) {
  if (simple) seg = 5;
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CapsuleGeometry(r, _d.length(), simple ? 1 : 2, seg);
  g.applyQuaternion(_q.setFromUnitVectors(_up, _d.normalize()));
  return piece(g, color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], undefined, undefined, finish);
}
// Medidas da mão direita: [x, z] das juntas dos dedos, anéis da palma e pontos do polegar.
const FIST = {
  joints: [[0.031, -0.01], [0.024, -0.03], [-0.003, -0.036], [-0.02, -0.02]],
  palm: [[0.021, -0.011, 0.058, 0.02, 0.021], [0.024, -0.007, 0.038, 0.0175, 0.03], [0.028, -0.002, 0.014, 0.0145, 0.038], [0.029, -0.001, -0.005, 0.0125, 0.039], [0.027, -0.001, -0.015, 0.008, 0.034]],
  thumb: [[0.018, 0.012, 0.036], [0.003, 0.036, 0.027], [-0.016, 0.043, 0.011], [-0.021, 0.043, -0.012]],
};
const WIDE = { // aberta em volta de algo grosso (guarda-mão, carregador)
  joints: [[0.04, -0.014], [0.033, -0.034], [0.009, -0.043], [-0.011, -0.036]],
  palm: [[0.035, -0.011, 0.058, 0.02, 0.021], [0.038, -0.007, 0.038, 0.017, 0.03], [0.041, -0.002, 0.014, 0.0135, 0.038], [0.041, -0.001, -0.007, 0.012, 0.039], [0.038, -0.001, -0.018, 0.008, 0.034]],
  thumb: [[0.034, 0.012, 0.034], [0.022, 0.03, 0.04], [0.002, 0.04, 0.041], [-0.015, 0.044, 0.034]],
};
const TRIGGER = [[0.031, 0.034, -0.01], [0.026, 0.047, -0.038], [0.014, 0.057, -0.054], [-0.001, 0.059, -0.057]]; // indicador esticado até o gatilho
const RADIUS = [0.0096, 0.0099, 0.0095, 0.0083];

function geometry(side, wide, trigger, light) {
  simple = light;
  const round = light ? 7 : 12, folded = light ? 4 : 12;
  const S = wide ? WIDE : FIST, m = (p) => [p[0] * side, p[1], p[2]], hand = [];
  hand.push(loft(S.palm.map((r) => [r[0] * side, r[1], r[2], r[3], r[4]]), KNIT, undefined, undefined, light ? 7 : 10, 'cloth'));
  for (let i = 0; i < 4; i++) {
    const y = 0.031 - i * 0.0205, r = RADIUS[i];
    const j = trigger && i === 0 ? TRIGGER : S.joints.map(([x, z], k) => [x, y - k * 0.0008, z + (i === 3 ? 0.002 : 0)]);
    hand.push(limb(m(j[0]), m(j[1]), r, KNIT), limb(m(j[1]), m(j[2]), r * 0.94, KNIT), limb(m(j[2]), m(j[3]), r * 0.88, LEATHER, 'rubber'));
    // concha rígida sobre o nó do dedo e plaquinha na falange
    const k = S.joints[0], n = S.joints[1];
    hand.push(piece(new THREE.SphereGeometry(1, light ? 5 : 8, light ? 3 : 5), SHELL, m([k[0] + 0.0065, y, k[1] + 0.002]), [0, -0.25 * side, 0], [0.0072, 0.0098, 0.0125], 'polymer'));
    if (!light && !(trigger && i === 0)) hand.push(piece(new THREE.SphereGeometry(1, 6, 4), SHELL, m([(k[0] + n[0]) / 2 + 0.0062, y, (k[1] + n[1]) / 2 - 0.003]), [0, -0.35 * side, 0], [0.0048, 0.0066, 0.0075], 'polymer'));
  }
  hand.push(limb(m([S.joints[0][0] + 0.0035, 0.029, S.joints[0][1] + 0.006]), m([S.joints[0][0] + 0.0035, -0.028, S.joints[0][1] + 0.006]), 0.0068, SHELL, 'polymer', 6)); // barra que une as conchas
  const t = S.thumb.map(m);
  hand.push(limb(t[0], t[1], 0.0135, KNIT), limb(t[1], t[2], 0.0108, KNIT), limb(t[2], t[3], 0.0096, LEATHER, 'rubber'));

  // antebraço: nasce no pulso e segue para +Z; a manga tem dobras de tecido
  const folds = [];
  for (let i = 0; i <= folded; i++) {
    const u = i / folded, r = 0.031 + 0.019 * Math.min(1, u * 1.7) + (i % 2 ? 0.0022 : -0.0012) * (1 - u * 0.5);
    folds.push([Math.sin(i * 2.1) * 0.0016, Math.cos(i * 1.7) * 0.0016, 0.082 + u * 0.42, r, r * 0.95]);
  }
  const arm = [
    loft([[0, 0, -0.012, 0.014, 0.014], [0, 0, 0.0, 0.0205, 0.021], [0, 0, 0.03, 0.0235, 0.0245], [0, 0, 0.068, 0.0275, 0.028], [0, 0, 0.09, 0.0285, 0.0285]], KNIT, undefined, undefined, round, 'cloth'),
    ...(light ? [] : [turn([[-0.049, 0.0255], [-0.047, 0.0278], [-0.029, 0.0262], [-0.027, 0.024]], SHELL, undefined, undefined, round, 'rubber')]), // tira de velcro
    piece(new THREE.BoxGeometry(0.004, 0.017, 0.014), LEATHER, [0.0265 * side, 0.004, 0.038], undefined, undefined, 'polymer'),
    turn([[-0.098, 0.031], [-0.096, light ? 0.037 : 0.0345], [-0.08, light ? 0.0355 : 0.0335], [-0.077, 0.027]], CUFF, undefined, undefined, round, 'cloth'), // punho da manga
    loft(folds, SLEEVE, undefined, undefined, round, 'cloth'),
  ];
  simple = false;
  return { hand: mesh(hand), arm: mesh(arm) };
}
const shared = {};
/** side: 1 direita, -1 esquerda; wide = aberta para guarda-mão; trigger = indicador esticado até o gatilho. */
export function buildHand(side = 1, wide = false, trigger = false) {
  const key = `${side}${wide}${trigger}`;
  const src = shared[key] ??= geometry(side, wide, trigger, false), light = shared[key + 'leve'] ??= geometry(side, wide, trigger, true);
  const g = new THREE.Group(), hand = src.hand.clone(), arm = src.arm.clone();
  hand.userData.levels = [light.hand.geometry, src.hand.geometry]; // [Baixo, Médio e Alto]: o rig escolhe em setQuality
  arm.userData.levels = [light.arm.geometry, src.arm.geometry];
  arm.position.set((wide ? 0.034 : 0.02) * side, -0.012, 0.05);
  arm.rotation.set(0.5, 0, 0);
  g.add(hand, arm);
  g.userData.arm = arm;
  return g;
}
