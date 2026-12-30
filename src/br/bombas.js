// Zona vermelha do Battle Royale na tela: as bombas caindo do céu e as crateras rasas que ficam até o fim da partida.
import * as THREE from 'three';
import { matte } from '../look.js';
import { BOMB } from './regras.js';

const MAX = 700, AIR = 12, UP = new THREE.Vector3(0, 1, 0);
export function createBombs({ root, blocks, ground, nature }) {
  // Cratera: fundo escuro, borda de terra levantada e respingos em volta. Um desenho só para todas.
  const geo = (() => {
    const N = 18, rings = [[0, 0.035, 0x15110d], [0.55, 0.04, 0x1c1610], [1.05, 0.1, 0x2a2118], [1.45, 0.24, 0x4a3b2a], [1.8, 0.16, 0x54452f], [2.45, -0.05, 0x3f3a22]], pos = [], col = [], c = new THREE.Color(), idx = [];
    const wob = (i, r) => (r === 0 ? 0 : 1 + 0.13 * Math.sin(i * 2.1 + r * 1.7) + 0.09 * Math.sin(i * 4.7 + r * 5));
    rings.forEach(([r, y, hex], k) => { for (let i = 0; i < N; i++) { const a = i / N * 6.2832, w = r * wob(i, k); pos.push(Math.cos(a) * w, y * (k === 3 ? 0.75 + 0.5 * ((i * 7) % 5) / 5 : 1), Math.sin(a) * w); c.setHex(hex).multiplyScalar(0.9 + 0.2 * ((i * 5 + k * 3) % 7) / 7); col.push(c.r, c.g, c.b); } });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N, d = a + N, e = b + N; idx.push(a, b, d, b, e, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  })();
  const skin = matte(0xffffff, { vertexColors: true }); skin.polygonOffset = true; skin.polygonOffsetFactor = -2; skin.polygonOffsetUnits = -2; skin.side = THREE.DoubleSide;
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.visible = false; o.frustumCulled = false; o.raycast = () => {}; root.add(o); return o; };
  const pits = inst(geo, skin, MAX), shells = inst(blocks([{ g: new THREE.CylinderGeometry(0.2, 0.2, 1.1, 10), at: [0, 0, 0], c: 0x3c423a }, { g: new THREE.SphereGeometry(0.2, 10, 6), at: [0, -0.55, 0], c: 0x3c423a }, { g: new THREE.CylinderGeometry(0.205, 0.205, 0.1, 10), at: [0, -0.3, 0], c: 0xc9a02a }, [0.6, 0.34, 0.03, 0, 0.62, 0, 0x2a2e28], [0.03, 0.34, 0.6, 0, 0.62, 0, 0x2a2e28]]), matte(0xffffff, { vertexColors: true }), AIR); shells.name = 'bombas'; pits.name = 'crateras';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), n = new THREE.Vector3();
  function crater(x, z) {
    if (pits.count >= MAX) return; const y = ground(x, z), k = Math.abs(Math.sin(x * 12.9 + z * 78.2)) % 1, e = 1.2; n.set(ground(x - e, z) - ground(x + e, z), e * 2, ground(x, z - e) - ground(x, z + e)).normalize();
    q.setFromUnitVectors(UP, n).multiply(q2.setFromAxisAngle(UP, k * 6.28)); const z0 = 0.62 + k * 0.26; m4.compose(p.set(x, y, z), q, s.set(z0, z0, z0)); pits.setMatrixAt(pits.count++, m4); pits.visible = true; pits.instanceMatrix.needsUpdate = true; nature()?.burn(x, z);
  }
  return {
    /** Partida nova, ou volta para uma que já tem crateras. */
    reset(list) { pits.count = 0; pits.visible = false; nature()?.heal(); shells.visible = false; for (const [x, z] of list) crater(x, z); }, crater, get craters() { return pits.count; },
    /** falling: as bombas no ar; time: relógio da partida. */
    update(falling, time) {
      let c = 0; for (const b of falling) { if (c >= AIR) break; const left = b.t - time; if (left > BOMB.fall || left < 0) continue; m4.makeTranslation(b.x, b.y + 0.6 + left * BOMB.speed, b.z); shells.setMatrixAt(c++, m4); }
      shells.count = c; shells.visible = c > 0; if (c) shells.instanceMatrix.needsUpdate = true;
    },
  };
}
