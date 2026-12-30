// O que o Battle Royale desenha além da ilha e dos corpos: itens no chão, caixas, avião, paraquedas e a parede da zona.
// Tudo instanciado. Longe, cada item vira um bloco simples com o facho da cor da raridade: perde detalhe, nunca some.
import * as THREE from 'three';
import { matte } from '../look.js';
import { worldItem } from '../view/world.js';
import { NADES, TIERS } from './regras.js';
import { createWeather } from './clima.js';
import { createBombs } from './bombas.js';
import { createSecrets } from './segredos.js';

const NEAR = 38, MAX = 2400, CHUTE = 0.7;
const up = new THREE.Vector3(0, 1, 0);

/** Caixa de cantos chanfrados. */
function bevel(w, h, d, b = Math.min(w, h, d) * 0.18) {
  const x = w / 2 - b, y = h / 2 - b, r = new THREE.Shape([new THREE.Vector2(-x, -y), new THREE.Vector2(x, -y), new THREE.Vector2(x, y), new THREE.Vector2(-x, y)]);
  return new THREE.ExtrudeGeometry(r, { depth: d - b * 2, steps: 1, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1 }).translate(0, 0, b - d / 2);
}
/** Malha única de peças. Caixa: [largura, altura, fundo, x, y, z, cor, giro z]. Outras: { g: geometria, at: [x, y, z], turn: [x, y, z], c: cor }. soft: caixas chanfradas. */
function blocks(list, soft = false) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const o of list) {
    let g; if (o.g) { g = o.g.clone(); if (o.turn) g.rotateX(o.turn[0]).rotateY(o.turn[1]).rotateZ(o.turn[2]); g.translate(...o.at); c.setHex(o.c); } else { const [w, h, d, x, y, z, color, rz = 0] = o; g = (soft ? bevel(w, h, d) : new THREE.BoxGeometry(w, h, d)).rotateZ(rz).translate(x, y, z); c.setHex(color); }
    if (g.index) g = g.toNonIndexed(); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const tube = (r, h, at, c, turn, r2 = r, n = 12) => ({ g: new THREE.CylinderGeometry(r2, r, h, n), at, c, turn }), ball = (r, k, at, c, low = Math.PI / 2, turn) => ({ g: new THREE.SphereGeometry(r, 20, 9, 0, Math.PI * 2, 0, low).scale(...k), at, c, turn });
// Caixinha de munição aberta: papelão com faixa na cor do calibre, as pontas das balas em fila e três balas soltas do lado.
const ammo = (c, big = 1) => {
  const nx = big > 1.4 ? 4 : 6, nz = big > 1.4 ? 2 : 3, r = 0.0105 * big, long = 0.05 * big, l = [[0.25, 0.1, 0.15, 0, 0.05, 0, 0x8a6f4a], [0.2515, 0.045, 0.1515, 0, 0.045, 0, c], [0.232, 0.008, 0.132, 0, 0.1, 0, 0x2b2118], [0.25, 0.006, 0.075, 0, 0.108, 0.108, 0xa3855a], [0.1, 0.02, 0.153, 0, 0.045, 0, 0xf0eadb]];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { const x = (i - (nx - 1) / 2) * 0.215 / nx, z = (k - (nz - 1) / 2) * 0.12 / nz; l.push(tube(r, 0.03, [x, 0.108, z], 0xd0a243, undefined, r, 8), tube(r * 0.94, 0.028 * big, [x, 0.123 + 0.014 * big, z], 0xb5653a, undefined, 0.002, 8)); }
  for (const [x, z, w] of [[0.18, -0.03, 0.4], [0.2, 0.05, -0.5], [-0.17, -0.06, 1.2]]) { const dx = -Math.sin(w), dz = -Math.cos(w), at = (d) => [x + dx * d, r, z + dz * d], turn = [-Math.PI / 2, w, 0]; l.push(tube(r, long, at(0), 0xd0a243, turn, r, 8), tube(r * 0.94, long * 0.6, at(long * 0.8), 0xb5653a, turn, 0.002, 8)); }
  return l; };
/** Placa de contorno livre deitada no chão (x, z), com quinas arredondadas. */
const slab = (points, h, y, c, b = 0.018) => { const sh = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z))); return { g: new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.001, h - b * 2), steps: 1, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 }).rotateX(-Math.PI / 2), at: [0, y + b, 0], c }; };
// Colete deitado de costas: corpo recortado, ombreiras, placa, três bolsos de carregador, fitas e fivelas.
const mirror = (p) => [...p, ...p.slice().reverse().map(([x, z]) => [-x, z])];
const vest = (c, dark, trim) => [slab(mirror([[0.2, 0.24], [0.22, 0.02], [0.175, -0.08], [0.16, -0.215], [0.085, -0.215], [0.062, -0.155]]), 0.09, 0, c, 0.024), slab(mirror([[0.15, 0.19], [0.15, 0.0], [0.105, -0.085]]), 0.035, 0.085, dark, 0.012),
  ...[-0.12, 0.12].flatMap((x) => [[0.066, 0.03, 0.09, x, 0.1, -0.165, dark], [0.045, 0.016, 0.026, x, 0.12, -0.145, trim]]), ...[-0.1, 0, 0.1].flatMap((x) => [[0.086, 0.05, 0.13, x, 0.143, 0.125, c], [0.088, 0.014, 0.05, x, 0.17, 0.085, dark], [0.02, 0.01, 0.022, x, 0.18, 0.1, trim]]),
  ...[-0.045, -0.012, 0.021].map((z) => [0.24, 0.008, 0.016, 0, 0.123, z, c]), [0.12, 0.012, 0.04, 0, 0.126, -0.03, trim], ...[-0.235, 0.235].map((x) => [0.045, 0.06, 0.2, x, 0.045, 0.12, dark])];
