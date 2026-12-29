// C4 em primeira pessoa, no chão e plantada: três blocos de explosivo presos por fita, painel com teclado, visor e luz.
// Eixos: +Y é a face do teclado, -Z a frente (fios e antena). Origem no meio do pacote.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { matte } from '../look.js';
import { buildHand, chain } from './hands.js';
import { GRIPS } from './maos.js';
import { box, cyl, prism, loft, piece, mesh, mergePieces, place, placeHand, setPose, key, smooth, bump } from './util.js';

const CLAY = 0xc9b48a, CLAY_DARK = 0xb09a70, TAPE = 0x2a2c2f, CASE = 0x3b4038, CASE_LIGHT = 0x565c4f, KEY = 0xd6d2c4, KEY_RED = 0xb8402f, KEY_GREEN = 0x5d8a48, LCD = 0x9fbf86, COPPER = 0xb8763a, RED = 0xb23a2c, BLUE = 0x2f6fa8, YELLOW = 0xd9a92e;
export const LED = [0.0405, 0.0365, -0.0285]; // onde fica a luz
const PAD = { x: -0.003, z: 0.024, dx: 0.0135, dz: 0.0125, y: 0.0325 };
// Ordem das teclas do código: [coluna, linha]
const CODE = [[0, 1], [2, 0], [1, 2], [0, 0], [2, 2], [1, 1], [2, 3]];

/** Fio dobrado: tubo por pontos. */
function wire(points, color, r = 0.0017, seg = 9) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return piece(new THREE.TubeGeometry(curve, seg, r, 5), color, undefined, undefined, undefined, 'rubber');
}
function body(low) {
  const p = [], bev = low ? 0 : 0.004;
  for (const x of [-0.048, 0, 0.048]) { // blocos: perfil comprido no eixo Z
    p.push(prism([[-0.082, -0.026], [0.082, -0.026], [0.082, 0.018], [-0.082, 0.018]], 0.0455, CLAY, [x, 0, 0], undefined, bev, 'paint'));
    if (!low) p.push(prism([[-0.0826, -0.012], [0.0826, -0.012], [0.0826, 0.002], [-0.0826, 0.002]], 0.03, CLAY_DARK, [x, 0, 0], undefined, 0, 'paint')); // rótulo nas pontas
  }
  for (const z of [-0.061, 0.0655]) p.push(box(0.1475, 0.0462, 0.021, TAPE, [0, -0.004, z], undefined, 'rubber')); // fita
  p.push(
    prism([[-0.05, 0.016], [0.046, 0.016], [0.046, 0.026], [0.04, 0.0305], [-0.046, 0.0305], [-0.05, 0.027]], 0.104, CASE, [0, 0, 0], undefined, low ? 0 : 0.003, 'polymer'),
    box(0.062, 0.003, 0.0195, TAPE, [-0.0125, 0.0315, -0.0265], undefined, 'polymer'), // moldura do visor
    box(0.056, 0.0012, 0.0145, LCD, [-0.0125, 0.0333, -0.0265], undefined, 'paint'),
    cyl(0.0062, 0.0062, 0.004, TAPE, [LED[0], 0.032, LED[2]], [Math.PI / 2, 0, 0], low ? 6 : 10, 'metal'), // base da luz
  );
  for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) p.push(box(0.0106, 0.0034, 0.0094, r === 3 && c === 0 ? KEY_RED : r === 3 && c === 2 ? KEY_GREEN : KEY, [PAD.x + (c - 1.8) * PAD.dx, PAD.y, PAD.z + (r - 1.9) * PAD.dz], undefined, 'polymer'));
  p.push(box(0.021, 0.0034, 0.041, CASE_LIGHT, [0.0365, 0.0318, 0.0205], undefined, 'polymer')); // tampa da bateria
  if (!low) {
    for (let i = 0; i < 4; i++) p.push(box(0.016, 0.0008, 0.0022, TAPE, [0.0365, 0.0338, 0.0065 + i * 0.0085], undefined, 'polymer'));
    for (const [x, z] of [[-0.046, -0.044], [0.046, -0.044], [-0.046, 0.044], [0.046, 0.044]]) p.push(cyl(0.0022, 0.0022, 0.002, 0x9aa3ab, [x, 0.031, z], [Math.PI / 2, 0, 0], 6, 'steel'));
    // dígitos do visor: sete traços escuros
    for (let i = 0; i < 4; i++) for (const [dx, dz, w, d] of [[0, -0.0045, 0.006, 0.0013], [0, 0, 0.006, 0.0013], [0, 0.0045, 0.006, 0.0013], [-0.0032, 0.0022, 0.0013, 0.0045], [0.0032, -0.0022, 0.0013, 0.0045]]) p.push(box(w, 0.0004, d, 0x2c3a26, [-0.0315 + i * 0.0118 + (i > 1 ? 0.004 : 0) + dx, 0.0341, -0.0265 + dz], undefined, 'paint'));
  }
  const n = low ? 5 : 9;
  p.push(
    wire([[-0.045, 0.022, -0.05], [-0.056, 0.034, -0.068], [-0.05, 0.026, -0.086], [-0.048, 0.004, -0.083]], RED, 0.002, n),
    wire([[-0.012, 0.022, -0.05], [-0.004, 0.038, -0.069], [0.002, 0.026, -0.088], [0, 0.004, -0.083]], BLUE, 0.002, n),
    wire([[0.03, 0.022, -0.05], [0.043, 0.036, -0.066], [0.052, 0.027, -0.087], [0.048, 0.004, -0.083]], YELLOW, 0.002, n),
  );
  if (!low) for (const x of [-0.048, 0, 0.048]) p.push(cyl(0.0042, 0.0042, 0.011, COPPER, [x, 0.003, -0.086], undefined, 7, 'brass')); // detonadores
  return p;
}
const glowMaterial = () => new THREE.MeshBasicMaterial({ color: 0x5a1410, toneMapped: false });
const bulb = () => new THREE.SphereGeometry(0.0052, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);

