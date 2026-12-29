// O que o Battle Royale desenha além da ilha e dos corpos: itens no chão, caixas, avião, paraquedas e a parede da zona.
// Tudo instanciado. Longe, cada item vira um bloco simples com o facho da cor da raridade: perde detalhe, nunca some.
import * as THREE from 'three';
import { matte } from '../look.js';
import { worldItem } from '../view/world.js';
import { TIERS } from './regras.js';

const NEAR = 38, MAX = 900;
const up = new THREE.Vector3(0, 1, 0);

/** Malha única de caixas: [largura, altura, fundo, x, y, z, cor]. */
function blocks(list) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [w, h, d, x, y, z, color, rz = 0] of list) {
    const g = new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z).toNonIndexed(); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    c.setHex(color); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const ammo = (c) => [[0.3, 0.16, 0.2, 0, 0.08, 0, 0x4d5440], [0.31, 0.05, 0.21, 0, 0.1, 0, c], [0.1, 0.03, 0.03, 0, 0.18, 0, 0x2a2d31]];
const vest = (c) => [[0.42, 0.14, 0.46, 0, 0.09, 0, c], [0.1, 0.12, 0.16, -0.14, 0.09, -0.29, c], [0.1, 0.12, 0.16, 0.14, 0.09, -0.29, c], [0.3, 0.05, 0.14, 0, 0.18, 0.1, 0x33372e], [0.3, 0.05, 0.1, 0, 0.18, -0.08, 0x33372e]];
const helmet = (c) => [[0.28, 0.13, 0.32, 0, 0.09, 0, c], [0.22, 0.08, 0.25, 0, 0.19, 0, c], [0.24, 0.04, 0.08, 0, 0.06, -0.18, 0x2a2d31]];
const SHAPES = {
  mm9: ammo(0xd6c25a), c556: ammo(0x6fae5a), c762: ammo(0xcf6a3a), c50: ammo(0xb33a2e),
  vest_epico: vest(0x5a4a7a), vest_lendario: vest(0x8a6a2a), vest_souvenir: vest(0xffc440), helmet_epico: helmet(0x5a4a7a), helmet_lendario: helmet(0x8a6a2a),
  bandagem: [[0.2, 0.12, 0.12, 0, 0.06, 0, 0xe6e4dc], [0.05, 0.125, 0.125, 0, 0.06, 0, 0xd23b2a]],
  avancada: [[0.28, 0.12, 0.2, 0, 0.06, 0, 0xe6e4dc], [0.16, 0.02, 0.05, 0, 0.125, 0, 0x2f7dd6], [0.05, 0.02, 0.16, 0, 0.125, 0, 0x2f7dd6]],
  kit: [[0.4, 0.2, 0.28, 0, 0.1, 0, 0xc4301f], [0.2, 0.02, 0.06, 0, 0.205, 0, 0xffffff], [0.06, 0.02, 0.2, 0, 0.205, 0, 0xffffff], [0.14, 0.04, 0.03, 0, 0.22, 0.12, 0x2a2d31]],
  energetico: [[0.09, 0.2, 0.09, 0, 0.1, 0, 0x2fb56a], [0.092, 0.05, 0.092, 0, 0.12, 0, 0xffe935], [0.07, 0.02, 0.07, 0, 0.21, 0, 0xaeb4b8]],
  device: [[0.3, 0.14, 0.22, 0, 0.07, 0, 0x2a2d31], [0.2, 0.03, 0.12, 0, 0.155, 0, 0x39ff9a]],
};
const keyOf = (it) => (it.kind === 'gun' || it.kind === 'knife' ? it.what : it.kind === 'vest' || it.kind === 'helmet' ? `${it.kind}_${it.what}` : it.what);

