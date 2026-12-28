// Boneco cartunesco: geometria, esqueleto rígido e animação procedural.
// Cada triângulo pertence a UM osso só. Os mesmos triângulos são desenhados e testados pelo tiro, então a hitbox é o próprio modelo.
import * as THREE from 'three';
import { toon, inkMaterial } from './look.js';

export const BONES = { pelvis: 0, chest: 1, head: 2, upArmL: 3, foreArmL: 4, upArmR: 5, foreArmR: 6, thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, rifle: 13 };
const BONE_COUNT = 14;
export const BONE_PART = ['torso', 'torso', 'head', 'arm', 'arm', 'arm', 'arm', 'leg', 'leg', 'leg', 'leg', 'leg', 'leg', null];
const INK = 0.017;

// Medidas do esqueleto (metros)
const THIGH = 0.37, SHIN = 0.355, ANKLE = 0.085, TOE = 0.13, HEEL = 0.055, HIP_X = 0.098;
const UPARM = 0.27, FOREARM = 0.3, SHOULDER_X = 0.222, SHOULDER_Y = 0.35, WAIST = 0.1, NECK = 0.43;
const LEG = THIGH + SHIN - 0.002;

const VARIANTS = [
  { cloth: 0xd9482f, cloth2: 0xb93a2b, vest: 0x3a2a5c, pouch: 0x54407f, helmet: 0x4a3573, trim: 0xffd62e, glove: 0x2c2440, boot: 0x33264a, skin: 0xf2b083, brow: 0x5a2d1c },
  { cloth: 0x2c7fc0, cloth2: 0x235f99, vest: 0xffc23c, pouch: 0xe89a26, helmet: 0xffb52e, trim: 0xffffff, glove: 0x23324a, boot: 0x2b3550, skin: 0xb8744a, brow: 0x2c1a14 },
];
const COMMON = { white: 0xffffff, ink: 0x24123a, gun: 0x39404f, gunLight: 0x6d7a90, wood: 0xb86b3a, glass: 0x7fe6ee, mouth: 0x7d2f33 };

// ---------- Geometria ----------
/** Caixa de cantos arredondados com normais contínuas (o contorno não abre fresta). */
function roundBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal;
  const half = [w / 2, h / 2, d / 2];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], o = [0, 0, 0], c = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      const s = Math.sign(v[a]); c[a] = s * (half[a] - r);
      o[a] = Math.abs(v[a]) > 0.4 ? s : 0;
    }
    const l = Math.hypot(...o);
    p.setXYZ(i, c[0] + o[0] / l * r, c[1] + o[1] / l * r, c[2] + o[2] / l * r);
    n.setXYZ(i, o[0] / l, o[1] / l, o[2] / l);
  }
  return g;
}
/** Caixa chanfrada de 44 triângulos para as peças pequenas. */
function chamfer(w, h, d, r) {
  const pos = [], nor = [], idx = [], half = [w / 2, h / 2, d / 2], at = (c, a) => c * 3 + a; // canto c, face do eixo a
  const sg = (c, a) => (c >> a & 1 ? 1 : -1);
  for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) { pos.push(sg(c, k) * (half[k] - (k === a ? 0 : r))); nor.push(k === a ? sg(c, k) : 0); }
  const V3 = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const tri = (a, b, c) => { const A0 = V3(a), n = V3(b).sub(A0).cross(V3(c).sub(A0)); idx.push(a, ...(n.dot(A0.add(V3(b)).add(V3(c))) > 0 ? [b, c] : [c, b])); };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  for (let a = 0; a < 3; a++) {
    const u = 1 << (a + 1) % 3, v = 1 << (a + 2) % 3, bit = 1 << a, b = (a + 1) % 3;
    for (const f of [0, bit]) quad(at(f, a), at(f | u, a), at(f | u | v, a), at(f | v, a));
    for (const e of [0, bit, u, bit | u]) quad(at(e, a), at(e | v, a), at(e | v, b), at(e, b)); // aresta entre as faces a e b
  }
  for (let c = 0; c < 8; c++) tri(at(c, 0), at(c, 1), at(c, 2));
  const g = new THREE.BufferGeometry();
  g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
const ball = (rx, ry = rx, rz = rx, ws = 10, hs = 7) => {
  const g = new THREE.SphereGeometry(1, ws, hs), n = g.attributes.normal;
  g.scale(rx, ry, rz);
  for (let i = 0; i < n.count; i++) { // scale() já corrige a normal pela inversa; só garante o tamanho 1
    const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) || 1; n.setXYZ(i, n.getX(i) / l, n.getY(i) / l, n.getZ(i) / l);
  }
  return g;
};
/** Sólido de revolução fechado; perfil [[raio, y], ...] de baixo para cima. */
function lathe(profile, seg = 9) {
  const pts = [new THREE.Vector2(0, profile[0][1]), ...profile.map(([r, y]) => new THREE.Vector2(r, y)), new THREE.Vector2(0, profile.at(-1)[1])];
  return new THREE.LatheGeometry(pts, seg);
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
/** Afina a peça ao longo de Y: escala sx/sz em função da altura. */
function taper(g, fn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const [x, z] = fn(p.getY(i)); p.setX(i, p.getX(i) * x); p.setZ(i, p.getZ(i) * z); }
  return g;
}

