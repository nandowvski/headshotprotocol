// Zona vermelha do Battle Royale na tela: as bombas caindo do céu e as crateras rasas que ficam até o fim da partida.
import * as THREE from 'three';
import { matte } from '../look.js';
import { BOMB } from './regras.js';
import { SOIL, SPAN, craterMaterial } from './crateras.js';

const MAX = 700, AIR = 12, UP = new THREE.Vector3(0, 1, 0);
export function createBombs({ root, blocks, ground, nature }) {
  // Cratera: uma mancha com relevo desenhado (crateras.js) e, em volta, torrões ou lascas de verdade. O tipo sai do chão: grama abre terra marrom, areia espalha areia, cimento racha.
  const flat = (() => { const N = 28, rings = [0, 0.14, 0.26, 0.36, 0.44, 0.52, 0.64, 0.8, 1], pos = [], idx = []; rings.forEach((r) => { for (let i = 0; i < N; i++) { const a = i / N * 6.2832, up = 0.13 * Math.exp(-(((r - 0.44) / 0.1) ** 2)); pos.push(Math.cos(a) * r * SPAN, 0.02 + up, Math.sin(a) * r * SPAN); } });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N, d = a + N, e = b + N; idx.push(a, b, d, b, e, d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const bits = (slab) => blocks(Array.from({ length: slab ? 13 : 16 }, (_, i) => { const a = i * 2.4, r = (slab ? 0.75 : 1.25) + ((i * 7) % 10) / 10 * (slab ? 1.6 : 1.5), k = (0.08 + ((i * 5) % 7) / 7 * 0.13) * (slab ? 0.95 : 1), g = slab ? new THREE.BoxGeometry(k * 2.1, k * 0.7, k * 1.5) : new THREE.IcosahedronGeometry(k, 0).scale(1.2, 0.75, 1); return { g, at: [Math.cos(a) * r, k * 0.25, Math.sin(a) * r], turn: [i * 0.7 % 0.7 - 0.35, i * 1.9, i * 1.1 % 0.8 - 0.4], c: new THREE.Color().setScalar(0.62 + ((i * 3) % 5) / 5 * 0.38).getHex() }; }));
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.visible = false; o.frustumCulled = false; o.raycast = () => {}; root.add(o); return o; };
  const tone = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), pits = inst(flat, craterMaterial(), MAX), chunky = matte(0xffffff, { vertexColors: true }), lumps = inst(bits(false), chunky, MAX), slabs = inst(bits(true), chunky, MAX), shells = inst(blocks([{ g: new THREE.CylinderGeometry(0.2, 0.2, 1.1, 10), at: [0, 0, 0], c: 0x3c423a }, { g: new THREE.SphereGeometry(0.2, 10, 6), at: [0, -0.55, 0], c: 0x3c423a }, { g: new THREE.CylinderGeometry(0.205, 0.205, 0.1, 10), at: [0, -0.3, 0], c: 0xc9a02a }, [0.6, 0.34, 0.03, 0, 0.62, 0, 0x2a2e28], [0.03, 0.34, 0.6, 0, 0.62, 0, 0x2a2e28]]), matte(0xffffff, { vertexColors: true }), AIR); flat.setAttribute('aTone', tone); pits.renderOrder = 1; lumps.setColorAt(0, new THREE.Color()); slabs.setColorAt(0, new THREE.Color()); shells.name = 'bombas'; pits.name = 'crateras';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), n = new THREE.Vector3();
  const paint = [0, 0, 0], color = new THREE.Color();
  /** Que chão é aquele: piso de construção e pátio são cimento; perto da água é areia; o resto é grama ou terra. */
  function soil(x, z) { const y = ground(x, z), top = ground.top?.(x, z) ?? y; nature()?.tone(x, z, paint); const [r, g, b] = paint; if (top > y + 0.02 && top < y + 0.8) { paint[0] = 0.32; paint[1] = 0.31; paint[2] = 0.29; return 'cimento'; } return b > r * 0.6 ? 'cimento' : g > r * 0.95 ? 'grama' : b > r * 0.36 && y < 7 ? 'areia' : 'grama'; }
  function crater(x, z) {
    if (pits.count >= MAX) return; const kind = soil(x, z), base = ground(x, z), y = kind === 'cimento' ? Math.max(base, Math.min(ground.top?.(x, z) ?? base, base + 0.8)) : base, k = Math.abs(Math.sin(x * 12.9 + z * 78.2)) % 1, e = 1.2; if (y > base + 0.02) n.copy(UP); else n.set(ground(x - e, z) - ground(x + e, z), e * 2, ground(x, z - e) - ground(x, z + e)).normalize();
    q.setFromUnitVectors(UP, n).multiply(q2.setFromAxisAngle(UP, k * 6.28)); const z0 = 0.8 + k * 0.3; m4.compose(p.set(x, y, z), q, s.set(z0, z0, z0)); tone.setXYZW(pits.count, paint[0], paint[1], paint[2], SOIL[kind]); tone.needsUpdate = true; pits.setMatrixAt(pits.count++, m4);
    const m = kind === 'cimento' ? slabs : lumps; m.setMatrixAt(m.count, m4); m.setColorAt(m.count++, kind === 'grama' ? color.setRGB(0.17, 0.095, 0.05) : color.setRGB(...paint)); m.instanceColor.needsUpdate = true; for (const o of [pits, m]) { o.visible = true; o.instanceMatrix.needsUpdate = true; } nature()?.burn(x, z, 2.1);
  }
  return {
    /** Partida nova, ou volta para uma que já tem crateras. */
    reset(list) { for (const o of [pits, lumps, slabs]) { o.count = 0; o.visible = false; } nature()?.heal(); shells.visible = false; for (const [x, z] of list) crater(x, z); }, crater, soil, get craters() { return pits.count; },
    /** falling: as bombas no ar; time: relógio da partida. */
    update(falling, time) {
      let c = 0; for (const b of falling) { if (c >= AIR) break; const left = b.t - time; if (left > BOMB.fall || left < 0) continue; m4.makeTranslation(b.x, b.y + 0.6 + left * BOMB.speed, b.z); shells.setMatrixAt(c++, m4); }
      shells.count = c; shells.visible = c > 0; if (c) shells.instanceMatrix.needsUpdate = true;
    },
  };
}