/* ---------- animação ---------- */
const { taps, arm } = CONFIG.weapons.c4.plantPhases;
const HELD = [0, 0, 0, 0.62, -0.1, 0.04], BELOW = [0, -0.26, 0.05, 0.2, 0, 0.2];
const EQUIP = [[0, ...BELOW], [0.6, 0, 0.01, 0, 0.68, -0.08, 0.02], [1, ...HELD]];
const PLANT = [[0, ...HELD], [0.1, -0.015, 0.035, 0.02, 0.86, 0, 0], [arm - 0.03, -0.015, 0.035, 0.02, 0.86, 0, 0], [0.9, -0.01, -0.06, -0.05, 0.5, 0, 0], [1, -0.01, -0.2, -0.07, 0.2, 0, 0]];
const SIDE = GRIPS.c4.R; // mão direita segurando a lateral
const TYPE = [0.02, 0.25, 0.35, 0.2, 0, 1.15, 1.35, 0.7, -0.03, 1.2, 1.4, 0.75, -0.08, 1.2, 1.35, 0.7, 0.5, 0.8, 0.9, 0.4, 0.5], TIP = chain(TYPE, 0).P[3]; // indicador esticado e a ponta dele, no espaço da mão
const OVER = [-0.62, 0.35, 0.1];

function build() {
  const root = new THREE.Group(), swing = new THREE.Group(), pack = mesh(body(false));
  const light = new THREE.Mesh(bulb(), glowMaterial());
  light.position.set(...LED);
  const handR = buildHand(1), handL = buildHand(-1);
  setPose(handL, GRIPS.c4.L);
  swing.add(pack, light, handL, handR);
  root.add(swing);
  // Pose da mão com o dedo sobre cada tecla.
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...OVER)), tip = new THREE.Vector3(...TIP).applyQuaternion(q);
  const keys = CODE.map(([c, r]) => [PAD.x + (c - 1.8) * PAD.dx - tip.x, PAD.y + 0.004 - tip.y, PAD.z + (r - 1.9) * PAD.dz - tip.z]);
  // Caminho inteiro: sai da lateral, vai de tecla em tecla e volta. A descida em cada toque é somada na pose.
  const rows = [[0, ...SIDE], ...taps.flatMap((t, i) => { const a = [...keys[i], ...OVER, ...TYPE]; return [[t - 0.028, ...a], [t + 0.02, ...a]]; }), [arm + 0.02, ...SIDE], [1, ...SIDE]];
  return { root, parts: { swing }, handR, handL, muzzle: null, eject: null, light, rows };
}
const OFF = new THREE.Color(0x5a1410), ON = new THREE.Color(0xff3a22);
function pose(m, s) {
  const { swing } = m.parts, t = s.progress;
  let lit = 0;
  if (s.action === 'plant') {
    place(swing, PLANT, t); placeHand(m.handR, m.rows, t);
    let press = 0;
    for (const at of taps) press = Math.max(press, bump(at - 0.022, at + 0.022, t));
    m.handR.position.y += 0.011 * (1 - press) * smooth(0.04, 0.12, t) * (1 - smooth(arm - 0.06, arm, t));
    lit = t >= arm ? 1 : press * 0.6;
  } else {
    place(swing, EQUIP, s.action === 'equip' ? t : 1); setPose(m.handR, SIDE);
    if (s.action === 'inspect') { swing.rotation.y += Math.sin(t * Math.PI * 2) * 0.5; swing.rotation.x += key(TURN, t, 1); }
  }
  m.light.material.color.lerpColors(OFF, ON, lit);
}
const TURN = [[0, 0], [0.3, -0.45], [0.7, 0.35], [1, 0]];
const hip = { p: [0.04, -0.118, -0.36], r: [0, 0, 0] };
export const MODELS = { c4: { build, hip, ads: null, pose, freeze: true } };

/* ---------- modelo do cenário ---------- */
let worldGeo = null;
/** C4 do chão: { mesh, light } com a base em y = 0. A luz tem material próprio (color) para piscar. */
export function worldBomb() {
  if (!worldGeo) { worldGeo = mergePieces(body(true)); worldGeo.deleteAttribute('finish'); worldGeo.translate(0, 0.027, 0); worldGeo.computeBoundingSphere(); }
  const m = new THREE.Mesh(worldGeo, matte(0xffffff, { vertexColors: true })), light = new THREE.Mesh(bulb(), glowMaterial());
  light.position.set(LED[0], LED[1] + 0.027, LED[2]); light.scale.setScalar(1.6);
  m.add(light); m.scale.setScalar(1.25); // um pouco maior que na mão, para achar no chão
  return { mesh: m, light };
}
export const lightColor = (light, k) => light.material.color.lerpColors(OFF, ON, k);
