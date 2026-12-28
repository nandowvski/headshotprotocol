// Gravações das armas (só no nível Alto): nome, calibre e número de série no lado esquerdo, o que a câmera vê.
// Uma textura e um material para todas; um desenho a mais por arma.
import * as THREE from 'three';

// texto, letra miúda, peça onde fica (null = arma inteira), x do lado esquerdo, centro [y,z], largura (metros). A altura é largura / 8.
const MARKS = {
  ak47: ['AK-47   7.62x39', 'HP-04717  ·  1974', null, -0.0158, 0.077, -0.036, 0.1],
  m4: ['M4   5.56x45', 'HP-20318  ·  SAFE · SEMI · AUTO', null, -0.0132, 0.064, -0.127, 0.078],
  parafal: ['PARAFAL   7.62x51', 'HP-11964  ·  IND. BRASILEIRA', null, -0.0145, 0.071, -0.104, 0.092],
  awp: ['AWP   .338 MAG', 'HP-00338  ·  AÇO TEMPERADO', null, -0.0165, 0.082, -0.075, 0.125],
  r9: ['R9   9x19', 'HP-90215', 'slide', -0.0128, 0.0562, -0.072, 0.06],
  deagle: ['DESERT EAGLE', '.50  ·  HP-50077', 'slide', -0.0172, 0.0588, -0.096, 0.078],
  galil: ['GALIL AR   5.56', 'HP-55624  ·  S · A · R', null, -0.0163, 0.0755, -0.1, 0.085],
  sg553: ['SG 553   5.56', 'HP-55301  ·  S · 1 · 20', null, -0.0153, 0.0775, -0.108, 0.085],
  aug: ['AUG A1   5.56', 'HP-77012', null, -0.019, 0.086, 0.02, 0.07],
  scout: ['SCOUT   .308', 'HP-30818', null, -0.0143, 0.0865, -0.16, 0.066],
  mac10: ['MAC-10   .45 ACP', 'HP-10450  ·  CAL .45', null, -0.0186, 0.092, -0.06, 0.085],
  mp8: ['MP8   4.6x30', 'HP-46308  ·  SAFE · SEMI · AUTO', null, -0.0181, 0.092, -0.03, 0.08],
  glock: ['GLOCK 18', '9x19  ·  HP-18900', 'slide', -0.0137, 0.0625, -0.06, 0.06],
  usp: ['USP   .45 AUTO', 'HP-45120', 'slide', -0.0137, 0.0552, -0.062, 0.056],
  fiveseven: ['FIVE-SEVEN', '5.7x28  ·  HP-57028', 'slide', -0.01345, 0.0558, -0.036, 0.054],
  python: ['PYTHON  .357', 'HP-35706', null, -0.0087, 0.0528, -0.135, 0.05],
};
const W = 512, ROW = W / 8, H = 2 ** Math.ceil(Math.log2(Object.keys(MARKS).length * ROW)); // uma linha por arma
let material = null;

function makeMaterial() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.textBaseline = 'middle'; g.textAlign = 'left';
  Object.values(MARKS).forEach(([big, small], i) => {
    const y = i * ROW, line = (text, size, cy) => {
      g.font = `600 ${size}px "Arial Narrow", Arial, sans-serif`;
      const k = Math.min(1, (W - 16) / g.measureText(text).width);
      g.save(); g.translate(8, y + cy); g.scale(k, 1);
      g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillText(text, -1, -1.6); // sombra do sulco
      g.fillStyle = 'rgba(206,210,212,0.82)'; g.fillText(text, 0, 0); // fundo claro, metal exposto
      g.restore();
    };
    line(big, 36, 21); line(small, 17, 50);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, metalness: 0.35, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** Cria a gravação da arma, presa à peça certa. Devolve o Mesh, ou null se a arma não tem. */
export function addMarks(model) {
  const d = MARKS[model.id];
  if (!d) return null;
  material ??= makeMaterial();
  const [, , part, x, y, z, w] = d, i = Object.keys(MARKS).indexOf(model.id), g = new THREE.PlaneGeometry(w, w / 8), uv = g.attributes.uv;
  for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) * ROW / H);
  g.rotateY(-Math.PI / 2); // de frente para -X, lendo do cano para a coronha
  const m = new THREE.Mesh(g, material);
  m.position.set(x - 0.00012, y, z);
  m.frustumCulled = false;
  (part ? model.parts[part] : model.root).add(m);
  return m;
}
