// Modelo de cenário de cada arma: o mesmo da primeira pessoa, sem mãos, numa malha só, deitado de lado no chão.
import * as THREE from 'three';
import { matte } from '../look.js';
import { MODELS as RIFLES } from './rifles.js';
import { MODELS as PISTOLS } from './pistols.js';
import { MODELS as KNIVES } from './knives.js';
import { worldModel } from './grenades.js';

const DEFS = { ...RIFLES, ...PISTOLS, ...KNIVES };
const SCALE = 1.12; // um pouco maior que o real, para achar no chão
const cache = {};
const rest = { action: 'idle', progress: 0, shotAge: 9, ads: 0, mag: 1, throwKind: 'long' };

/** { geometry, material, half }: half = meia espessura com o item deitado (m). Origem no centro. */
export function worldItem(id) {
  let w = cache[id];
  if (w) return w;
  if (id === 'he' || id === 'flash' || id === 'smoke') {
    const m = worldModel(id), g = m.geometry.clone().rotateX(Math.PI / 2);
    g.computeBoundingBox();
    return cache[id] = { geometry: g, material: m.material, half: (g.boundingBox.max.y - g.boundingBox.min.y) / 2 };
  }
  const def = DEFS[id], m = def.build(), pos = [], nor = [], col = [], v = new THREE.Vector3(), n3 = new THREE.Matrix3();
  def.pose(m, rest, { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 });
  // Na faca o giro da mão não interessa: a peça volta para o eixo.
  if (m.parts.swing) { m.parts.swing.position.set(0, 0, 0); m.parts.swing.rotation.set(0, 0, 0); }
  m.root.updateMatrixWorld(true);
  const walk = (o) => {
    if (o === m.handR || o === m.handL || !o.visible) return;
    if (o.isMesh && o.geometry.attributes.color) {
      const a = o.geometry.attributes, idx = o.geometry.index, n = idx ? idx.count : Math.min(a.position.count, o.geometry.drawRange.count); // a faca guarda no fim da malha peças que só aparecem com skin
      n3.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < n; i++) {
        const k = idx ? idx.getX(i) : i;
        v.fromBufferAttribute(a.position, k).applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(a.normal, k).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z);
        col.push(a.color.getX(k), a.color.getY(k), a.color.getZ(k));
      }
    }
    o.children.forEach(walk);
  };
  walk(m.root);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.rotateZ(Math.PI / 2).scale(SCALE, SCALE, SCALE);
  g.computeBoundingBox();
  const b = g.boundingBox;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return cache[id] = { geometry: g, material: matte(0xffffff, { vertexColors: true }), half: g.boundingBox.max.y };
}
