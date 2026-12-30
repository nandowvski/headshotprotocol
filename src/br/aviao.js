// Avião do Battle Royale: cargueiro de quatro hélices, corpo redondo, asas afinadas, cabine de vidro e rampa aberta atrás. Frente em -z.
import * as THREE from 'three';
import { matte } from '../look.js';

const TOP = 0x66735a, BELLY = 0x9aa39c, DARK = 0x3d453a, METAL = 0x8d969b, BLACK = 0x1c1f22, BAND = 0xd9742b, GLASS = 0x223544;

/** Asa ou estabilizador: perfil arredondado na frente e fino atrás, que afina para a ponta. span: de ponta a ponta. */
function wing(span, chord, thick, tip, sweep = 0) {
  const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.quadraticCurveTo(-0.5, 0.5, -0.18, 0.5); s.quadraticCurveTo(0.2, 0.42, 0.5, 0.04); s.lineTo(0.5, -0.04); s.quadraticCurveTo(0.1, -0.34, -0.22, -0.34); s.quadraticCurveTo(-0.48, -0.3, -0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, steps: 6, curveSegments: 5, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = Math.abs(p.getX(i)) * 2, k = 1 + (tip - 1) * u; p.setXYZ(i, p.getX(i) * span, p.getY(i) * thick * k, -p.getZ(i) * chord * k + sweep * u); }
  if (g.index) g.index = null; return g;
}
/** Corpo de revolução ao longo do avião: [z, raio]. bend(z) sobe a cauda. */
function body(line, n = 22, bend = () => 0) {
  const g = new THREE.LatheGeometry(line.map(([z, r]) => new THREE.Vector2(r, z)), n).rotateX(Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + bend(p.getZ(i))); g.computeVertexNormals(); return g;
}