function parts() {
  const list = [];
  const add = (bone, color, geo, pos = [0, 0, 0], rot = [0, 0, 0], ink = true) => {
    geo.rotateX(rot[0]); geo.rotateY(rot[1]); geo.rotateZ(rot[2]); geo.translate(...pos);
    list.push({ bone, color, geo, ink });
  };
  const B = BONES;
  // Quadril
  add(B.pelvis, 'cloth2', roundBox(0.33, 0.22, 0.235, 0.075), [0, 0.0, 0]);
  add(B.pelvis, 'glove', chamfer(0.345, 0.062, 0.25, 0.028), [0, 0.095, 0]);
  add(B.pelvis, 'trim', box(0.07, 0.05, 0.02), [0, 0.095, -0.128], [0, 0, 0], false);
  add(B.pelvis, 'pouch', chamfer(0.075, 0.12, 0.13, 0.025), [0.178, 0.035, 0.01]);
  // Tronco
  add(B.chest, 'cloth', taper(roundBox(0.39, 0.44, 0.24, 0.085), (y) => { const t = (y + 0.22) / 0.44; return [0.86 + 0.18 * t, 0.94 + 0.08 * t]; }), [0, 0.2, 0]);
  add(B.chest, 'vest', taper(roundBox(0.4, 0.33, 0.29, 0.07), (y) => { const t = (y + 0.165) / 0.33; return [0.9 + 0.08 * t, 0.98 + 0.04 * t]; }), [0, 0.185, -0.004]);
  for (const x of [-0.108, 0, 0.108]) {
    add(B.chest, 'pouch', chamfer(0.092, 0.125, 0.06, 0.02), [x, 0.115, -0.158]);
    add(B.chest, 'trim', box(0.034, 0.03, 0.012), [x, 0.15, -0.189], [0, 0, 0], false);
  }
  add(B.chest, 'trim', box(0.15, 0.045, 0.014), [-0.075, 0.27, -0.152], [0, 0, 0], false);
  for (const x of [-0.115, 0.115]) add(B.chest, 'vest', chamfer(0.08, 0.075, 0.268, 0.028), [x, 0.383, -0.005]);
  add(B.chest, 'pouch', roundBox(0.27, 0.29, 0.12, 0.045), [0, 0.215, 0.175]);
  add(B.chest, 'trim', box(0.17, 0.03, 0.012), [0, 0.24, 0.238], [0, 0, 0], false);
  add(B.chest, 'cloth2', lathe([[0.098, 0], [0.108, 0.03], [0.085, 0.07]], 10), [0, 0.38, 0]);
  // Cabeça: parte alta do pescoço, rosto e capacete
  add(B.head, 'skin', lathe([[0.066, 0], [0.066, 0.1]], 9), [0, 0.0, 0.005]);
  add(B.head, 'skin', taper(ball(0.152, 0.158, 0.15, 12, 8), (y) => [y < 0 ? 1 + y * 0.6 : 1, 1]), [0, 0.18, -0.01]);
  add(B.head, 'brow', ball(0.153, 0.13, 0.12, 10, 6), [0, 0.215, 0.036], [0, 0, 0], false); // cabelo na nuca
  add(B.head, 'skin', ball(0.03, 0.04, 0.024, 6, 5), [-0.152, 0.17, 0.0]);
  add(B.head, 'skin', ball(0.03, 0.04, 0.024, 6, 5), [0.152, 0.17, 0.0]);
  add(B.head, 'skin', ball(0.026, 0.024, 0.03, 7, 5), [0, 0.142, -0.158], [0, 0, 0], false);
  for (const s of [-1, 1]) {
    add(B.head, 'white', ball(0.04, 0.046, 0.02, 10, 6), [0.056 * s, 0.183, -0.146], [0, -0.32 * s, 0], false);
    add(B.head, 'ink', ball(0.019, 0.025, 0.011, 8, 5), [0.049 * s, 0.18, -0.1635], [0, -0.26 * s, 0], false);
    add(B.head, 'white', ball(0.0065, 0.0075, 0.005, 5, 4), [0.054 * s, 0.189, -0.1735], [0, 0, 0], false);
    add(B.head, 'brow', box(0.078, 0.02, 0.026), [0.06 * s, 0.231, -0.158], [0, -0.32 * s, 0.2 * s], false);
    add(B.head, 'trim', chamfer(0.035, 0.115, 0.1, 0.016), [0.176 * s, 0.215, 0.012]);
    add(B.head, 'glove', box(0.014, 0.15, 0.024), [0.128 * s, 0.12, -0.03], [0.25, 0, -0.3 * s], false);
  }
  add(B.head, 'mouth', box(0.058, 0.014, 0.014), [0.006, 0.093, -0.128], [0.35, 0, 0.12], false);
  add(B.head, 'helmet', new THREE.LatheGeometry([[0, -0.012], [0.168, -0.012], [0.192, -0.02], [0.194, 0.02], [0.182, 0.09], [0.142, 0.15], [0.078, 0.183], [0, 0.193]].map((q) => new THREE.Vector2(...q)), 12), [0, 0.257, 0.012]);
  add(B.head, 'helmet', chamfer(0.28, 0.026, 0.1, 0.012), [0, 0.256, -0.17], [0.16, 0, 0]);
  add(B.head, 'trim', chamfer(0.055, 0.03, 0.27, 0.014), [0, 0.439, 0.012]);
  add(B.head, 'glove', chamfer(0.26, 0.036, 0.05, 0.014), [0, 0.312, -0.162], [-0.12, 0, 0]);
  for (const s of [-1, 1]) add(B.head, 'glass', chamfer(0.105, 0.062, 0.034, 0.015), [0.06 * s, 0.324, -0.186], [-0.2, -0.24 * s, 0]);
  // Braços (a luva faz parte do antebraço: mão = braço)
  for (const [up, fore, s] of [[B.upArmL, B.foreArmL, -1], [B.upArmR, B.foreArmR, 1]]) {
    add(up, 'cloth', lathe([[0.045, -0.305], [0.064, -0.28], [0.072, -0.13], [0.084, -0.03], [0.075, 0.03], [0.042, 0.066]], 8));
    add(up, 'trim', lathe([[0.076, -0.03], [0.081, -0.015], [0.081, 0.015], [0.076, 0.03]], 8), [0, -0.125, 0]);
    add(fore, 'cloth', lathe([[0.056, -0.21], [0.069, -0.1], [0.066, 0.0], [0.04, 0.05]], 8));
    add(fore, 'glove', lathe([[0.056, -0.028], [0.069, -0.018], [0.066, 0.022], [0.055, 0.028]], 8), [0, -0.205, 0]);
    add(fore, 'glove', roundBox(0.092, 0.12, 0.098, 0.034), [0, -0.28, 0]);
    add(fore, 'glove', chamfer(0.036, 0.07, 0.04, 0.015), [-0.052 * s, -0.262, 0.026], [0, 0, 0.35 * s]);
  }
  // Pernas
  for (const [th, sh, ft, s] of [[B.thighL, B.shinL, B.footL, -1], [B.thighR, B.shinR, B.footR, 1]]) {
    add(th, 'cloth2', lathe([[0.05, -0.425], [0.077, -0.375], [0.088, -0.22], [0.106, -0.06], [0.098, 0.03], [0.055, 0.075]], 8));
    if (s < 0) add(th, 'pouch', chamfer(0.05, 0.13, 0.11, 0.02), [-0.098, -0.17, 0.0]);
    add(sh, 'cloth2', lathe([[0.066, -0.22], [0.083, -0.12], [0.079, 0.0], [0.05, 0.05]], 8));
    add(sh, 'vest', chamfer(0.108, 0.13, 0.05, 0.022), [0, 0.0, -0.066]);
    add(sh, 'boot', lathe([[0.06, -0.36], [0.075, -0.33], [0.081, -0.18], [0.07, -0.165]], 8));
    add(ft, 'boot', roundBox(0.122, 0.105, 0.27, 0.042), [0, -0.018, -0.052]);
    add(ft, 'glove', chamfer(0.132, 0.03, 0.285, 0.012), [0, -0.07, -0.053]);
    add(ft, 'trim', box(0.07, 0.012, 0.03), [0, 0.034, -0.1], [0, 0, 0], false);
  }
  // Rifle genérico: origem no punho, cano para -Z. Não registra nem bloqueia tiro.
  const R = B.rifle;
  add(R, 'gun', chamfer(0.055, 0.085, 0.29, 0.014), [0, 0.055, -0.06]);
  add(R, 'gun', chamfer(0.04, 0.11, 0.05, 0.012), [0, -0.02, 0.02], [0.3, 0, 0]);
  add(R, 'gun', chamfer(0.04, 0.16, 0.062, 0.012), [0, -0.055, -0.115], [-0.22, 0, 0]);
  add(R, 'wood', chamfer(0.06, 0.062, 0.2, 0.018), [0, 0.052, -0.295]);
  add(R, 'gunLight', lathe([[0.016, 0], [0.016, 0.2], [0.024, 0.205], [0.024, 0.255]], 7), [0, 0.06, -0.38], [-Math.PI / 2, 0, 0]);
  add(R, 'wood', taper(chamfer(0.046, 0.21, 0.1, 0.018), (y) => [1, 0.85 - y * 1.6]), [0, 0.032, 0.18], [Math.PI / 2, 0, 0]);
  add(R, 'gunLight', box(0.02, 0.028, 0.16), [0, 0.108, -0.06], [0, 0, 0], false);
  add(R, 'gun', box(0.012, 0.04, 0.012), [0, 0.095, -0.5], [0, 0, 0], false);
  return list;
}

