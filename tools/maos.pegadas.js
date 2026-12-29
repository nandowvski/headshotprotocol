// Onde e como cada mão segura cada arma (x = lado, y = altura, -z = frente). tools/maos.js faz o encaixe.
import * as THREE from 'three';
import { MODELS as RIFLES } from '../src/view/rifles.js';
import { MODELS as PISTOLS } from '../src/view/pistols.js';
import { MODELS as KNIVES } from '../src/view/knives.js';
import { MODELS as GRENADES } from '../src/view/grenades.js';
import { MODELS as BOMB } from '../src/view/bomb.js';
import { buildHand } from '../src/view/hands.js';
import { makeEnvironment } from '../src/view/util.js';
import { field, fit, pinch } from './maos.js';

const DEFS = { ...RIFLES, ...PISTOLS, ...KNIVES, ...GRENADES, ...BOMB };
// Mão direita no punho: palma do lado direito, membrana do polegar atrás, polegar cruzando para o esquerdo e indicador no gatilho.
const grip = (trigger, o = {}) => ({ side: 1, F: [0.1, -0.28, -0.95], P: [-1, 0, -0.1], at: [0, 0.004, 0.02], c: 0, push: [['P'], ['F', 1, 0.05], ['P', 1, 0.01]], stiff: 200, point: { to: trigger }, thumb: [0.35, 0.75, 0.9], thumbTo: [-0.022, 0.03, 0], ...o });
// Mão esquerda por baixo do guarda-mão, polegar no lado esquerdo e dedos subindo pelo direito.
const under = (at, o = {}) => ({ side: -1, F: [0.75, 0.42, -0.5], P: [-0.36, 0.85, 0.2], at, thumb: [0.7, 0.2, 0.3], ...o });
const mag = (at, o = {}) => ({ side: -1, F: [0.3, 0.25, -0.9], P: [0.95, 0, 0.3], at, thumb: [0.5, 0.35, 0.5], ...o }); // em volta do carregador, pela esquerda
const fore = (at, o = {}) => ({ side: -1, F: [0.15, -0.05, -0.97], P: [0.98, 0, 0.15], at, c: 0, thumb: [0.4, 0.6, 0.8], ...o }); // empunhadura vertical da frente
const over = (at, o = {}) => ({ side: -1, F: [0.85, 0.05, -0.5], P: [0.05, -1, 0], at, c: -0.005, thumb: [0.5, 0.3, 0.5], ...o }); // por cima da arma, dedos na alavanca
const hook = (at, o = {}) => ({ side: -1, F: [0.2, 0.2, -0.96], P: [0.97, -0.1, 0.2], at, c: -0.045, turn: 0.2, thumb: [0.5, 0.4, 0.5], ...o }); // alavanca do lado esquerdo, puxada com os dedos na frente dela
const knob = (at, o = {}) => ({ side: 1, F: [-0.15, -0.05, -0.98], P: [-0.15, -0.98, 0], at, c: -0.012, back: 0.04, stiff: 200, thumb: [0.5, 0.6, 0.6], ...o }); // ferrolho manual
const CURLED = [0.75, 0.7, 0.5];
// Pistola com as duas mãos: a esquerda fecha por cima dos dedos da direita, polegares apontando para a frente.
const pistol = (trigger, y = 0, top = 0.062) => ({
  R: grip(trigger, { turn: 0, at: [0, -0.016 + y, 0.016], thumb: [0.3, 0.5, 0.7], thumbTo: [-0.024, 0.022 + y, -0.02] }),
  L: { side: -1, overR: true, F: [0.2, -0.3, -0.93], P: [0.97, 0, 0.2], at: [0, -0.022 + y, 0.0], c: 0.005, stiff: 120, thumb: [0.3, 0.3, 0.5], thumbTo: [-0.03, 0.014 + y, -0.05] },
  mag: under([0, -0.05 + y, 0.02], { F: [0.6, 0.12, -0.78], P: [-0.15, 0.98, 0.1] }),
  bolt: over([-0.008, top - 0.006, 0.018], { F: [0.68, 0.55, -0.48], P: [0.68, -0.73, 0.05] }),
});
// Faca e granada: a mão fica como estava na peça (rot), só encosta e fecha.
const held = (rot, at, o = {}) => ({ side: 1, rot, at, c: -0.002, back: 0.05, turn: 0.2, thumb: [0.3, 0.8, 0.8], ...o });
const NADE = { R: held([0, 0, 0], [0, -0.004, 0], { thumb: [0.7, 0.8, 0.8], turn: 0.3 }) };
const tray = (k) => ({ side: k, F: [-0.75 * k, 0, -0.65], P: [0.1 * k, 0.98, 0.1], at: [0.052 * k, -0.027, 0.025], thumb: [0.8, 0.2, 0.3], thumbTo: [0.07 * k, 0.03, -0.01] }); // caixa apoiada nas duas palmas
const HUG = [-0.034, 0.004, -0.012]; // ponta do polegar por cima dos dedos fechados, no espaço da mão
export const SPEC = {
  m9: { R: held([1.119, -0.5917, 2.8772], [0, 0, 0.004], { hug: HUG }) },
  karambit: { R: held([-2.359, -0.778, 2.527], [-0.004, 0, 0.004], { ring: [0, 0, 0.052], index: [0.2, 1.2, 1.6, 1], hug: HUG }) },
  butterfly: { R: held([1.119, -0.5917, 2.8772], [-0.0012, -0.0016, 0.004], { hug: HUG }) },
  he: NADE, flash: NADE, smoke: NADE,
  c4: { R: tray(1), L: tray(-1) },
  r9: pistol([0.002, 0.018, -0.043]), glock: pistol([0.002, 0.018, -0.041]), usp: pistol([0.002, 0.018, -0.045]), fiveseven: pistol([0.002, 0.018, -0.048]), deagle: pistol([0.002, 0.018, -0.05], -0.002, 0.07),
  python: { R: grip([0.002, 0.0035, -0.028], { at: [0, -0.024, 0.016], thumbTo: [-0.02, 0.004, -0.01] }), L: pistol([0, 0, 0], -0.018).L },
  ak47: { R: grip([0.002, 0.036, -0.0415]), L: under([0, 0.078, -0.325]), mag: mag([0, -0.045, -0.147]), bolt: over([0.005, 0.12, -0.15]) },
  m4: { R: grip([0.002, 0.033, -0.0355]), fill: [0.092, -0.22, -0.39, 0.0225], L: under([0, 0.09, -0.305]), mag: mag([0, -0.045, -0.11]), bolt: over([0, 0.12, 0.062]) },
  parafal: { R: grip([0.002, 0.032, -0.0315], { open: [, CURLED, CURLED, CURLED] }), L: under([0, 0.088, -0.32]), mag: mag([0, -0.03, -0.102]), bolt: hook([-0.016, 0.1, -0.187]) },
  awp: { R: grip([0.002, 0.02, -0.0375]), L: under([0, 0.06, -0.27]), mag: under([0, -0.01, -0.14]), boltR: knob([0.06, 0.086, 0.054]) },
  galil: { R: grip([0.002, 0.034, -0.0415]), L: under([0, 0.078, -0.32]), mag: mag([0, -0.052, -0.158]), bolt: over([0.005, 0.12, -0.18]) },
  sg553: { R: grip([0.002, 0.032, -0.0335]), L: under([0, 0.085, -0.29]), mag: mag([0, -0.048, -0.116]), bolt: over([0.005, 0.12, -0.12]) },
  aug: { R: grip([0.002, 0.034, -0.0425], { at: [0, -0.002, 0.022], open: [, CURLED, CURLED, CURLED] }), L: fore([0, 0.01, -0.204]), mag: mag([0, -0.075, 0.166], { start: [0.45, 0.6, 0.4] }), bolt: hook([-0.014, 0.098, -0.141]) },
  scout: { R: grip([0.002, 0.024, -0.0375]), L: under([0, 0.062, -0.26]), mag: under([0, -0.01, -0.135]), boltR: knob([0.054, 0.083, 0.054]) },
  mac10: { R: grip([0.002, 0.027, -0.0335]), L: fore([0, 0.004, -0.123]), mag: mag([0, -0.1, 0.021]), bolt: over([0, 0.12, -0.066]) },
  mp8: { R: grip([0.002, 0.028, -0.0355]), L: fore([0, 0.002, -0.119]), mag: mag([0, -0.097, 0.024]), bolt: over([0, 0.12, 0.118]) },
};
const idle = { action: 'idle', progress: 0, shotAge: 9, ads: 0, mag: 5, id: '', throwKind: 'long' }, zero = () => ({ px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 });
export function run(ids, G) {
  const out = {}, built = {};
  for (const id of ids ?? Object.keys(SPEC)) {
    const def = DEFS[id], m = def.build(), g = out[id] = {}, t0 = performance.now(); m.id = id; m.pose = def.pose; def.pose(m, idle, zero());
    const hands = [m.handR, m.handL], solid = []; hands.forEach((h) => h?.removeFromParent());
    const home = m.nade || m.parts.swing ? m.parts.swing : m.root; if (m.parts.finger) m.parts.finger.removeFromParent();
    home.position.set(0, 0, 0); home.rotation.set(0, 0, 0); home.traverse((o) => { if (o.isMesh && o.visible) solid.push(o); });
    if (SPEC[id].fill) { const [y, z0, z1, rad] = SPEC[id].fill, f = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, z0 - z1, 24)); f.rotation.x = Math.PI / 2; f.position.set(0, y, (z0 + z1) / 2); m.root.add(f); solid.push(f); queueMicrotask(() => f.removeFromParent()); }
    const box = [[-0.08, -0.17, -0.42], [0.09, 0.2, 0.24]], sdf = field(solid, home, ...box); let both = sdf;
    for (const k in SPEC[id]) {
      if (k === 'fill') continue;
      const s = SPEC[id][k]; g[k] = fit(s.overR ? both : sdf, s);
      if (k === 'R' && SPEC[id].L?.overR) { const h = buildHand(1, g.R.pose.slice(6)); h.children[1].removeFromParent(); place(h, g.R.pose); m.root.add(h); both = field([...solid, h.children[0]], m.root, ...box); h.removeFromParent(); }
    }
    if (id === 'he') g.pinca = pinch();
    for (const [k, part] of [['mag', m.parts.mag], ['bolt', m.parts.handle ?? m.parts.bolt], ['boltR', m.parts.bolt]]) if (g[k] && part) { g[k].real = g[k].pose; g[k].pose = g[k].pose.map((v, i) => (i < 3 ? +(v - part.position.getComponent(i)).toFixed(4) : v)); } // relativas à peça parada
    g[Object.keys(g)[0]].log += ` | ${Math.round(performance.now() - t0)} ms`; built[id] = { root: home };
  }
  G.sheet = (id) => sheet(built[id], out[id], DEFS[id]);
  return out;
}
const place = (h, p) => { h.position.set(...p.slice(0, 3)); h.rotation.set(...p.slice(3, 6)); };
let r, sc;
/** Uma folha: linha 1 = visão do jogador com as mãos de cada momento; linha 2 e 3 = cada mão de perto por dois lados. */
function sheet(m, g, def) {
  if (!r) { r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true }); r.toneMapping = THREE.ACESFilmicToneMapping; r.setSize(1600, 1200); r.autoClear = false; r.setScissorTest(true); sc = new THREE.Scene(); sc.environment = makeEnvironment(); const sun = new THREE.DirectionalLight(0xffffff, 3); sun.position.set(-0.3, 0.8, 0.5); sc.add(sun); }
  const keys = Object.keys(g), hs = {}; for (const k of keys) { const side = k[0] === 'R' || k === 'boltR' ? 1 : -1, h = hs[k] = buildHand(side, g[k].pose.slice(6)); place(h, g[k].real ?? g[k].pose); }
  const pair = (l) => (l[0] === 'R' ? ['L', l] : [hs[l] ? l : 'L', 'R']);
  const cell = (c, row, w, h, cam, list) => {
    const grp = new THREE.Group(); grp.add(m.root); for (const k of list) if (hs[k]) m.root.add(hs[k]); sc.add(grp);
    if (cam.hip) { grp.position.set(...cam.hip.p); grp.rotation.set(...cam.hip.r); } grp.updateMatrixWorld(true);
    for (const k of list) if (hs[k]) { const H = hs[k], arm = H.userData.arm, inv = H.getWorldQuaternion(new THREE.Quaternion()).invert(), hip = def.hip.p, e = new THREE.Vector3(k[0] === 'R' || k === 'boltR' ? 0.3 : -0.3, k[0] === 'R' || k === 'boltR' ? -0.5 : -0.56, 0.1); if (!cam.hip) e.sub(new THREE.Vector3(...hip)); const v = arm.position.clone().applyMatrix4(H.matrixWorld); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), e.sub(v).normalize().applyQuaternion(inv)); arm.updateMatrixWorld(true); }
    const x = c * w, y = 1200 - row - h; r.setViewport(x, y, w - 2, h - 2); r.setScissor(x, y, w - 2, h - 2); r.setClearColor(0x9fa8b0); r.clear(); r.render(sc, cam.o); for (const k of list) hs[k]?.removeFromParent(); sc.remove(grp); m.root.removeFromParent();
  };
  const fp = new THREE.PerspectiveCamera(50, 4 / 3, 0.01, 6), looks = keys.filter((k) => k !== 'R').slice(0, 3); r.setScissor(0, 0, 1600, 1200); r.setClearColor(0x777777); r.clear();
  looks.forEach((k, i) => cell(i, 0, 533, 400, { o: fp, hip: def.hip }, pair(k)));
  keys.slice(0, 4).forEach((k, i) => { const c = new THREE.Vector3(0, 0, -0.03).applyEuler(hs[k].rotation).add(hs[k].position); [[-0.32, 0.1, 0.2], [0.32, 0.1, -0.2]].forEach((d, j) => { const o = new THREE.PerspectiveCamera(30, 1, 0.01, 6); o.position.set(c.x + d[0], c.y + d[1], c.z + d[2]); o.lookAt(c); cell(i, 400 + j * 400, 400, 400, { o }, k[0] === 'R' ? [k] : pair(k)); }); });
}
