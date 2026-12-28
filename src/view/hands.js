// Mão enluvada + antebraço. A mão fecha em volta do eixo Y local (indicador em +Y, dedos na frente, em -Z);
// a palma fica do lado `side` e o punho sai para +Z. O antebraço (userData.arm) é apontado para o cotovelo pelo rig.
import * as THREE from 'three';
import { PALETTE } from '../look.js';
import { mesh, piece, cyl } from './util.js';

const GLOVE = PALETTE.cream, PAD = PALETTE.coral, SLEEVE = PALETTE.plum;
let shared = null;
function geometry(side, wide) {
  const cap = (r, l, color, p, rot, s) => piece(new THREE.CapsuleGeometry(r, l, 2, 7), color, p, rot, s);
  const x = side, hand = [];
  if (wide) { // mão aberta em volta de algo grosso (guarda-mão, carregador): raio ~27 mm
    hand.push(cap(0.026, 0.036, GLOVE, [0.036 * x, -0.002, 0.012], [0.05, 0, 0], [0.62, 1, 1.25]));
    hand.push(cap(0.012, 0.032, PAD, [0.05 * x, 0.002, 0.004], [0.05, 0, 0], [0.6, 1, 1.35]));
    for (let i = 0; i < 4; i++) {
      const y = 0.033 - i * 0.0215, r = i === 3 ? 0.0098 : 0.0112;
      hand.push(cap(r, 0.024, GLOVE, [0.022 * x, y, -0.031], [0, 0.5 * x, Math.PI / 2]));
      hand.push(cap(r * 0.95, 0.02, GLOVE, [-0.006 * x, y - 0.001, -0.036], [0, -0.35 * x, Math.PI / 2]));
    }
    hand.push(cap(0.0125, 0.026, GLOVE, [0.022 * x, 0.022, 0.036], [0, 0, 1.2 * x]));
    hand.push(cap(0.0112, 0.022, GLOVE, [-0.006 * x, 0.03, 0.036], [0, -0.2 * x, 1.3 * x]));
  } else {
    // palma e dorso
    hand.push(cap(0.025, 0.034, GLOVE, [0.02 * x, -0.002, 0.014], [0.12, 0, 0], [0.82, 1, 1.25]));
    hand.push(cap(0.012, 0.03, PAD, [0.037 * x, 0.004, 0.006], [0.12, 0, 0], [0.7, 1, 1.25])); // reforço no dorso
    // quatro dedos dobrados: falange de fora e ponta voltando para dentro
    for (let i = 0; i < 4; i++) {
      const y = 0.031 - i * 0.0205, r = i === 3 ? 0.0092 : 0.0105;
      hand.push(cap(r, 0.026, GLOVE, [0.011 * x, y, -0.026], [0, 0.35 * x, Math.PI / 2]));
      hand.push(cap(r * 0.95, 0.014, GLOVE, [-0.017 * x, y - 0.001, -0.017], [0, -0.85 * x, Math.PI / 2]));
    }
    // polegar por cima, do outro lado
    hand.push(cap(0.0115, 0.024, GLOVE, [0.006 * x, 0.041, 0.016], [0.5, 0, 0.95 * x]));
    hand.push(cap(0.0105, 0.018, GLOVE, [-0.018 * x, 0.044, -0.004], [1.25, 0, 0.25 * x]));
  }
  // antebraço: nasce no pulso e segue para +Z
  const arm = [
    piece(new THREE.SphereGeometry(0.026, 8, 6), GLOVE),
    cyl(0.027, 0.034, 0.045, GLOVE, [0, 0, 0.026], undefined, 10),
    cyl(0.038, 0.04, 0.02, PAD, [0, 0, 0.055], undefined, 10),
    cyl(0.036, 0.054, 0.44, SLEEVE, [0, 0, 0.285], undefined, 10),
    cyl(0.043, 0.045, 0.016, 0x5f2b73, [0, 0, 0.085], undefined, 10),
  ];
  return { hand: mesh(hand), arm: mesh(arm) };
}
export function buildHand(side = 1, wide = false) { // 1 direita, -1 esquerda; wide = mão aberta para guarda-mão
  shared ??= {};
  const src = shared[side + (wide ? 'w' : '')] ??= geometry(side, wide);
  const g = new THREE.Group();
  g.add(src.hand.clone());
  const arm = src.arm.clone();
  arm.position.set((wide ? 0.034 : 0.02) * side, -0.012, 0.05);
  arm.rotation.set(0.5, 0, 0);
  g.add(arm);
  g.userData.arm = arm;
  return g;
}