let shared = null;
function buildShared() {
  const list = parts();
  // Ordem: corpo com contorno, detalhes do corpo, rifle. O índice do corpo vem primeiro (hitCount) para os testes.
  const isGun = (p) => p.bone === BONES.rifle;
  list.sort((a, b) => (isGun(a) - isGun(b)));
  let nv = 0, ni = 0;
  for (const p of list) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), ink = new Float32Array(nv * 3);
  const skin = new Uint8Array(nv * 4), weight = new Uint8Array(nv * 4), idx = [], inkIdx = [];
  const tris = Array.from({ length: BONE_COUNT }, () => []);
  const ranges = [];
  let v0 = 0, hitCount = 0;
  for (const p of list) {
    const gp = p.geo.attributes.position, gn = p.geo.attributes.normal, gi = p.geo.index, n = gp.count;
    const sum = new Map(), key = (i) => `${Math.round(gp.getX(i) * 1e4)},${Math.round(gp.getY(i) * 1e4)},${Math.round(gp.getZ(i) * 1e4)}`;
    for (let i = 0; i < n; i++) { const k = key(i), s = sum.get(k) || [0, 0, 0]; s[0] += gn.getX(i); s[1] += gn.getY(i); s[2] += gn.getZ(i); sum.set(k, s); }
    for (let i = 0; i < n; i++) {
      const o = v0 + i, s = sum.get(key(i)), l = Math.hypot(...s) || 1;
      for (let a = 0; a < 3; a++) { pos[o * 3 + a] = gp.array[i * 3 + a]; nor[o * 3 + a] = gn.array[i * 3 + a]; ink[o * 3 + a] = s[a] / l; }
      skin[o * 4] = p.bone; weight[o * 4] = 255;
    }
    ranges.push([v0, n, p.color]);
    for (let i = 0; i < gi.count; i += 3) {
      const t = [gi.getX(i) + v0, gi.getX(i + 1) + v0, gi.getX(i + 2) + v0];
      const q = t.map((j) => new THREE.Vector3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]));
      const e1 = q[1].clone().sub(q[0]), e2 = q[2].clone().sub(q[0]);
      if (new THREE.Vector3().crossVectors(e1, e2).lengthSq() < 1e-14) continue; // degenerado nos polos
      idx.push(...t);
      if (p.ink) inkIdx.push(...t);
      if (!isGun(p)) { hitCount += 3; tris[p.bone].push(...q[0], ...e1, ...e2); }
    }
    v0 += n;
  }
  const A = (arr, n, norm) => new THREE.BufferAttribute(arr, n, norm);
  const aPos = A(pos, 3), aNor = A(nor, 3), aInk = A(ink, 3), aSkin = A(skin, 4), aWeight = A(weight, 4, true), aIdx = A(new Uint16Array(idx), 1);
  const base = (index, normal) => {
    const g = new THREE.BufferGeometry();
    g.setIndex(index); g.setAttribute('position', aPos); g.setAttribute('normal', normal); g.setAttribute('skinIndex', aSkin); g.setAttribute('skinWeight', aWeight);
    return g;
  };
  const bodies = VARIANTS.map((pal) => {
    const g = base(aIdx, aNor), col = new Float32Array(nv * 3), c = new THREE.Color();
    for (const [s, n, name] of ranges) { c.setHex(pal[name] ?? COMMON[name]); for (let i = s; i < s + n; i++) c.toArray(col, i * 3); }
    g.setAttribute('color', A(col, 3));
    return g;
  });
  const hit = tris.map((t) => {
    const a = new Float64Array(t), bb = new THREE.Box3(), v = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = 0; i < a.length; i += 9) { v.fromArray(a, i); bb.expandByPoint(v); for (const j of [3, 6]) bb.expandByPoint(e.fromArray(a, i + j).add(v)); }
    const s = bb.getBoundingSphere(new THREE.Sphere());
    return { tris: a, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius };
  });
  shared = { bodies, ink: base(A(new Uint16Array(inkIdx), 1), aInk), hit, hitCount, triangles: idx.length / 3 };
}
export function sharedModel() { if (!shared) buildShared(); return shared; }

