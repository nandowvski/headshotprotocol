// Mãos vazias. No Battle Royale os punhos ficam na guarda e o soco sai alternado, uma mão de cada vez; nos outros modos nada aparece.
import * as THREE from 'three';
import { FIST, buildHand } from './hands.js';
import { key } from './util.js';

const GUARD = [0.15, -0.135, -0.37], TURN = [0.3, 0.12, 1.25]; // da mão direita; a esquerda é o espelho
const CLOSED = [...FIST.slice(0, 1), 1.35, 1.6, 0.9, 0, 1.4, 1.6, 0.9, -0.03, 1.4, 1.6, 0.9, -0.08, 1.35, 1.6, 0.9, 0.3, 1.25, 1.1, 0.75, 0.9]; // punho bem fechado, polegar por cima dos dedos
// [t, x, y, z, arfagem, guinada, rolagem] somados à guarda. O braço vai reto e o punho gira até a palma ficar para baixo.
const PUNCH = [[0, 0, 0, 0, 0, 0, 0], [0.12, 0.03, -0.01, 0.07, 0.05, -0.1, -0.15], [0.36, -0.115, 0.07, -0.27, -0.28, 0.12, 0.35], [0.46, -0.12, 0.066, -0.26, -0.28, 0.14, 0.37], [1, 0, 0, 0, 0, 0, 0]];
const PULL = [[0, 0, 0, 0, 0, 0, 0], [0.36, 0.02, -0.02, 0.06, 0.08, 0, 0], [1, 0, 0, 0, 0, 0, 0]]; // a outra mão recua e protege
const RISE = [[0, 0, -0.16, 0.06, 0.5, 0, 0], [1, 0, 0, 0, 0, 0, 0]];

function build() {
  const root = new THREE.Group(), handR = buildHand(1, CLOSED), handL = buildHand(-1, CLOSED);
  root.add(handR, handL);
  return { root, parts: {}, handR, handL, muzzle: null, eject: null };
}
function put(hand, side, rows, t) {
  const a = [1, 2, 3, 4, 5, 6].map((c) => key(rows, t, c));
  hand.position.set((GUARD[0] + a[0]) * side, GUARD[1] + a[1], GUARD[2] + a[2]);
  hand.rotation.set(TURN[0] + a[3], (TURN[1] + a[4]) * side, (TURN[2] + a[5]) * side);
}
export const MODELS = {
  none: {
    build, hip: { p: [0, -0.02, 0], r: [0, 0, 0] }, ads: null,
    pose(m, s) {
      if (s.id === 'none') m.up = !!s.fists;
      m.handR.visible = m.handL.visible = !!m.up; if (!m.up) return;
      const hit = s.action === 'quick', left = (s.shotIndex ?? 0) % 2 === 0, t = s.progress, rest = s.action === 'equip' ? RISE : PULL, u = hit || s.action === 'equip' ? t : 0;
      put(m.handR, 1, hit && !left ? PUNCH : rest, u); put(m.handL, -1, hit && left ? PUNCH : rest, u);
    },
  },
};