const helmet = (c, dark, trim) => [ball(0.17, [0.92, 0.95, 1.08], [0, 0.07, 0], c), tube(0.172, 0.045, [0, 0.055, 0.005], dark, undefined, 0.17, 16), [0.05, 0.12, 0.12, -0.155, 0.06, 0.01, dark], [0.05, 0.12, 0.12, 0.155, 0.06, 0.01, dark], [0.09, 0.05, 0.04, 0, 0.15, -0.165, 0x22252a], [0.05, 0.02, 0.24, 0, 0.232, 0.01, trim]];
const cross = (c, w, y, x = 0, z = 0) => [[w, 0.012, w * 0.32, x, y, z, c], [w * 0.32, 0.013, w, x, y, z, c]];
const SHAPES = {
  mm9: ammo(0xd6c25a, 0.8), c556: ammo(0x6fae5a), c762: ammo(0xcf6a3a, 1.15), c50: ammo(0xb33a2e, 1.6),
  vest_raro: vest(0x3d5266, 0x26343f, 0x3f9bff), vest_epico: vest(0x4b4168, 0x2c2740, 0xa06be0), vest_lendario: vest(0x5e4a22, 0x33291a, 0xffb52e), vest_souvenir: vest(0xe0a92a, 0x7a2a1c, 0xfff0b0), helmet_epico: helmet(0x574a7c, 0x2c2740, 0xa06be0), helmet_lendario: helmet(0x7a6026, 0x33291a, 0xffb52e), helmet_souvenir: helmet(0xe0a92a, 0x7a2a1c, 0xfff0b0),
  bandagem: [tube(0.085, 0.13, [0, 0.085, 0], 0xece8dd, [0, 0, Math.PI / 2], 0.085, 16), tube(0.03, 0.134, [0, 0.085, 0], 0xb9b4a6, [0, 0, Math.PI / 2]), [0.13, 0.012, 0.16, 0, 0.008, 0.1, 0xe3dfd2], tube(0.0862, 0.035, [0, 0.085, 0], 0xd23b2a, [0, 0, Math.PI / 2], 0.0862, 16)],
  avancada: [[0.3, 0.1, 0.21, 0, 0.05, 0, 0x2f6fb8], [0.302, 0.02, 0.212, 0, 0.05, 0, 0x1d4a80], [0.13, 0.012, 0.13, 0, 0.1, 0, 0xf2f2ee], ...cross(0x2f7dd6, 0.1, 0.11), [0.06, 0.025, 0.03, 0, 0.055, -0.108, 0xc9ced3]],
  kit: [[0.44, 0.2, 0.3, 0, 0.1, 0, 0xc4301f], [0.444, 0.02, 0.304, 0, 0.12, 0, 0x7e1c12], tube(0.09, 0.012, [0, 0.203, 0], 0xffffff, undefined, 0.09, 20), ...cross(0xc4301f, 0.12, 0.212), [0.05, 0.05, 0.03, -0.12, 0.12, -0.155, 0xd8dcdf], [0.05, 0.05, 0.03, 0.12, 0.12, -0.155, 0xd8dcdf], [0.16, 0.025, 0.03, 0, 0.27, 0, 0x2a2d31], [0.025, 0.07, 0.03, -0.08, 0.235, 0, 0x2a2d31], [0.025, 0.07, 0.03, 0.08, 0.235, 0, 0x2a2d31]],
  energetico: [tube(0.05, 0.17, [0, 0.105, 0], 0x23995a, undefined, 0.05, 16), tube(0.0505, 0.05, [0, 0.12, 0], 0xffe935, undefined, 0.0505, 16), tube(0.04, 0.02, [0, 0.01, 0], 0xb9c0c4, undefined, 0.05, 16), tube(0.05, 0.02, [0, 0.2, 0], 0xb9c0c4, undefined, 0.04, 16), [0.03, 0.006, 0.02, 0, 0.213, 0.006, 0x8a9196]],
  device: [[0.34, 0.12, 0.24, 0, 0.06, 0, 0x2a2d31], [0.3, 0.02, 0.2, 0, 0.125, 0, 0x4a5057], ...cross(0x39ff9a, 0.13, 0.142, -0.06), [0.06, 0.03, 0.09, 0.09, 0.14, 0, 0xe04a3a], tube(0.008, 0.22, [0.14, 0.2, 0.09], 0xb9c0c4), [0.022, 0.022, 0.022, 0.14, 0.31, 0.09, 0x39ff9a]],
};
/** Tamanho no chão, perto do real. Quem mostra onde está o item é o brilho, não o tamanho. */
const SCALE = { mm9: 0.72, c556: 0.76, c762: 0.8, c50: 0.86, bandagem: 0.62, avancada: 0.68, kit: 0.72, energetico: 0.78, device: 0.62 }, sizeOf = (k) => SCALE[k] ?? (k[0] === 'v' ? 0.86 : 0.82);
const keyOf = (it) => (it.kind === 'gun' || it.kind === 'knife' ? it.what : it.kind === 'vest' || it.kind === 'helmet' ? `${it.kind}_${it.what}` : it.what);