// ---------- Matemática sem alocação ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
export const wrap = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
/** Mola criticamente amortecida com solução exata: igual em qualquer dt. s = {x,v}. */
function spring(s, target, w, dt) {
  const d = s.x - target, e = Math.exp(-w * dt), t = (s.v + w * d) * dt;
  s.x = target + (d + t) * e; s.v = (s.v - w * t) * e;
}
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), sp = () => ({ x: 0, v: 0 });
const eul = new THREE.Euler(0, 0, 0, 'YXZ');
const qe = (q, x, y, z) => q.setFromEuler(eul.set(x, y, z, 'YXZ'));
const P = V(), C = V(), H = V(), hipP = V(), A = V(), T = V(), K = V(), d1 = V(), n1 = V(), b1 = V(), pole = V(), rp = V(), tmp = V(), right = V(), up = V();
const Qp = Q(), Qc = Q(), Qh = Q(), Qr = Q(), Qf = Q(), Qt = Q(), q1 = Q(), q2 = Q(), IDQ = Q();
const ONE = new THREE.Vector3(1, 1, 1);
const gripL = V();

/** Osso com -Y ao longo de dir e X no eixo da dobradiça. */
function setBone(m, o, dir, hinge) {
  const zx = -(hinge.y * dir.z - hinge.z * dir.y), zy = -(hinge.z * dir.x - hinge.x * dir.z), zz = -(hinge.x * dir.y - hinge.y * dir.x);
  const e = m.elements;
  e[0] = hinge.x; e[1] = hinge.y; e[2] = hinge.z; e[4] = -dir.x; e[5] = -dir.y; e[6] = -dir.z;
  e[8] = zx; e[9] = zy; e[10] = zz; e[12] = o.x; e[13] = o.y; e[14] = o.z;
}
/** IK de dois ossos. n1 deve trazer a normal do plano e b1 o lado para onde a junta dobra. Ajusta T se estiver fora do alcance. */
function twoBone(m1, m2, from, to, l1, l2) {
  let d = d1.length(); const max = l1 + l2 - 0.002, min = Math.abs(l1 - l2) + 0.12;
  d1.multiplyScalar(1 / (d || 1));
  if (d > max || d < min) { d = clamp(d, min, max); to.copy(from).addScaledVector(d1, d); }
  const a = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  K.copy(from).addScaledVector(d1, a).addScaledVector(b1, h);
  setBone(m1, from, tmp.subVectors(K, from).multiplyScalar(1 / l1), n1);
  setBone(m2, K, tmp.subVectors(to, K).multiplyScalar(1 / l2), n1);
}
function solveLeg(m1, m2, hip, ankle, rightAxis) {
  d1.subVectors(ankle, hip);
  tmp.copy(d1).normalize();
  n1.copy(rightAxis).addScaledVector(tmp, -rightAxis.dot(tmp)).normalize();
  b1.crossVectors(n1, tmp); // joelho sempre para a frente
  twoBone(m1, m2, hip, ankle, THIGH, SHIN);
}
function solveArm(m1, m2, shoulder, hand, poleDir) {
  d1.subVectors(hand, shoulder);
  tmp.copy(d1).normalize();
  b1.copy(poleDir).addScaledVector(tmp, -poleDir.dot(tmp)).normalize();
  n1.crossVectors(b1, tmp);
  twoBone(m1, m2, shoulder, hand, UPARM, FOREARM);
}

const newFoot = (side) => ({ side, x: 0, y: 0, z: 0, yaw: 0, sx: 0, sy: 0, sz: 0, syaw: 0, swing: false, armed: true, s: 0, rate: 4, lift: 0, high: 0.07, tip: { x: 0, v: 0 }, pitch: 0, nx: 0, nz: 0, ankle: V(), ground: V(), tilt: Q() });

/**
 * Boneco animado. drive (preenchido por characters.js): position, yaw, velocity, onGround, crouch (bool),
 * ground(x,y,z,out) -> altura e normal do chão naquele ponto.
 */