export function createVisual({ scene, camera, info }) {
  const root = new THREE.Group(); root.name = 'battle-royale'; scene.add(root);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), color = new THREE.Color();
  const solid = matte(0xffffff, { vertexColors: true });
  const inst = (geometry, material, n) => { const m = new THREE.InstancedMesh(geometry, material, n); m.count = 0; m.frustumCulled = false; m.raycast = () => {}; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(m); return m; };

  // ---------- Itens ----------
  const kinds = {}, tint = TIERS.map((t) => new THREE.Color(t.color));
  const kind = (k) => kinds[k] ??= SHAPES[k] ? { mesh: inst(blocks(SHAPES[k]), solid, 64), lift: 0.01, size: 1.15 } : (() => { const w = worldItem(k); return { mesh: inst(w.geometry, w.material, 32), lift: w.half + 0.02, size: 1.15 }; })();
  const far = inst(new THREE.BoxGeometry(0.62, 0.14, 0.24).translate(0, 0.09, 0), matte(0xffffff), MAX); far.setColorAt(0, tint[0]);
  // Facho: dois planos cruzados que somem para cima, na cor da raridade. Baixo e discreto de perto, visível de longe.
  const beamGeo = new THREE.BufferGeometry(), BP = [], BC = [], BI = [];
  for (let k = 0; k < 2; k++) { const x = k ? 0 : 1, z = k ? 1 : 0; for (const [u, v, a] of [[-0.09, 0, 0.75], [0.09, 0, 0.75], [0.05, 1.5, 0], [-0.05, 1.5, 0]]) { BP.push(u * x, v, u * z); BC.push(1, 1, 1, a); } const o = k * 4; BI.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(BP, 3)); beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(BC, 4)); beamGeo.setIndex(BI);
  const beam = inst(beamGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), MAX); beam.setColorAt(0, tint[0]);
  let wait = 0;
  function items(map) {
    for (const k in kinds) kinds[k].mesh.count = 0; let f = 0, b = 0; const e = camera.position;
    for (const it of map.values()) {
      const d = Math.hypot(it.x - e.x, it.y - e.y, it.z - e.z), close = d < NEAR, k = close ? kind(keyOf(it)) : null;
      q.setFromAxisAngle(up, it.yaw); s.setScalar(k ? k.size : 1); p.set(it.x, it.y + (k ? k.lift : 0), it.z); m4.compose(p, q, s);
      if (k && k.mesh.count < k.mesh.instanceMatrix.count) k.mesh.setMatrixAt(k.mesh.count++, m4); else if (f < MAX) { far.setMatrixAt(f, m4); far.setColorAt(f++, tint[it.tier]); }
      if (b < MAX) { s.set(Math.max(1, d / 22), 1 + Math.min(1.2, d / 60), Math.max(1, d / 22)); p.y = it.y + 0.05; m4.compose(p, q, s); beam.setMatrixAt(b, m4); beam.setColorAt(b++, tint[it.tier]); }
    }
    far.count = f; beam.count = b; for (const m of [far, beam, ...Object.values(kinds).map((k) => k.mesh)]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.visible = m.count > 0; }
  }

  // ---------- Caixas ----------
  const W = 0xffffff, DK = 0x8c8c8c, box = blocks([[1.1, 0.5, 0.66, 0, 0.25, 0, W], [1.12, 0.08, 0.68, 0, 0.2, 0, DK], [0.09, 0.52, 0.68, -0.4, 0.26, 0, DK], [0.09, 0.52, 0.68, 0.4, 0.26, 0, DK]]), lid = blocks([[1.14, 0.16, 0.7, 0, 0.08, -0.35, W], [0.16, 0.12, 0.05, 0, 0.02, -0.71, DK]]);
  const boxes = inst(box, solid, 48), lids = inst(lid, solid, 48), chestTint = [0x3d6f9e, 0x74479c, 0xb98a2c];
  function chests(list) {
    list.forEach((c, i) => {
      q.setFromAxisAngle(up, c.yaw); s.set(1, 1, 1); p.set(c.x, c.y, c.z); m4.compose(p, q, s); boxes.setMatrixAt(i, m4); boxes.setColorAt(i, color.setHex(chestTint[c.tier]));
      const back = new THREE.Vector3(0, 0.5, 0.33).applyQuaternion(q); if (c.open) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.75)); m4.compose(p.add(back), q, s); lids.setMatrixAt(i, m4); lids.setColorAt(i, color);
    });
    boxes.count = lids.count = list.length; for (const m of [boxes, lids]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); }
  }
  // Drops: caixa grande que desce de paraquedas, com fumaça vermelha para achar de longe.
  const dropBox = blocks([[1.5, 1.1, 1.1, 0, 0.55, 0, 0xb8322a], [1.54, 0.12, 1.14, 0, 0.3, 0, 0xe6e4dc], [1.54, 0.12, 1.14, 0, 0.85, 0, 0xe6e4dc], [0.14, 1.14, 1.14, -0.45, 0.56, 0, 0x2a2d31], [0.14, 1.14, 1.14, 0.45, 0.56, 0, 0x2a2d31]]), drops = [];
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xff4a34, transparent: true, opacity: 0.3, depthWrite: false }), smokeGeo = new THREE.CylinderGeometry(1.6, 0.35, 34, 10, 1, true).translate(0, 18, 0);
  /** Cada quadro, entre begin e end: onde está cada caixa (time: relógio da partida). */
  function crates(list, time) {
    while (drops.length > list.length) root.remove(drops.pop());
    list.forEach((c, i) => {
      if (!drops[i]) { const g = drops[i] = new THREE.Group(); g.add(new THREE.Mesh(dropBox, solid), new THREE.Mesh(smokeGeo, smokeMat)); g.traverse((o) => { o.raycast = () => {}; }); root.add(g); }
      const up = Math.max(0, c.land - time) * 5.5, g = drops[i]; g.position.set(c.x, c.y + up, c.z); g.children[1].visible = !c.open && up <= 0; g.children[0].visible = true;
      if (up > 0) { p.set(c.x, c.y + up - 0.3, c.z); api.chute(p, 0, 1, 3); }
    });
  }
  // Portas das salas subterrâneas: nesta versão todas são parede.
  { const list = info.pits.map(({ plug: b }) => [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, 0x9d9a91]); if (list.length) { const m = new THREE.Mesh(blocks(list), solid); m.raycast = () => {}; root.add(m); } }

  // ---------- Avião e paraquedas ----------
  const G = 0x5f6a58, D = 0x3f463c, plane = new THREE.Mesh(blocks([[3, 3, 17, 0, 0, 0, G], [2.4, 2.4, 3, 0, -0.1, -9.6, G], [2.5, 0.9, 0.6, 0, 0.7, -10.6, 0x9fc3d8], [28, 0.4, 3.4, 0, 1.6, -1, D], [10, 0.3, 2, 0, 1.4, 8.6, D], [0.35, 4, 2.6, 0, 3, 8.6, G], [1.8, 1.2, 0.3, 0, -0.6, 8.7, 0x22252a],
    ...[-9, -4.5, 4.5, 9].flatMap((x) => [[1.1, 1.1, 3, x, 1.2, -2.4, G], [0.3, 0.3, 0.6, x, 1.2, -4.1, 0x22252a]])]), solid), props = [-9, -4.5, 4.5, 9].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 0.08), matte(0x22252a)); m.position.set(x, 1.2, -4.4); plane.add(m); return m; });
  plane.visible = false; root.add(plane);
  const dome = new THREE.SphereGeometry(2.7, 14, 5, 0, Math.PI * 2, 0, 1.15).scale(1, 0.62, 0.8).translate(0, 3.6, 0), dc = []; // gomos claros e escuros
  for (let i = 0, a = dome.attributes.position; i < a.count; i++) { const k = Math.floor((Math.atan2(a.getZ(i), a.getX(i)) + Math.PI) / (Math.PI / 5)) % 2 ? 0.72 : 1; dc.push(k, k, k); }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3));
  const chutes = inst(dome, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 40), CLOTH = [0xd9742b, 0xe6e4dc, 0x4d9dff, 0xc4301f, 0x7a9a4c]; chutes.setColorAt(0, color);
  const ropes = inst(blocks([[0.03, 3.5, 0.03, -0.95, 2.7, 0, 0x2a2d31, 0.5], [0.03, 3.5, 0.03, 0.95, 2.7, 0, 0x2a2d31, -0.5]]), solid, 40);
  let hung = 0;

  // ---------- Zona ----------
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 170, 96, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { t: { value: 0 }, r: { value: 1 } },
    vertexShader: 'varying vec2 vUv; varying float h, far; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); h = w.y; far = distance(w.xyz, cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float t, r; varying vec2 vUv; varying float h, far; void main(){ float close = 1.0 - smoothstep(25.0, 110.0, far), s = mix(0.5, sin((vUv.x * r * 1.6) + h * 0.12 - t * 1.2) * 0.5 + 0.5, close); float a = mix(0.07, 0.13, close) + 0.09 * s * s + 0.35 * exp(-max(h - 4.0, 0.0) * 0.12); gl_FragColor = vec4(0.22, 0.55, 1.0, a * (1.0 - smoothstep(50.0, 85.0, h))); }' }));
  wall.frustumCulled = false; wall.renderOrder = 5; root.add(wall);

  const api = {
    root, chests, plane, crates,
    dirty() { wait = 0; },
    zone(z) { wall.position.set(z.x, 0, z.z); wall.scale.set(z.r, 1, z.r); wall.material.uniforms.r.value = z.r * 6.283; },
    /** Todos os paraquedas abertos deste quadro, um por vez, entre begin e end. */
    begin() { hung = 0; },
    chute(at, yaw, open, tone) { if (hung >= 40) return; q.setFromAxisAngle(up, yaw); s.set(open, 0.4 + 0.6 * open, open); p.copy(at).setY(at.y + 0.9); m4.compose(p, q, s); chutes.setMatrixAt(hung, m4); chutes.setColorAt(hung, color.setHex(CLOTH[tone % CLOTH.length])); ropes.setMatrixAt(hung++, m4); },
    end() { chutes.count = ropes.count = hung; chutes.visible = ropes.visible = hung > 0; if (hung) { chutes.instanceMatrix.needsUpdate = ropes.instanceMatrix.needsUpdate = chutes.instanceColor.needsUpdate = true; } },
    update(dt, map) { wall.material.uniforms.t.value += dt; if (plane.visible) for (const m of props) m.rotation.z += dt * 30; if ((wait -= dt) <= 0) { wait = 0.3; items(map); } },
    dispose() { scene.remove(root); root.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); },
  };
  return api;
}