export function createVisual({ scene, camera, info, ground, nature }) {
  const root = new THREE.Group(); root.name = 'battle-royale'; scene.add(root);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), color = new THREE.Color();
  const solid = matte(0xffffff, { vertexColors: true });
  const inst = (geometry, material, n) => { const m = new THREE.InstancedMesh(geometry, material, n); m.count = 0; m.frustumCulled = false; m.raycast = () => {}; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(m); return m; };

  // ---------- Itens ----------
  const kinds = {}, tint = TIERS.map((t) => new THREE.Color(t.color));
  const kind = (k) => kinds[k] ??= SHAPES[k] ? { mesh: inst(blocks(SHAPES[k], true), solid, 64), lift: 0.005, size: sizeOf(k) } : (() => { const w = worldItem(k); return { mesh: inst(w.geometry, w.material, 32), lift: NADES[k] ? 0.09 : w.half + 0.01, size: NADES[k] ? 1.9 : 1 }; })();
  const far = inst(new THREE.BoxGeometry(0.42, 0.1, 0.18).translate(0, 0.06, 0), matte(0xffffff), MAX); far.setColorAt(0, tint[0]);
  // Brilho da raridade: um fio de luz macio, sempre de frente para a câmera, e uma auréola no chão. De perto quase some, para não cobrir o item; de longe alarga e continua visível.
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, -1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); beamGeo.setAttribute('part', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1)); beamGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  const beam = inst(beamGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, 
    vertexShader: `attribute float part; varying vec2 vAt; varying vec3 vTint; varying float vPart, vFar;
      void main() { vec3 at = instanceMatrix[3].xyz; float d = distance(at, cameraPosition), wide = 0.12 * max(1.0, d / 14.0), tall = 1.0 + min(2.0, d / 16.0); vec2 side = normalize(vec2(cameraPosition.z - at.z, at.x - cameraPosition.x) + 1e-5);
        vec3 w = part < 0.5 ? at + vec3(side.x * position.x * wide, position.y * tall, side.y * position.x * wide) : at + vec3(position.x, 0.0, position.z) * 0.29;
        vAt = part < 0.5 ? position.xy : position.xz; vPart = part; vFar = smoothstep(1.2, 7.0, d); vTint = instanceColor; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        vec4 near = projectionMatrix * viewMatrix * vec4(w + normalize(cameraPosition - w) * min(0.3, d * 0.2) * part, 1.0); gl_Position.z = near.z / near.w * gl_Position.w; }`,
    fragmentShader: `varying vec2 vAt; varying vec3 vTint; varying float vPart, vFar;
      void main() { float a; vec3 c = vTint;
        if (vPart < 0.5) { float x = abs(vAt.x), core = exp(-x * x * 26.0), glow = exp(-x * x * 5.0) * (1.0 - x); a = (core * 0.8 + glow * 0.55) * pow(1.0 - vAt.y, 1.15) * mix(0.35, 1.0, vFar); c = mix(c, vec3(1.0), core * 0.45); }
        else { float r = length(vAt); a = (1.0 - smoothstep(0.1, 1.0, r)) * 0.12 + 0.5 * exp(-pow((r - 0.8) * 13.0, 2.0)); }
        if (a < 0.004) discard; gl_FragColor = vec4(c, min(a, 0.95)); #include <colorspace_fragment>
      }`.replace('; #include', ';\n#include') }), MAX); beam.setColorAt(0, tint[0]);
  let wait = 0;
  function items(map) {
    for (const k in kinds) kinds[k].mesh.count = 0; let f = 0, b = 0; const e = camera.position;
    for (const it of map.values()) {
      const d = Math.hypot(it.x - e.x, it.y - e.y, it.z - e.z), close = d < NEAR, k = close ? kind(keyOf(it)) : null;
      q.setFromAxisAngle(up, it.yaw); s.setScalar(k ? k.size : 1); p.set(it.x, it.y + (k ? k.lift : 0), it.z); m4.compose(p, q, s);
      if (k && k.mesh.count < k.mesh.instanceMatrix.count) k.mesh.setMatrixAt(k.mesh.count++, m4); else if (f < MAX) { far.setMatrixAt(f, m4); far.setColorAt(f++, tint[it.tier]); }
      if (b < MAX) { m4.makeTranslation(it.x, it.y + 0.02, it.z); beam.setMatrixAt(b, m4); beam.setColorAt(b++, tint[it.tier]); }
    }
    far.count = f; beam.count = b; for (const m of [far, beam, ...Object.values(kinds).map((k) => k.mesh)]) { for (const l of [m.instanceMatrix, m.instanceColor]) if (l) { l.clearUpdateRanges(); l.addUpdateRange(0, m.count * l.itemSize); l.needsUpdate = m.count > 0; } m.visible = m.count > 0; } // sobe só a parte em uso
  }

  // ---------- Caixas ----------
  const WOOD = 0x7a5230, PLANK = 0x5e3d22, IN = 0x1c1410, half = (r, w, c, x = 0) => ({ g: new THREE.CylinderGeometry(r, r, w, 14, 1, false, 0, Math.PI), at: [x, 0, -0.34], turn: [0, 0, Math.PI / 2], c });
  const chestBody = blocks([[1.1, 0.06, 0.68, 0, 0.05, 0, PLANK], [1.1, 0.44, 0.07, 0, 0.27, -0.305, WOOD], [1.1, 0.44, 0.07, 0, 0.27, 0.305, WOOD], [0.07, 0.44, 0.68, -0.515, 0.27, 0, WOOD], [0.07, 0.44, 0.68, 0.515, 0.27, 0, WOOD], [1.0, 0.03, 0.58, 0, 0.1, 0, IN], ...[0.17, 0.32].map((y) => [1.102, 0.015, 0.684, 0, y, 0, PLANK]).map((b) => [b[0], b[1], 0.01, 0, b[4], -0.342, PLANK])], true);
  const chestMetal = blocks([...[-0.4, 0.4].flatMap((x) => [[0.09, 0.5, 0.03, x, 0.25, -0.345, 0xffffff], [0.09, 0.5, 0.03, x, 0.25, 0.345, 0xffffff]]), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => [0.07, 0.5, 0.07, x * 0.53, 0.25, z * 0.32, 0xd8d8d8])), [1.12, 0.05, 0.03, 0, 0.47, -0.345, 0xffffff], [0.17, 0.15, 0.04, 0, 0.4, -0.355, 0xffffff], tube(0.025, 0.05, [0, 0.4, -0.375], 0x15171a, [Math.PI / 2, 0, 0])], true);
  const lidWood = blocks([half(0.34, 1.08, WOOD), [1.0, 0.02, 0.6, 0, 0.005, -0.34, IN]]), lidMetal = blocks([half(0.355, 0.09, 0xffffff, -0.4), half(0.355, 0.09, 0xffffff, 0.4), half(0.35, 0.05, 0xe8e8e8, -0.53), half(0.35, 0.05, 0xe8e8e8, 0.53), [0.12, 0.13, 0.04, 0, 0.0, -0.7, 0xffffff]]);
  const boxes = [chestBody, chestMetal].map((g) => inst(g, solid, info.chests.length)), lids = [lidWood, lidMetal].map((g) => inst(g, solid, info.chests.length)), chestTint = [0x5aa6ea, 0xb06cf0, 0xffc247];
  function chests(list) {
    list.forEach((c, i) => {
      q.setFromAxisAngle(up, c.yaw); s.set(1, 1, 1); p.set(c.x, c.y, c.z); m4.compose(p, q, s); for (const m of boxes) m.setMatrixAt(i, m4); boxes[1].setColorAt(i, color.setHex(chestTint[c.tier]));
      const back = new THREE.Vector3(0, 0.49, 0.34).applyQuaternion(q); if (c.open) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.75)); m4.compose(p.add(back), q, s); for (const m of lids) m.setMatrixAt(i, m4); lids[1].setColorAt(i, color);
    });
    for (const m of [...boxes, ...lids]) { m.count = list.length; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); }
  }
  // Drops: caixa grande que desce de paraquedas, com fumaça vermelha para achar de longe: baforadas que nascem na caixa, sobem, crescem e vão com o vento. Tudo na placa de vídeo, um desenho por caixa.
  const dropBox = blocks([[1.5, 1.1, 1.1, 0, 0.55, 0, 0xb8322a], [1.54, 0.12, 1.14, 0, 0.3, 0, 0xe6e4dc], [1.54, 0.12, 1.14, 0, 0.85, 0, 0xe6e4dc], [0.14, 1.14, 1.14, -0.45, 0.56, 0, 0x2a2d31], [0.14, 1.14, 1.14, 0.45, 0.56, 0, 0x2a2d31]]), drops = [];
  const PUFFS = 56, smokeGeo = new THREE.InstancedBufferGeometry(); smokeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); smokeGeo.setIndex([0, 1, 2, 0, 2, 3]); smokeGeo.instanceCount = PUFFS;
  smokeGeo.setAttribute('seat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: PUFFS * 2 }, (_, i) => (i % 2 ? ((i >> 1) * 0.618) % 1 : (PUFFS - 1 - (i >> 1)) / PUFFS)), 2)); // vez e sorte de cada baforada
  const smokeOf = () => { const m = new THREE.Mesh(smokeGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, on: { value: 0 } },
    vertexShader: `attribute vec2 seat; uniform float t, on; varying vec2 vAt; varying float vA, vAge, vLuck;
      void main() { float life = 15.0, age = fract(t / life + seat.x), luck = seat.y, a = age * life; vLuck = luck; vAge = age; vAt = position.xy;
        float high = 58.0 * pow(age, 1.15), swing = sin(a * 0.7 + luck * 6.28) * (0.15 + age * 1.6), size = 0.55 + 9.0 * pow(age, 0.8);
        vec3 at = (modelMatrix * vec4(0.0, 1.1, 0.0, 1.0)).xyz + vec3(high * 0.32 * age + swing + (luck - 0.5) * age * 3.0, high, high * 0.18 * age + cos(a * 0.6 + luck * 9.0) * (0.15 + age * 1.6));
        float turn = luck * 6.28 + a * (luck - 0.5) * 0.5, c = cos(turn), s = sin(turn); vec4 v = viewMatrix * vec4(at, 1.0); v.xy += mat2(c, s, -s, c) * position.xy * size; vAt = mat2(c, s, -s, c) * position.xy;
        vA = on * smoothstep(0.0, 0.04, age) * pow(1.0 - age, 1.2) * smoothstep(1.0, 5.0, -v.z); if (a > t) vA = 0.0; // ainda não nasceu
         gl_Position = projectionMatrix * v; if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying vec2 vAt; varying float vA, vAge, vLuck;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { vec2 q = vAt * 1.7 + vLuck * 40.0; float r = length(vAt), w = n(q * 1.3 + vAge * 2.0) * 0.62 + n(q * 3.1 - vAge * 3.0) * 0.38, body = smoothstep(1.0, 0.25, r + (0.5 - w) * 0.9); float a = body * vA * 0.62; if (a < 0.01) discard;
        float sun = clamp(0.5 + vAt.y * 0.45 + (w - 0.5) * 0.9, 0.0, 1.0); vec3 c = mix(vec3(0.36, 0.05, 0.04), vec3(0.93, 0.30, 0.22), sun); c = mix(c, vec3(0.80, 0.52, 0.48), vAge * 0.55); gl_FragColor = vec4(c, a); #include <colorspace_fragment>
      }`.replace('; #include', ';\n#include') })); m.frustumCulled = false; m.renderOrder = 3; return m; };
  /** Cada quadro, entre begin e end: onde está cada caixa (time: relógio da partida). */
  function crates(list, time) {
    while (drops.length > list.length) { const g = drops.pop(); g.children[1].material.dispose(); root.remove(g); };
    list.forEach((c, i) => {
      if (!drops[i]) { const g = drops[i] = new THREE.Group(); g.add(new THREE.Mesh(dropBox, solid), smokeOf()); g.traverse((o) => { o.raycast = () => {}; }); root.add(g); }
      const up = Math.max(0, c.land - time) * 5.5, g = drops[i]; g.position.set(c.x, c.y + up, c.z); const f = g.children[1], u = f.material.uniforms, dt = Math.min(Math.max(time - (g.seen ?? time), 0), 0.1); g.seen = time; if (up <= 0) u.t.value = time - c.land; u.on.value = Math.min(1, Math.max(0, u.on.value + (up <= 0 && !c.open ? dt : -dt / 5))); f.visible = u.on.value > 0; // aberta a caixa, a fumaça se desfaz
      if (up > 0) { p.set(c.x, c.y + up - 0.3, c.z); api.chute(p, 0, 1, 3, 1.45); }
    });
  }
  const { solids } = info, secrets = createSecrets({ root, info, blocks }), bombs = createBombs({ root, blocks, ground, nature }), weather = createWeather({ root, scene, camera, info, solids, ground, blocks, nature });

  // ---------- Avião e paraquedas ----------
  const G = 0x5f6a58, D = 0x3f463c, plane = new THREE.Mesh(blocks([[3, 3, 17, 0, 0, 0, G], [2.4, 2.4, 3, 0, -0.1, -9.6, G], [2.5, 0.9, 0.6, 0, 0.7, -10.6, 0x9fc3d8], [28, 0.4, 3.4, 0, 1.6, -1, D], [10, 0.3, 2, 0, 1.4, 8.6, D], [0.35, 4, 2.6, 0, 3, 8.6, G], [1.8, 1.2, 0.3, 0, -0.6, 8.7, 0x22252a],
    ...[-9, -4.5, 4.5, 9].flatMap((x) => [[1.1, 1.1, 3, x, 1.2, -2.4, G], [0.3, 0.3, 0.6, x, 1.2, -4.1, 0x22252a]])]), solid), props = [-9, -4.5, 4.5, 9].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 0.08), matte(0x22252a)); m.position.set(x, 1.2, -4.4); plane.add(m); return m; });
  plane.visible = false; root.add(plane);
  const dome = new THREE.SphereGeometry(2.7, 14, 5, 0, Math.PI * 2, 0, 1.15).scale(1, 0.62, 0.8).translate(0, 3.6, 0), dc = []; // gomos claros e escuros
  for (let i = 0, a = dome.attributes.position; i < a.count; i++) { const k = Math.floor((Math.atan2(a.getZ(i), a.getX(i)) + Math.PI) / (Math.PI / 5)) % 2 ? 0.72 : 1; dc.push(k, k, k); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3));
  // Pano translúcido: 30% menor e mais transparente para quem está perto (o meu), para enxergar onde vai cair.
  const silk = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  silk.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = mix(0.3, 0.72, smoothstep(9.0, 24.0, length(vViewPosition)));\n#include <opaque_fragment>'); }; silk.customProgramCacheKey = () => 'paraquedas';
  dome.scale(CHUTE, CHUTE, CHUTE).translate(0, 0.35, 0);
  const chutes = inst(dome, silk, 40), CLOTH = [0xd9742b, 0xe6e4dc, 0x4d9dff, 0xc4301f, 0x7a9a4c]; chutes.setColorAt(0, color);
  const ropes = inst(blocks([-1, 1].flatMap((x) => [-0.28, 0.28].map((z) => [0.016, 3.5, 0.016, x * 0.95, 2.7, z, 0x2a2d31, -x * 0.5]))).scale(CHUTE, CHUTE, CHUTE).translate(0, 0.35, 0), solid, 40);
  let hung = 0;

  // ---------- Zona ----------
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 170, 96, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { t: { value: 0 }, r: { value: 1 } },
    vertexShader: 'varying vec2 vUv; varying float h, far; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); h = w.y; far = distance(w.xyz, cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float t, r; varying vec2 vUv; varying float h, far; void main(){ float close = 1.0 - smoothstep(25.0, 110.0, far), s = mix(0.5, sin((vUv.x * r * 1.6) + h * 0.12 - t * 1.2) * 0.5 + 0.5, close); float a = mix(0.07, 0.13, close) + 0.09 * s * s + 0.35 * exp(-max(h - 4.0, 0.0) * 0.12); gl_FragColor = vec4(0.22, 0.55, 1.0, a * (1.0 - smoothstep(50.0, 85.0, h))); }' }));
  wall.frustumCulled = false; wall.renderOrder = 5; root.add(wall);

  const api = {
    /** Para os testes: quantos itens e brilhos foram desenhados, e as malhas dos baús. */
    get drawn() { return { items: far.count + Object.values(kinds).reduce((n, k) => n + k.mesh.count, 0), beams: beam.count, chests: [...boxes, ...lids] }; },
    root, chests, plane, crates, secrets, bombs, weather,
    dirty() { wait = 0; },
    zone(z) { wall.position.set(z.x, 0, z.z); wall.scale.set(z.r, 1, z.r); wall.material.uniforms.r.value = z.r * 6.283; },
    /** Todos os paraquedas abertos deste quadro, um por vez, entre begin e end. */
    begin() { hung = 0; },
    chute(at, yaw, open, tone, size = 1) { if (hung >= 40) return; q.setFromAxisAngle(up, yaw); s.set(open, 0.4 + 0.6 * open, open).multiplyScalar(size); p.copy(at).setY(at.y + 0.9); m4.compose(p, q, s); chutes.setMatrixAt(hung, m4); chutes.setColorAt(hung, color.setHex(CLOTH[tone % CLOTH.length])); ropes.setMatrixAt(hung++, m4); },
    end() { chutes.count = ropes.count = hung; chutes.visible = ropes.visible = hung > 0; if (hung) { chutes.instanceMatrix.needsUpdate = ropes.instanceMatrix.needsUpdate = chutes.instanceColor.needsUpdate = true; } },
    update(dt, map) { secrets.update(dt, wall.material.uniforms.t.value, camera.position); wall.material.uniforms.t.value += dt; if (plane.visible) for (const m of props) m.rotation.z += dt * 30; if ((wait -= dt) <= 0) { wait = 0.3; items(map); } },
    dispose() { scene.remove(root); root.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); },
  };
  return api;
}