export class Rig {
  constructor(variant = 0) {
    const g = sharedModel();
    this.root = new THREE.Group(); this.root.name = 'personagem'; this.root.matrixAutoUpdate = false;
    this.bones = Array.from({ length: BONE_COUNT }, (_, i) => { const b = new THREE.Bone(); b.name = Object.keys(BONES)[i]; b.matrixAutoUpdate = false; return b; });
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    const make = (geo, mat) => {
      const m = new THREE.SkinnedMesh(geo, mat);
      m.bind(this.skeleton, new THREE.Matrix4());
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.9);
      m.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -1, -2), new THREE.Vector3(2, 2.8, 2));
      m.matrixAutoUpdate = false;
      this.root.add(m);
      return m;
    };
    this.mesh = make(g.bodies[variant % g.bodies.length], toon(0xffffff, { vertexColors: true }));
    this.outline = make(g.ink, inkMaterial(INK)); this.outline.name = 'outline'; this.outline.raycast = () => {};
    for (const b of this.bones) this.mesh.add(b);
    this.feet = [newFoot(-1), newFoot(1)];
    this.crouch = sp(); this.dip = sp(); this.fx = sp(); this.fz = sp(); this.fy = sp(); this.hx = sp(); this.hz = sp(); this.lean = sp(); this.turn = sp(); this.acc = sp(); this.ready = sp();
    this.groundHit = { y: 0, nx: 0, nz: 0 };
    this.fallDir = V(); this.pelvis = V();
    this.reset(null);
  }

  /** Encaixa tudo no lugar, sem transição (nascimento). */
  reset(drive) {
    for (const s of [this.crouch, this.dip, this.fx, this.fz, this.fy, this.hx, this.hz, this.lean, this.turn, this.acc, this.ready]) { s.x = 0; s.v = 0; }
    this.slope = 0; this.speed = 0; this.phase = 0; this.air = 0; this.moving = false; this.dead = false; this.deadT = 0; this.scale = 1; this.drop = 0; this.breath = Math.random() * 6;
    this.wasGround = true; this.vy = 0; this.lastSpeed = 0; this.move = 0; this.fallSide = 0; this.fallDir.set(0, 0, 0);
    if (!drive) return;
    this.visY = this.lastVis = drive.position.y; this.lastX = drive.position.x; this.lastZ = drive.position.z; this.lastYaw = drive.yaw;
    for (const f of this.feet) { this.home(f, drive, 0, 0); f.swing = false; f.armed = true; f.pitch = f.tip.x = f.tip.v = 0; f.lift = 0; f.nx = f.nz = 0; f.x = f.tx; f.z = f.tz; f.y = drive.position.y; f.yaw = f.tyaw; this.probe(f, drive); }
    this.update(0, drive);
  }
  /** Ponto de descanso do pé no mundo, mais um avanço (ax,az) no mundo. */
  home(f, drive, ax, az, yawAhead = 0) {
    const yaw = drive.yaw + yawAhead, w = lerp(0.115, 0.075, ss(1.5, 5, this.speed)) + this.crouch.x * 0.045 * (1 - this.move), z = f.side * -0.055 * (1 - this.move) * (1 + this.crouch.x * 1.6);
    const c = Math.cos(yaw), s = Math.sin(yaw), x = f.side * w;
    // base do atirador: pé esquerdo um pouco à frente
    f.tx = drive.position.x + ax + c * x + s * -z; f.tz = drive.position.z + az - s * x + c * -z; f.tyaw = yaw - f.side * lerp(0.2, 0.04, this.move);
  }
  probe(f, drive) {
    const h = this.groundHit;
    h.y = drive.position.y; h.nx = h.nz = 0;
    drive.ground?.(f.x, drive.position.y, f.z, h);
    f.y = h.y; f.nx = h.nx; f.nz = h.nz;
  }
  /** Tranco leve ao ser atingido. dx,dz: direção do tiro no mundo. */
  flinch(part, dx, dz, yaw, power) {
    const c = Math.cos(yaw), s = Math.sin(yaw), lx = c * dx - s * dz, lz = s * dx + c * dz;
    const p = clamp(power, 0.35, 1), body = part === 'head' ? 2 : part === 'torso' ? 4.6 : part === 'arm' ? 3 : 1.6;
    this.fx.v = clamp(this.fx.v + lz * body * p, -7, 7); this.fz.v = clamp(this.fz.v - lx * body * p, -7, 7);
    this.fy.v = clamp(this.fy.v + (part === 'arm' ? 4 : 1.5) * p * (lx > 0 ? 1 : -1), -6, 6);
    this.hx.v = clamp(this.hx.v + (lz * 4 - 1.2) * p, -9, 9); this.hz.v = clamp(this.hz.v - lx * 4 * p, -9, 9);
    if (part === 'leg') this.dip.v = Math.max(this.dip.v - 2.2 * p, -4);
  }
  die(dx, dz, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw), l = Math.hypot(dx, dz) || 1;
    this.fallDir.set((c * dx - s * dz) / l, 0, (s * dx + c * dz) / l);
    this.dead = true; this.deadT = 0; this.fallSide = this.fallDir.x >= 0 ? 1 : -1;
  }

  update(dt, drive) {
    const k = (r) => 1 - Math.exp(-r * dt), pos = drive.position, yaw = drive.yaw, vel = drive.velocity, live = !this.dead;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    // ----- parâmetros suaves -----
    const hs = Math.hypot(vel.x, vel.z);
    this.speed += (hs - this.speed) * k(16);
    const speed = this.speed;
    const grounded = drive.onGround;
    spring(this.crouch, live && drive.crouch ? 1 : 0, 13, dt);
    const cr = clamp(this.crouch.x, 0, 1), run = ss(2.5, 4.3, speed);
    this.move += ((live && hs > 0.25 ? ss(0.1, 1.2, hs) : 0) - this.move) * k(11);
    const mv = this.move;
    if (dt > 0) {
      const yr = wrap(yaw - this.lastYaw) / dt; this.lastYaw = yaw;
      spring(this.turn, clamp(yr, -7, 7), 9, dt);
      spring(this.acc, clamp((speed - this.lastSpeed) / dt, -12, 12), 9, dt); this.lastSpeed = speed;
    }
    spring(this.lean, live ? clamp(this.turn.x * speed * 0.036, -0.24, 0.24) : 0, 10, dt);
    this.air += ((grounded ? 0 : 1) - this.air) * k(grounded ? 20 : 13);
    if (grounded && !this.wasGround) this.dip.v -= clamp(-this.vy, 0, 9) * 0.62;
    if (!grounded) this.vy = vel.y;
    this.wasGround = grounded;
    spring(this.dip, 0, 13, dt);
    for (const s of [0, 1, 2, 3, 4]) spring(s === 0 ? this.fx : s === 1 ? this.fz : s === 2 ? this.fy : s === 3 ? this.hx : this.hz, 0, s < 3 ? 13 : 16, dt);
    if (grounded) this.visY += (pos.y - this.visY) * k(24); else this.visY = Math.abs(pos.y - this.visY) < 0.02 ? pos.y : this.visY + (pos.y - this.visY) * k(40);
    this.visY = clamp(this.visY, pos.y - 0.3, pos.y + 0.3);
    this.breath += dt * lerp(1.75, 3.6, mv);
    const air = ss(0, 1, this.air);

    // ----- passos: pé apoiado fica travado no mundo, então nunca patina -----
    const wasMoving = this.moving;
    this.moving = live && grounded && hs > (wasMoving ? 0.22 : 0.4);
    this.slope += (Math.min(0.4, Math.max(Math.hypot(this.feet[0].nx, this.feet[0].nz), Math.hypot(this.feet[1].nx, this.feet[1].nz))) - this.slope) * k(8); // rampa: passos mais curtos
    const cycle = (0.52 + 0.39 * speed - 0.12 * cr) * (1 - 0.75 * this.slope), duty = Math.min(lerp(0.62, 0.36, run), lerp(0.76 - 0.03 * run, 0.6, cr) / cycle);
    if (this.moving && !wasMoving && mv < 0.25) this.phase = duty + (this.feet[0].z * cy + this.feet[0].x * sy > this.feet[1].z * cy + this.feet[1].x * sy ? 0 : 0.5);
    const dph = this.moving ? speed * dt / cycle : 0;
    this.phase = (this.phase + dph) % 1;
    const ph = this.phase, inv = 1 / (hs || 1);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = this.feet[1 - i];
      if (!f.swing || !live) f.lift *= Math.exp(-18 * dt);
      if (!live) { f.swing = false; continue; }
      if (!grounded) { // no ar o apoio acompanha o corpo; ao pousar, trava onde estiver
        this.home(f, drive, 0, 0);
        const q = k(9);
        f.x += pos.x - this.lastX; f.z += pos.z - this.lastZ; f.y += this.visY - this.lastVis;
        f.x += (f.tx - f.x) * q; f.z += (f.tz - f.z) * q; f.y += (this.visY - f.y) * q; f.yaw += wrap(f.tyaw - f.yaw) * q; f.nx -= f.nx * q; f.nz -= f.nz * q;
        f.swing = false; f.armed = true; f.landed = false;
        continue;
      }
      if (f.landed === false) { f.landed = true; this.probe(f, drive); }
      const fr = (ph + i * 0.5) % 1;
      if (fr < duty) f.armed = true;
      if (!f.swing) {
        this.home(f, drive, 0, 0);
        const err = Math.hypot(f.x - f.tx, f.z - f.tz), twist = Math.abs(wrap(f.yaw - f.tyaw));
        const step = this.moving ? fr >= duty && f.armed : !o.swing && (err > 0.075 || twist > 0.4) && err >= Math.hypot(o.x - (o.tx ?? o.x), o.z - (o.tz ?? o.z)) - 0.05;
        if (step || err > 0.62) {
          f.swing = true; f.armed = false; f.s = 0; f.sx = f.x; f.sy = f.y; f.sz = f.z; f.syaw = f.yaw;
        }
      }
      if (f.swing) {
        const rate = Math.max(this.moving ? speed / cycle / (1 - duty) : 0, 3.1);
        f.s = Math.min(1, f.s + rate * dt);
        const left = (1 - f.s) / rate, reach = this.moving ? duty * cycle * lerp(0.5, 0.42, run) : 0;
        this.home(f, drive, vel.x * (left + reach * inv), vel.z * (left + reach * inv), clamp(this.turn.x * left, -0.6, 0.6));
        const e = f.s * f.s * (3 - 2 * f.s);
        f.x = lerp(f.sx, f.tx, e); f.z = lerp(f.sz, f.tz, e);
        f.yaw = f.syaw + wrap(f.tyaw - f.syaw) * e;
        const gx = f.x, gz = f.z;
        this.probe(f, drive); // altura do chão embaixo do pé (rampas e degraus)
        f.y = lerp(f.sy, f.y, ss(0.1, 0.9, f.s)); f.x = gx; f.z = gz;
        f.high = lerp(0.06, lerp(0.1, 0.23, run), mv);
        const u = Math.sin(Math.PI * Math.pow(f.s, lerp(0.92, 0.78, run))); f.lift = u * u * f.high;
        if (f.s >= 1) { f.swing = false; f.lift = 0; }
      }
    }

    this.lastX = pos.x; this.lastZ = pos.z; this.lastVis = this.visY;

    // ----- quadril -----
    const c1 = Math.cos(TAU * ph), c2 = Math.cos(2 * TAU * (ph - duty / 2)), side = Math.cos(TAU * (ph - duty / 2)), gait = mv * (1 - air);
    const br = Math.sin(this.breath), aim = 1 - run;
    let hipY = lerp(0.775, 0.45, cr) - 0.02 * mv * (1 - run) - 0.045 * run + gait * c2 * lerp(0.016, -0.034, run) + this.dip.x + br * 0.004 * (1 - mv);
    hipY += air * 0.02 - this.slope * 0.3 * mv * (1 - cr);
    hipY = Math.max(hipY, 0.33);
    P.set(-side * lerp(0.028, 0.016, run) * gait, hipY, cr * 0.05 - run * 0.02);
    const twist = -c1 * lerp(0.1, 0.2, run) * gait;
    const pitchBody = -(0.03 * mv + 0.2 * run + 0.08 * cr) - clamp(this.acc.x * 0.018, -0.16, 0.16) * (1 - air) + this.fx.x * 0.35;
    qe(Qp, pitchBody, twist, this.lean.x * 0.75 + side * 0.03 * gait + this.fz.x * 0.35);

    // ----- pés no espaço do boneco -----
    let need = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], wx = f.x - pos.x, wz = f.z - pos.z;
      const lx = cy * wx - sy * wz, lz = sy * wx + cy * wz, ly = f.y - this.visY + f.lift;
      const fy = wrap(f.yaw - yaw), behind = lz - P.z;
      let want = f.swing ? lerp(-lerp(0.3, 1.05, run), 0.24, ss(0, 0.85, f.s)) * mv : -ss(0.03, 0.41, behind) * 1.08;
      if (cr > 0.5 && !f.swing) want -= 0.25 * ss(0.02, 0.12, behind) * cr;
      spring(f.tip, want * (1 - air) + air * -0.5, 42, dt); f.pitch = f.tip.x;
      const pt = f.pitch, piv = pt < 0 ? TOE : -HEEL, sp1 = Math.sin(pt), cp = Math.cos(pt);
      // gira o pé em torno da ponta (ou do calcanhar) e acha o tornozelo; o avanço do pé é -Z
      const fz = -piv + piv * cp + ANKLE * sp1, ay = -piv * sp1 + ANKLE * cp;
      const nx = cy * f.nx - sy * f.nz, nz = sy * f.nx + cy * f.nz, nl = Math.hypot(nx, nz); // normal do chão no espaço do boneco
      if (nl > 1e-4) f.tilt.setFromAxisAngle(tmp.set(nz / nl, 0, -nx / nl), Math.asin(Math.min(1, nl)) * (1 - air)); else f.tilt.identity();
      f.ground.set(Math.sin(fy) * fz, ay, Math.cos(fy) * fz).applyQuaternion(f.tilt); f.ground.x += lx; f.ground.y += ly; f.ground.z += lz;
      const lead = f.side < 0 ? 1 : 0, rise = clamp(this.vy / 6, -1, 1);
      T.set(f.side * 0.1, hipY - lerp(0.63, lead ? 0.43 : 0.54, ss(-0.9, 0.6, rise)), lead ? -0.2 : 0.13 + 0.05 * rise);
      f.ankle.copy(f.ground).lerp(T, air);
      const hx = P.x + f.side * HIP_X, dxz = Math.hypot(f.ankle.x - hx, f.ankle.z - P.z), hip = f.ankle.y + Math.sqrt(Math.max(0.05, LEG * LEG - dxz * dxz)) - (P.y - 0.02);
      if (!f.swing) need = Math.min(need, hip);
    }
    this.drop += (need - this.drop) * k(22);
    P.y += Math.max(this.drop, -0.24);

    // ----- queda -----
    let w = 0, tilt = 0, limp = 0, back = 0;
    if (this.dead) {
      this.deadT += dt;
      const u = clamp(this.deadT / 0.72, 0, 1), after = Math.max(0, this.deadT - 0.72);
      w = Math.pow(u, 1.9) * (1 + 0.0 * u); limp = ss(0, 0.55, this.deadT);
      const bounce = after > 0 ? Math.exp(-after * 7) * Math.abs(Math.sin(after * 11)) : 0;
      tilt = (Math.PI / 2) * w - bounce * 0.11;
      back = Math.max(0, this.fallDir.z); // caindo de costas (+Z): a mochila levanta o tronco
      const front = Math.max(0, -this.fallDir.z), lateral = Math.abs(this.fallDir.x);
      const lie = 0.15 + 0.115 * back + 0.055 * front + 0.09 * lateral * lateral;
      const buckle = Math.sin(Math.PI * clamp(this.deadT / 0.62, 0, 1)) * 0.13;
      P.x = lerp(P.x, this.fallDir.x * 0.46, w); P.z = lerp(P.z, this.fallDir.z * 0.46, w); P.y = lerp(P.y, lie, w) - buckle * (1 - w) + bounce * 0.05;
      tmp.set(this.fallDir.z, 0, -this.fallDir.x); // eixo = cima x direção da queda
      Qt.setFromAxisAngle(tmp, tilt);
      Qp.slerp(IDQ, limp); Qp.premultiply(Qt);
    } else Qt.identity();
    this.pelvis.copy(P);

    // ----- tronco e cabeça -----
    C.set(0, WAIST, 0).applyQuaternion(Qp).add(P); C.y += br * 0.003 * (1 - w);
    const alive = 1 - limp;
    qe(q1, (-(0.02 + 0.07 * run + 0.4 * cr) + br * 0.014 + air * -0.12 + gait * c2 * 0.012) * alive + this.fx.x * 0.8,
      (-0.2 * aim - twist * 1.75) * alive + this.fy.x * 0.6 + limp * 0.12 * (this.fallSide || 1), (this.lean.x * 0.35 - side * 0.045 * gait) * alive + this.fz.x * 0.8);
    Qc.copy(Qp).multiply(q1);
    H.set(0, NECK, 0).applyQuaternion(Qc).add(C);
    qe(q1, -0.03 * run - 0.05 * cr - br * 0.008 + this.hx.x * 0.9 + this.fx.x * 0.4, clamp(this.turn.x * 0.05, -0.28, 0.28) - c1 * 0.015 * gait, this.lean.x * 0.35 + this.hz.x * 0.9 + this.fz.x * 0.4);
    Qh.copy(q1);
    if (limp > 0) { // cabeça mole acompanha o tronco
      const f = this.fallDir;
      qe(q2, 0.12 * f.z + 0.2 * Math.max(0, -f.z), 0.45 * (this.fallSide || 1) * Math.abs(f.z), -0.12 * f.x);
      q2.premultiply(Qc); Qh.slerp(q2, limp);
    }

    // ----- rifle nas duas mãos, preso ao tronco -----
    const swing = c1 * gait;
    rp.set(lerp(0.115, 0.1, run) + swing * lerp(0.008, 0.035, run), lerp(lerp(0.17, 0.12, run), 0.24, cr * aim) + gait * Math.cos(2 * TAU * (ph - duty / 2) - 0.7) * lerp(0.008, -0.018, run) + br * 0.004 + this.air * 0.05, lerp(-0.235, -0.225, run) + this.acc.x * 0.002);
    qe(q1, lerp(lerp(-0.3, 0.26, run), 0.1, cr * aim) + br * 0.012 + air * 0.15 - this.fx.x * 0.4, lerp(lerp(0.52, 0.95, run), 0.3, cr * aim) + swing * lerp(0.03, 0.14, run), lerp(-0.12, -0.3, run) + swing * 0.05);
    rp.applyQuaternion(Qc).add(C);
    Qr.copy(Qc).multiply(q1);
    if (this.dead) { // o rifle escapa e cai ao lado
      const u = clamp((this.deadT - 0.04) / 0.6, 0, 1), g = u * u, f = this.fallDir, sd = this.fallSide || 1;
      tmp.set(f.x * 0.75 + -f.z * 0.42 * sd, 0.034, f.z * 0.75 + f.x * 0.42 * sd);
      if (Math.abs(f.x) > 0.6) tmp.z -= 0.3;
      rp.lerp(tmp, g); rp.y += Math.sin(Math.PI * u) * 0.08;
      qe(q2, 0, 0.6 + sd * 0.8, Math.PI / 2 * sd); Qr.slerp(q2, ss(0, 1, u));
    }

    // ----- matrizes -----
    const M = this.bones;
    M[0].matrix.compose(P, Qp, ONE); M[1].matrix.compose(C, Qc, ONE); M[2].matrix.compose(H, Qh, ONE); M[13].matrix.compose(rp, Qr, ONE);
    for (let i = 0; i < 2; i++) { // braços
      const sd = i ? 1 : -1;
      A.set(sd * (SHOULDER_X - (sd === this.fallSide ? 0.09 * limp * Math.abs(this.fallDir.x) : 0)), SHOULDER_Y, i ? 0.005 : -0.01).applyQuaternion(Qc).add(C);
      if (i) T.set(0, -0.025, 0.02); else T.set(0, 0.022, -0.265);
      if (!this.dead) T.applyQuaternion(Qr).add(rp);
      else {
        // ponto que a mão segurava, no tronco -> braço solto
        qe(q1, -0.3, 0.52, -0.12); T.applyQuaternion(q1); T.x += 0.115; T.y += 0.17; T.z -= 0.235;
        const f = this.fallDir, fl = Math.sin(Math.PI * clamp(this.deadT / 0.75, 0, 1));
        gripL.set(sd * (0.5 - 0.1 * Math.abs(f.x)), lerp(0.2, i ? 0.52 : 0.1, Math.abs(f.z)) + fl * 0.18, -f.z * -0.1 - 0.05 - 0.12 * Math.abs(f.x) - fl * 0.12);
        const lat = f.x * f.x, upper = sd !== (this.fallSide || 1); // de lado: o braço de cima tomba para a frente, o de baixo fica esticado
        if (upper) tmp.set(-sd * 0.12, 0.2, -0.4); else tmp.set(sd * 0.25, 0.72, -0.24);
        gripL.lerp(tmp, lat * ss(0.1, 0.65, this.deadT));
        T.lerp(gripL, ss(0, 0.5, this.deadT)).applyQuaternion(Qc).add(C);
        T.y = Math.max(T.y, 0.06); // mão nunca entra no chão
      }
      pole.set(sd * lerp(0.75, 0.95, run), -0.9, 0.55).applyQuaternion(Qc);
      pole.y += 1.6 * w; // caído: cotovelo para cima do chão
      solveArm(M[3 + i * 2].matrix, M[4 + i * 2].matrix, A, T, pole);
    }
    for (let i = 0; i < 2; i++) { // pernas
      const f = this.feet[i], sd = f.side;
      hipP.set(sd * HIP_X, -0.015, 0).applyQuaternion(Qp).add(P);
      T.copy(f.ankle);
      const fy = wrap(f.yaw - yaw), kneeOut = lerp(0, 0.38, cr * (1 - mv)) * -sd;
      right.set(1, 0, 0);
      // pé: normal do chão + direção + inclinação
      Qf.copy(f.tilt).multiply(qe(q1, f.pitch, fy, 0));
      right.applyQuaternion(qe(q2, 0, fy * 0.6 + kneeOut, 0));
      if (this.dead) {
        const lz = this.fallDir;
        const lat = lz.x * lz.x, bk = Math.max(0, lz.z);
        gripL.set(sd * 0.13, lerp(-0.7, -0.62, lat) + (i ? 0.12 * bk : 0), -lat * (i ? 0.2 : 0.04)).applyQuaternion(Qt).add(P);
        gripL.y = lerp(0.1 + 0.05 * Math.max(0, -lz.z), Math.max(gripL.y, 0.1), lat);
        T.lerp(gripL, ss(0.05, 1, w)); T.y = Math.max(T.y, ANKLE + 0.13 * Math.max(0, -lz.z) * Math.sin(Math.PI * w));
        tmp.set(1, 0, 0).applyQuaternion(Qt); right.lerp(tmp, w);
        q1.copy(Qt).multiply(qe(q2, -0.35 - 0.95 * Math.max(0, -lz.z), -sd * 0.3 * Math.abs(lz.z), 0)); Qf.slerp(q1, w);
      }
      solveLeg(M[7 + i * 3].matrix, M[8 + i * 3].matrix, hipP, T, right);
      M[9 + i * 3].matrix.compose(T, Qf, ONE);
    }

    // raiz: posição, giro e escala (o corpo encolhe em volta do quadril ao sumir)
    const s = this.scale, e = this.root.matrix.elements, off = this.dead ? 1 - s : 0;
    const px = off * (cy * P.x + sy * P.z), pz = off * (-sy * P.x + cy * P.z);
    e[0] = cy * s; e[1] = 0; e[2] = -sy * s; e[4] = 0; e[5] = s; e[6] = 0; e[8] = sy * s; e[9] = 0; e[10] = cy * s;
    e[12] = pos.x + px; e[13] = this.visY; e[14] = pos.z + pz;
    this.root.matrixWorldNeedsUpdate = true;
    this.root.updateMatrixWorld(true); // tiro no mesmo quadro usa a pose nova
  }

  /** Primeiro triângulo visível atingido (sem contorno e sem rifle). out = {distance, bone, normal}. */
  raycast(ox, oy, oz, dx, dy, dz, maxDist, out) {
    const hit = shared.hit;
    let best = maxDist, bone = -1, bn = 0;
    for (let b = 0; b < BONE_COUNT; b++) {
      const h = hit[b], t = h.tris, n = t.length;
      if (!n) continue;
      const e = this.bones[b].matrixWorld.elements;
      // rotação + escala uniforme: inversa = transposta / s²
      const i2 = 1 / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]), x = ox - e[12], y = oy - e[13], z = oz - e[14];
      const lx = (e[0] * x + e[1] * y + e[2] * z) * i2, ly = (e[4] * x + e[5] * y + e[6] * z) * i2, lz = (e[8] * x + e[9] * y + e[10] * z) * i2;
      const rx = (e[0] * dx + e[1] * dy + e[2] * dz) * i2, ry = (e[4] * dx + e[5] * dy + e[6] * dz) * i2, rz = (e[8] * dx + e[9] * dy + e[10] * dz) * i2;
      const mx = h.x - lx, my = h.y - ly, mz = h.z - lz, rr = rx * rx + ry * ry + rz * rz, tc = (mx * rx + my * ry + mz * rz) / rr;
      if (mx * mx + my * my + mz * mz - tc * tc * rr > h.r * h.r * 1.0001) continue;
      for (let i = 0; i < n; i += 9) { // Möller–Trumbore, dois lados
        const e1x = t[i + 3], e1y = t[i + 4], e1z = t[i + 5], e2x = t[i + 6], e2y = t[i + 7], e2z = t[i + 8];
        const px = ry * e2z - rz * e2y, py = rz * e2x - rx * e2z, pz = rx * e2y - ry * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-14 && det < 1e-14) continue;
        const id = 1 / det, sx = lx - t[i], sy = ly - t[i + 1], sz = lz - t[i + 2], u = (sx * px + sy * py + sz * pz) * id;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (rx * qx + ry * qy + rz * qz) * id;
        if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * id;
        if (d >= 0 && d < best) { best = d; bone = b; bn = i; }
      }
    }
    if (bone < 0) return false;
    const t = hit[bone].tris, e = this.bones[bone].matrixWorld.elements;
    const nx = t[bn + 4] * t[bn + 8] - t[bn + 5] * t[bn + 7], ny = t[bn + 5] * t[bn + 6] - t[bn + 3] * t[bn + 8], nz = t[bn + 3] * t[bn + 7] - t[bn + 4] * t[bn + 6];
    out.normal.set(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz).normalize();
    if (out.normal.x * dx + out.normal.y * dy + out.normal.z * dz > 0) out.normal.negate();
    out.distance = best; out.bone = bone;
    return true;
  }
}