export function createPlane() {
  const pos = [], nor = [], col = [], c = new THREE.Color(), d = new THREE.Color();
  /** Junta uma peça. paint(x, y, z) devolve outra cor por ponto. */
  function put(g, color, { at = [0, 0, 0], turn = [0, 0, 0], paint = null } = {}) {
    if (g.index) g = g.toNonIndexed(); g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at); if (!g.attributes.normal) g.computeVertexNormals(); const p = g.attributes.position; c.setHex(color);
    // cada triângulo tem uma cor só: as faixas e a barriga ficam com borda limpa
    for (let i = 0; i < p.count; i += 3) { const own = paint?.((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3), q = own === undefined || own === null ? c : d.setHex(own); for (let k = 0; k < 3; k++) col.push(q.r, q.g, q.b); }
    pos.push(...p.array); nor.push(...g.attributes.normal.array);
  }
  const box = (w, h, l) => new THREE.BoxGeometry(w, h, l), lift = (z) => (z > 3.4 ? ((z - 3.4) / 8) ** 1.4 * 1.5 : z < -8.5 ? -(((-8.5 - z) / 3) ** 1.6) * 0.42 : 0);
  // corpo: bico, cabine, porão e cauda que sobe
  const hull = [[-11.7, 0.02], [-11.55, 0.42], [-11.2, 0.78], [-10.6, 1.14], [-9.9, 1.42], [-9.0, 1.68], [-8, 1.84], [-6.6, 1.92], [-5.1, 1.92], [-4.5, 1.92], [-2, 1.92], [0.6, 1.92], [2.2, 1.92], [3.4, 1.9], [5, 1.74], [6.6, 1.46], [8.2, 1.1], [9.8, 0.68], [11, 0.34], [11.5, 0.03]];
  put(body(hull, 28, lift), TOP, { paint: (x, y, z) => (z > -5.1 && z < -4.5 ? BAND : z < -11.1 ? BLACK : Math.atan2(y - lift(z), Math.abs(x)) < -0.38 ? BELLY : null) });
  // vidros da cabine, em volta do bico, com moldura
  for (const [a, z, r, tilt, w] of [[-62, -9.55, 1.55, 0.36, 0.62], [-36, -10.0, 1.41, 0.5, 0.62], [-12, -10.15, 1.36, 0.52, 0.56], [12, -10.15, 1.36, 0.52, 0.56], [36, -10.0, 1.41, 0.5, 0.62], [62, -9.55, 1.55, 0.36, 0.62]]) {
    const q = a * Math.PI / 180, y = lift(z); put(box(w + 0.12, 0.05, 0.86), DARK, { at: [Math.sin(q) * r, Math.cos(q) * r + y, z], turn: [-tilt, 0, -q] }); put(box(w, 0.08, 0.72), GLASS, { at: [Math.sin(q) * (r + 0.012), Math.cos(q) * (r + 0.012) + y, z], turn: [-tilt, 0, -q] });
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) put(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), GLASS, { at: [s * 1.86, 0.5, -7 + i * 1.95 + (i > 1 ? 0.4 : 0)], turn: [0, 0, Math.PI / 2 - s * 0.24] }); // janelas redondas
    put(box(0.05, 1.5, 0.95), DARK, { at: [s * 1.9, -0.15, 2.6] }); put(box(0.07, 1.36, 0.82), TOP, { at: [s * 1.9, -0.15, 2.6] }); // porta dos paraquedistas
    put(body([[-3.4, 0.02], [-3.1, 0.36], [-2.2, 0.6], [0, 0.66], [2.2, 0.6], [3.2, 0.3], [3.5, 0.02]], 12), BELLY, { at: [s * 1.86, -1.35, 0.2] }); // bojo do trem de pouso
    put(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14), BLACK, { at: [s * 1.95, -1.86, -0.9], turn: [0, 0, Math.PI / 2] }); put(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14), BLACK, { at: [s * 1.95, -1.86, 1.1], turn: [0, 0, Math.PI / 2] });
    put(box(0.16, 0.1, 0.16), s < 0 ? 0xff3a2a : 0x36e07a, { at: [s * 14.9, 1.98, -0.9] }); // luz da ponta: vermelha à esquerda, verde à direita
    for (const x of [4.7, 9.1]) { // motor: capota, boca de ar, escape
      put(body([[-2.9, 0.3], [-2.75, 0.52], [-2.1, 0.66], [-0.4, 0.68], [1.4, 0.5], [2.6, 0.12]], 16), TOP, { at: [s * x, 1.42, -1.6], paint: (_, y, z) => (z < -4.2 ? BAND : y < 1.1 ? DARK : null) });
      put(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 16), BLACK, { at: [s * x, 1.42, -4.42], turn: [Math.PI / 2, 0, 0] }); put(box(0.42, 0.24, 0.6), BLACK, { at: [s * x, 0.82, -3.9] }); put(box(0.2, 0.2, 0.9), METAL, { at: [s * (x + 0.62), 1.3, -1.4] });
    }
  }
  put(wing(30, 3.7, 0.62, 0.46, 0.25), TOP, { at: [0, 1.92, -0.9], paint: (x, y, z) => (Math.abs(x) > 13.4 ? BAND : z > 0.35 - Math.abs(x) * 0.045 && Math.abs(x) > 3 ? DARK : y < 1.86 ? BELLY : null) }); put(box(3, 0.7, 4), TOP, { at: [0, 1.75, -0.9] });
  put(wing(11.4, 2.5, 0.34, 0.5, 0.5), TOP, { at: [0, 2.05, 9.7], paint: (_, y, z) => (z > 10.45 ? DARK : null) });
  { const g = wing(9.6, 3.6, 0.36, 0.42, 1.5), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) < 0) p.setX(i, 0); put(g, TOP, { at: [0, 1.4, 9.1], turn: [0, 0, Math.PI / 2], paint: (_, y, z) => (y > 5.1 ? BAND : z > 10.2 + (y - 1.4) * 0.24 ? DARK : null) }); } // leme
  put(box(2.3, 0.12, 3.4), DARK, { at: [0, -1.55, 6.5], turn: [0.36, 0, 0] }); put(box(2.1, 1.5, 0.1), BLACK, { at: [0, -0.62, 5.6], turn: [-0.35, 0, 0] }); // rampa aberta e o porão escuro
  const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  const plane = new THREE.Mesh(g, matte(0xffffff, { vertexColors: true }));

  // hélices: quatro pás cada, e um disco quase transparente por cima do giro
  const blade = []; for (let i = 0; i < 4; i++) { const b = new THREE.BoxGeometry(0.26, 1.75, 0.05).rotateY(0.45).translate(0, 1.05, 0).rotateZ(i * Math.PI / 2).toNonIndexed(); blade.push(...b.attributes.position.array); }
  const hub = new THREE.ConeGeometry(0.3, 0.6, 12).rotateX(-Math.PI / 2).translate(0, 0, -0.25).toNonIndexed(); blade.push(...hub.attributes.position.array); const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3)); bg.computeVertexNormals();
  const at = [-9.1, -4.7, 4.7, 9.1], spin = new THREE.InstancedMesh(bg, matte(0x2a2d31), 4), blur = new THREE.InstancedMesh(new THREE.RingGeometry(0.35, 1.95, 28), new THREE.MeshBasicMaterial({ color: 0xaab4bb, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }), 4), m = new THREE.Matrix4(); let turn = 0;
  spin.frustumCulled = blur.frustumCulled = false; at.forEach((x, i) => blur.setMatrixAt(i, m.makeTranslation(x, 1.42, -4.72))); plane.add(spin, blur);
  plane.userData.spin = (dt) => { turn += dt * 26; at.forEach((x, i) => spin.setMatrixAt(i, m.makeRotationZ(turn + i).setPosition(x, 1.42, -4.7))); spin.instanceMatrix.needsUpdate = true; }; plane.userData.spin(0);
  plane.name = 'aviao'; plane.traverse((o) => { o.raycast = () => {}; }); return plane;
}
