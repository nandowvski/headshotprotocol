// Soldado semirrealista: geometria, esqueleto rígido e animação procedural.
// Cada triângulo pertence a UM osso só. Os mesmos triângulos são desenhados e testados pelo tiro, então a hitbox é o próprio modelo.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { TEAM, matte } from './look.js';
import { createEye } from './olho.js';

export const BONES = { pelvis: 0, chest: 1, head: 2, upArmL: 3, foreArmL: 4, upArmR: 5, foreArmR: 6, thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, rifle: 13 };
const BONE_COUNT = 14;
// Dano por osso: do ombro ao cotovelo vale como tronco; braço é só do cotovelo à mão. Coxa (thigh) também leva dano de tronco; perna é canela e pé.
export const BONE_PART = ['torso', 'torso', 'head', 'torso', 'arm', 'torso', 'arm', 'thigh', 'leg', 'leg', 'thigh', 'leg', 'leg', null];

// Medidas do esqueleto (metros), para 1,8 m com capacete
const THIGH = 0.43, SHIN = 0.42, ANKLE = 0.085, TOE = 0.13, HEEL = 0.055, HIP_X = 0.095, HIP_Y = 0.93;
const UPARM = 0.29, FOREARM = 0.315, SHOULDER_X = 0.19, SHOULDER_Y = 0.415, WAIST = 0.1, NECK = 0.46;
const LEG = THIGH + SHIN - 0.002;
const SUPPORT_HAND = [0, 0.018, -0.29], TRIGGER_HAND = [0, -0.035, 0.018]; // mãos no rifle; a do gatilho vale para todas as armas
export const MUZZLE = [0, 0.06, -0.55]; // boca do cano do rifle, no espaço do osso da arma (o de cada tipo está em rig.muzzle)
/**
 * Jeito de segurar cada tipo de arma. muzzle e support no espaço da arma (origem no punho, cano para -Z).
 * aim = punho em relação à cabeça ao mirar; carry = desvio da posição de descanso; turn = quanto a arma cruza o corpo no descanso;
 * free = mão esquerda solta, nesse ponto do tronco (faca, granada e C4).
 */
const HOLD = {
  rifle: { muzzle: MUZZLE, support: SUPPORT_HAND, aim: [0.07, 0.02, -0.3], carry: [0, 0, 0], turn: 1 },
  smg: { muzzle: [0, 0.058, -0.31], support: [0, -0.02, -0.135], aim: [0.07, 0.015, -0.34], carry: [-0.01, 0.015, -0.03], turn: 0.85 },
  sniper: { muzzle: [0, 0.064, -0.86], support: [0, 0.01, -0.27], aim: [0.07, 0, -0.29], carry: [0, 0, 0], turn: 1 },
  pistol: { muzzle: [0, 0.056, -0.17], support: [-0.03, -0.045, 0.004], aim: [0.035, 0, -0.49], carry: [-0.04, 0.02, -0.09], turn: 0.5 },
  knife: { muzzle: [0, 0.03, -0.24], support: SUPPORT_HAND, aim: [0.17, -0.2, -0.36], carry: [0.07, 0.03, -0.07], turn: 0.55, free: [-0.17, 0.22, -0.3] },
  item: { muzzle: [0, 0.05, -0.08], support: SUPPORT_HAND, aim: [0.16, -0.14, -0.33], carry: [0.05, 0.05, -0.06], turn: 0.4, free: [-0.18, 0.18, -0.27] },
  none: { muzzle: [0, 0, -0.05], support: SUPPORT_HAND, aim: [0.17, -0.3, -0.24], carry: [0.08, -0.05, 0], turn: 0.4, free: [-0.2, 0.1, -0.24] },
};
HOLD.grenade = { ...HOLD.item }; HOLD.bomb = { ...HOLD.item, lie: 0.11 }; delete HOLD.item; // lie: altura em que a arma descansa no chão
for (const k in HOLD) { const h = HOLD[k]; h.blend = new Float64Array([...h.aim, ...h.carry, h.turn, ...h.support, h.free ? 1 : 0, ...(h.free ?? [-0.18, 0.2, -0.28])]); }
/** Tipos de arma que o boneco sabe segurar. */
export const GUN_KINDS = Object.keys(HOLD);
const kindOf = {}; // id -> tipo, resolvido uma vez
for (const id in CONFIG.weapons) { const w = CONFIG.weapons[id]; kindOf[id] = w.kind === 'gun' ? (HOLD[w.category] ? w.category : 'rifle') : HOLD[w.kind] ? w.kind : 'none'; }
/** Medidas usadas pelos testes. */
export const SIZE = { ANKLE, TOE, FOREARM, REACH: UPARM + FOREARM, SHOULDER_X, SHOULDER_Y, SUPPORT_HAND, HEAD_Y: 0.16, HEAD_TOP: 0.33 };

// Farda por time. camo = tons do tecido em relação à cor base (que é o tom mais claro).
const KITS = {
  enemy: {
    cloth: 0x8d8982, pants: 0x827e78, vest: 0x50555a, pouch: 0x7d674d, helmet: 0x8b8780, scarf: 0x5a5c62, mask: 0x46484c, glove: 0x45474a, boot: 0x4b4139, pad: 0x43474b, pack: 0x5d5a50, lens: 0xa8642c,
    camo: [[0.62, 0.61, 0.62], [0.72, 0.58, 0.44], [0.38, 0.38, 0.4]],
  },
  ally: {
    cloth: 0xbba781, pants: 0xb09c77, vest: 0x737a58, pouch: 0x8d8663, helmet: 0xb5a37d, scarf: 0x8f8f70, mask: 0xc08d6b, glove: 0x7d6a50, boot: 0x937757, pad: 0x666a50, pack: 0x7e7b5b, lens: 0x3a4c56,
    camo: [[0.68, 0.72, 0.58], [0.66, 0.55, 0.42], [0.46, 0.52, 0.4]],
  },
};
const COMMON = { strap: 0x36393d, metal: 0x7b8288, gun: 0x383c40, gun2: 0x474c51, glass: 0x4f7f8c };

// ---------- Geometria ----------
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/** Costura (só o nível Alto usa): menos de 0,5 = distância até a borda da peça; perto de 1 = 1 + distância até a emenda lateral; 2 = sem costura. */
const NO_SEAM = 2;
function geometry(pos, uv, idx, seam) {
  const g = new THREE.BufferGeometry();
  if (seam) g.setAttribute('seam', new THREE.Float32BufferAttribute(seam, 1));
  g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** Normais somadas por posição (peso = área), só entre faces com menos de `angle` entre si. Devolve geometria com faces viradas para fora. */
function smooth(g, angle = 1.2) {
  const p = g.attributes.position.array, u = g.attributes.uv.array, sm = g.attributes.seam?.array, ix = g.index.array, faces = [], at = new Map();
  let volume = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const v = [0, 1, 2].map((k) => V3(p[ix[i + k] * 3], p[ix[i + k] * 3 + 1], p[ix[i + k] * 3 + 2]));
    const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
    if (n.lengthSq() < 1e-13) continue; // degenerado nas pontas
    volume += n.dot(v[0]);
    faces.push({ v, n, i: [ix[i], ix[i + 1], ix[i + 2]] });
  }
  const s = volume < 0 ? -1 : 1, key = (v) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
  for (const f of faces) { f.n.multiplyScalar(s); f.d = f.n.clone().normalize(); for (const v of f.v) { const k = key(v); if (!at.has(k)) at.set(k, []); at.get(k).push(f); } }
  const pos = [], nor = [], uv = [], seam = [], idx = [], made = new Map(), limit = Math.cos(angle);
  for (const f of faces) {
    const t = f.v.map((v, k) => {
      const n = V3(0, 0, 0); for (const o of at.get(key(v))) if (o.d.dot(f.d) > limit) n.add(o.n);
      n.normalize();
      const id = f.i[k], name = `${id}|${n.toArray().map((q) => q.toFixed(3))}`;
      if (!made.has(name)) { made.set(name, pos.length / 3); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(u[id * 2], u[id * 2 + 1]); seam.push(sm ? sm[id] : NO_SEAM); }
      return made.get(name);
    });
    idx.push(t[0], ...(s > 0 ? [t[1], t[2]] : [t[2], t[1]]));
  }
  const o = geometry(pos, uv, idx, seam); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return o;
}
/** Peça de seções empilhadas em Y. Anel: [y, raioX, raioFrente, raioTrás, cx, cz, quadratura]; y pode ser função da seção (cos, sen). Frente = -Z.
 *  caps: 1 = tampa no começo, 2 = no fim, 3 = as duas; sem tampa quando a ponta fica escondida em outra peça. */
function loft(rings, seg = 8, caps = 0) {
  const pos = [], uv = [], seam = [], idx = [], around = Math.max(...rings.map((r) => r[1] + (r[2] + (r[3] ?? r[2])) / 2)) * Math.PI;
  const row = seg + 1;
  for (const [y, rx, rf, rb = rf, cx = 0, cz = 0, e = 2] of rings) for (let i = 0; i <= seg; i++) {
    const a = Math.PI / 2 + i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** e + Math.abs(s) ** e) ** (-1 / e), h = typeof y === 'function' ? y(c, s) : y;
    pos.push(cx + rx * c * k, h, cz + (s < 0 ? rf : rb) * s * k); uv.push(i / seg * around, h); seam.push(1 + (Math.abs(i / seg - 0.5) - 0.25) * around);
  }
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < seg; i++) { const a = j * row + i, b = a + 1; idx.push(a, a + row, b, b, a + row, b + row); }
  for (const j of [0, rings.length - 1]) { // tampas
    if (!(caps & (j ? 2 : 1))) continue;
    const [y, , , , cx = 0, cz = 0] = rings[j], m = pos.length / 3; let h = 0;
    for (let i = 0; i < seg; i++) h += pos[(j * row + i) * 3 + 1] / seg;
    pos.push(cx, typeof y === 'function' ? h : y, cz); uv.push(0, h); seam.push(NO_SEAM);
    for (let i = 0; i < seg; i++) { const a = j * row + i; idx.push(...(j ? [a, m, a + 1] : [a, a + 1, m])); }
  }
  return smooth(geometry(pos, uv, idx, seam));
}
/** Placa de contorno livre [[x,y],...] voltada para -Z, com chanfro e curvatura (z += bend·x²). Sem fundo: ele fica dentro do corpo. */
function plate(points, depth, bevel, bend = 0, angle = 0.6, sides = true) {
  const pos = [], uv = [], seam = [], idx = [], n = points.length, cx = points.reduce((s, p) => s + p[0], 0) / n, cy = points.reduce((s, p) => s + p[1], 0) / n;
  const put = (x, y, z) => { pos.push(x, y, z + bend * x * x); uv.push(x + z, y + z); }; // o z evita textura esticada nas laterais
  const rings = sides ? [[0, depth / 2], [0, -depth / 2 + bevel], [bevel, -depth / 2]] : [[0, depth / 2], [bevel, -depth / 2]], top = (rings.length - 1) * n;
  for (const [j, [inset, z]] of rings.entries()) for (const [x, y] of points) { const l = Math.hypot(x - cx, y - cy); put(x - (x - cx) / l * inset, y - (y - cy) / l * inset, z); seam.push(j ? inset * 0.7 : -depth); }
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
  put(cx, cy, -depth / 2);
  seam.push(Math.min(0.45, ...points.map((a, i) => { const b = points[(i + 1) % n]; return Math.abs((b[0] - a[0]) * (cy - a[1]) - (b[1] - a[1]) * (cx - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]); })));
  for (let i = 0; i < n; i++) idx.push(top + i, top + (i + 1) % n, top + n);
  return smooth(geometry(pos, uv, idx, seam), angle);
}
/** Bolso ou peça retangular presa ao corpo, virada para -Z: chanfro na frente, sem fundo. */
const pocket = (w, h, d, r, sides) => plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, r, 0, 0.6, sides);
/** Detalhe chapado (velcro, tira, fivela): um retângulo virado para -Z, logo acima da superfície. */
const patch = (w, h) => new THREE.PlaneGeometry(w, h).rotateY(Math.PI);
/** Fita grossa que segue um caminho [[x,y,z],...]; `out` = lado de fora em cada ponto. */
function strap(path, width, thick, out) {
  const pos = [], uv = [], idx = [], P3 = path.map((p) => V3(...p));
  P3.forEach((p, i) => {
    const t = P3[Math.min(i + 1, P3.length - 1)].clone().sub(P3[Math.max(i - 1, 0)]).normalize(), o = V3(...out(p)), w = t.clone().cross(o).normalize(), n = w.clone().cross(t).normalize();
    for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const q = p.clone().addScaledVector(w, a * width / 2).addScaledVector(n, b * thick); pos.push(q.x, q.y, q.z); uv.push(q.x, q.y); }
  });
  for (let i = 0; i + 1 < P3.length; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); }
  const e = (P3.length - 1) * 4; idx.push(0, 2, 1, 0, 3, 2, e, e + 1, e + 2, e, e + 2, e + 3);
  return smooth(geometry(pos, uv, idx), 0.6);
}
/** Caixa chanfrada de 44 triângulos: cada face plana, quina com brilho suave. */
function chamfer(w, h, d, r) {
  const pos = [], uv = [], nor = [], idx = [], half = [w / 2, h / 2, d / 2], at = (c, a) => c * 3 + a; // canto c, face do eixo a
  const sg = (c, a) => (c >> a & 1 ? 1 : -1);
  for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) {
    const v = [0, 1, 2].map((k) => sg(c, k) * (half[k] - (k === a ? 0 : r)));
    pos.push(...v); nor.push(...[0, 1, 2].map((k) => (k === a ? sg(c, k) : 0))); uv.push(a === 0 ? v[2] : v[0], a === 1 ? v[2] : v[1]);
  }
  const get = (i) => V3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const tri = (a, b, c) => { const A0 = get(a), n = get(b).sub(A0).cross(get(c).sub(A0)); idx.push(a, ...(n.dot(A0.add(get(b)).add(get(c))) > 0 ? [b, c] : [c, b])); };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  for (let a = 0; a < 3; a++) {
    const u = 1 << (a + 1) % 3, v = 1 << (a + 2) % 3, bit = 1 << a, b = (a + 1) % 3;
    for (const f of [0, bit]) quad(at(f, a), at(f | u, a), at(f | u | v, a), at(f | v, a));
    for (const e of [0, bit, u, bit | u]) quad(at(e, a), at(e | v, a), at(e | v, b), at(e, b)); // aresta entre as faces a e b
  }
  for (let c = 0; c < 8; c++) tri(at(c, 0), at(c, 1), at(c, 2));
  const g = geometry(pos, uv, idx); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const tube = (r, len, seg = 6) => loft([[0, r, r], [len, r, r]], seg, 2).rotateX(-Math.PI / 2); // de z=0 até -len
/** Mexe nos vértices: fn(v) altera o ponto. */
function warp(g, fn) {
  const p = g.attributes.position, v = V3(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

function parts() {
  const list = [], B = BONES; let kind = null; // tipo de arma a que a peça pertence (null = corpo)
  /** opções: rot; ink=false tira do contorno; camo=true usa a estampa; ao=(x,y,z) -> sombra pintada 0..1 */
  const add = (bone, color, geo, pos = [0, 0, 0], { rot, ink = true, camo = false, ao, deco = false } = {}) => {
    if (rot) { geo.rotateX(rot[0]); geo.rotateY(rot[1]); geo.rotateZ(rot[2]); }
    geo.translate(...pos);
    list.push({ bone, color, geo, ink: ink && !deco, camo, ao, kind, deco });
  };
  /** Enfeite: só aparece (Médio e Alto), a poucos milímetros da peça. O tiro não o vê e a silhueta não muda. */
  const deco = (bone, color, geo, pos, rot, ao) => add(bone, color, geo, pos, { rot, deco: true, ao });
  const flat = { ink: false };
  // ----- Quadril -----
  add(B.pelvis, 'pants', loft([[-0.115, 0.09, 0.075, 0.085], [-0.08, 0.16, 0.105, 0.126], [0.0, 0.172, 0.112, 0.132], [0.12, 0.15, 0.104, 0.106]], 10, 1), undefined, { camo: true, ao: (x, y) => 1 - 0.35 * ss(-0.03, -0.11, y) });
  add(B.pelvis, 'strap', loft([[0.05, 0.16, 0.112, 0.118], [0.058, 0.17, 0.122, 0.128], [0.098, 0.166, 0.119, 0.122]], 10));
  add(B.pelvis, 'metal', patch(0.045, 0.034), [0, 0.075, -0.1245], flat);
  add(B.pelvis, 'pouch', pocket(0.11, 0.115, 0.1, 0.013), [-0.158, 0.02, 0.03], { rot: [0, Math.PI / 2, -0.06] });
  add(B.pelvis, 'pouch', pocket(0.13, 0.09, 0.09, 0.013), [0.04, 0.04, 0.128], { rot: [0, Math.PI, 0] });
  // ----- Tronco -----
  const chestAo = (x, y, z) => 1 - 0.3 * ss(0.1, 0.0, y);
  add(B.chest, 'cloth', loft([[-0.03, 0.146, 0.1, 0.1], [0.1, 0.156, 0.112, 0.108], [0.26, 0.182, 0.124, 0.122], [0.37, 0.19, 0.114, 0.12], [0.43, 0.155, 0.092, 0.105, 0, 0.008], [0.485, 0.085, 0.07, 0.08, 0, 0.008]], 10), undefined, { camo: true, ao: chestAo });
  add(B.chest, 'vest', loft([[0.016, 0.148, 0.112, 0.112, 0, 0, 2.6], [0.03, 0.166, 0.128, 0.128, 0, 0, 2.6], [0.2, 0.178, 0.132, 0.134, 0, 0, 2.6], [0.212, 0.166, 0.122, 0.124, 0, 0, 2.6]], 10), undefined, { ao: chestAo });
  const front = [[-0.132, 0.0], [0.132, 0.0], [0.14, 0.03], [0.14, 0.2], [0.092, 0.325], [-0.092, 0.325], [-0.14, 0.2], [-0.14, 0.03]];
  add(B.chest, 'vest', plate(front, 0.062, 0.014, 1.6), [0, 0.055, -0.128]);
  for (const s of [-1, 1]) {
    add(B.chest, 'vest', strap([[0.082, 0.345, -0.15], [0.09, 0.42, -0.108], [0.096, 0.456, -0.01], [0.09, 0.42, 0.105], [0.082, 0.34, 0.145]].map(([x, y, z]) => [x * s, y, z]), 0.058, 0.02, (p) => [0, 0.55 + Math.max(0, p.y - 0.36) * 8, p.z * 5]));
  }
  for (const [x, a] of [[-0.09, 0.22], [0, 0], [0.09, -0.22]]) { // carregadores nos bolsos
    const z = -0.176 + 1.7 * x * x;
    add(B.chest, 'gun2', box(0.056, 0.05, 0.024), [x, 0.186, z + 0.002], { rot: [0, a, 0] });
    add(B.chest, 'pouch', pocket(0.077, 0.13, 0.046, 0.009), [x, 0.11, z], { rot: [0, a, 0], ao: (px, y) => 1 - 0.25 * ss(0.11, 0.05, y) });
    add(B.chest, 'strap', patch(0.018, 0.075), [x * 1.05, 0.135, z - 0.0245], { rot: [0, a, 0], ink: false });
  }
  add(B.chest, 'pouch', pocket(0.128, 0.068, 0.03, 0.009), [0.028, 0.285, -0.166], { rot: [0.08, 0, 0] });
  add(B.chest, 'strap', patch(0.108, 0.008), [0.028, 0.302, -0.1835], { rot: [0.08, 0, 0], ink: false });
  add(B.chest, 'strap', patch(0.2, 0.012), [0, 0.225, -0.1605], flat);
  add(B.chest, 'gun2', pocket(0.05, 0.115, 0.036, 0.008), [-0.098, 0.305, -0.153], { rot: [0.1, 0.25, 0] }); // rádio
  add(B.chest, 'strap', box(0.008, 0.15, 0.008).translate(0, 0.075, 0), [-0.112, 0.355, -0.146], { rot: [0.12, 0, 0.1] });
  add(B.chest, 'pack', chamfer(0.25, 0.3, 0.11, 0.026), [0, 0.225, 0.19], { ao: (x, y) => 1 - 0.25 * ss(0.2, 0.08, y) });
  add(B.chest, 'pack', pocket(0.2, 0.135, 0.05, 0.016), [0, 0.155, 0.258], { rot: [0, Math.PI, 0] });
  add(B.chest, 'strap', patch(0.196, 0.012), [0, 0.31, 0.2465], { rot: [0, Math.PI, 0], ink: false });
  for (const x of [-0.072, 0.072]) add(B.chest, 'strap', patch(0.018, 0.13), [x, 0.284, 0.2468], { rot: [0, Math.PI, 0], ink: false });
  // ----- Cabeça: rosto coberto, óculos balísticos, lenço e capacete com capa -----
  add(B.head, 'mask', loft([[0.085, 0.074, 0.097, 0.086, 0, -0.003], [0.215, 0.078, 0.092, 0.098]], 10));
  add(B.head, 'mask', warp(pocket(0.032, 0.05, 0.036, 0.009), (v) => { if (v.y > 0) v.x *= 0.6; }), [0, 0.118, -0.096], { rot: [0.3, 0, 0] });
  add(B.head, 'scarf', loft([[0.02, 0.055, 0.058, 0.066, 0, -0.002], [0.048, 0.066, 0.1, 0.078, 0, -0.004], [0.078, 0.076, 0.111, 0.085, 0, -0.004], [0.108, 0.077, 0.106, 0.09, 0, -0.004]], 10), undefined, { ao: (x, y) => 0.7 + 0.3 * ss(0.03, 0.075, y) });
  add(B.head, 'scarf', loft([[-0.045, 0.085, 0.085, 0.085, 0, 0.004], [-0.022, 0.112, 0.114, 0.102, 0, 0], [0.008, 0.1, 0.108, 0.094, 0, 0], [0.026, 0.058, 0.058, 0.066, 0, 0]], 10), undefined, { ao: (x, y) => 0.76 + 0.24 * Math.abs(Math.cos(y * 70 + x * 14)) });
  add(B.head, 'strap', loft([[0.108, 0.079, 0.102, 0.096], [0.160, 0.084, 0.102, 0.103], [0.198, 0.107, 0.112, 0.121]], 10)); // sobe até dentro do capacete: sem isso a bala passava na fresta acima dos fones
  add(B.head, 'gun', plate([[-0.074, 0.026], [-0.078, -0.006], [-0.05, -0.028], [-0.018, -0.02], [0.018, -0.02], [0.05, -0.028], [0.078, -0.006], [0.074, 0.026]], 0.034, 0.008, 7.5, 0.6, false), [0, 0.148, -0.112]);
  add(B.head, 'lens', plate([[-0.066, 0.019], [-0.069, -0.004], [-0.047, -0.021], [-0.016, -0.013], [0.016, -0.013], [0.047, -0.021], [0.069, -0.004], [0.066, 0.019]], 0.012, 0.004, 7.5, 1.4, false), [0, 0.148, -0.125], { ink: false, ao: (x, y, z) => 0.7 + 0.5 * ss(-0.03, 0.05, (y - 0.148) + x * 0.35) });
  const rim = (d) => (c, s) => d + (s < 0 ? 0.188 : 0.188 - 0.075 * s * s) - 0.012 * Math.max(0, 1 - Math.abs(Math.abs(c) - 0.75) * 4);
  add(B.head, 'helmet', loft([[rim(0.012), 0.098, 0.112, 0.114], [rim(0), 0.104, 0.12, 0.122], [rim(0.006), 0.112, 0.13, 0.13], [(c, s) => rim(0.04)(c, s) * 0.55 + 0.1, 0.111, 0.127, 0.13], [0.262, 0.1, 0.112, 0.118], [0.294, 0.072, 0.08, 0.086], [0.309, 0.034, 0.038, 0.04]], 12, 2), undefined, { camo: true, ao: (x, y) => 0.82 + 0.18 * ss(0.17, 0.25, y) });
  add(B.head, 'gun2', pocket(0.042, 0.046, 0.016, 0.006, false), [0, 0.232, -0.126], { rot: [0.22, 0, 0] }); // base do visor noturno
  add(B.head, 'strap', patch(0.024, 0.016), [0, 0.234, -0.1355], { rot: [0.22, 0, 0], ink: false });
  for (const s of [-1, 1]) {
    add(B.head, 'gun', box(0.014, 0.02, 0.13), [0.113 * s, 0.206, 0.006]); // trilho
    add(B.head, 'gun2', pocket(0.064, 0.08, 0.06, 0.013), [0.082 * s, 0.135, 0.012], { rot: [0, -s * Math.PI / 2, 0] }); // fone
  }
  add(B.head, 'pouch', pocket(0.075, 0.045, 0.05, 0.009), [0, 0.182, 0.119], { rot: [0, Math.PI, 0] });
  add(B.head, 'strap', loft([[0.248, 0.1085, 0.12, 0.125], [0.258, 0.104, 0.116, 0.121]], 12), undefined, flat); // elástico da capa
  for (const p of list) if (p.bone === B.head) { p.geo.scale(1.06, 1.06, 1.06); const f = p.ao; if (f) p.ao = (x, y, z) => f(x / 1.06, y / 1.06, z / 1.06); }
  // ----- Braços (a luva faz parte do antebraço: mão = braço) -----
  for (const [up, fore, s] of [[B.upArmL, B.foreArmL, -1], [B.upArmR, B.foreArmR, 1]]) {
    add(up, 'cloth', loft([[-0.305, 0.044, 0.048], [-0.18, 0.052, 0.057], [0.0, 0.061, 0.067], [0.045, 0.045, 0.05], [0.062, 0.018, 0.02]], 8, 2), undefined, { camo: true, ao: (x, y) => 0.86 + 0.14 * Math.abs(Math.cos(y * 26)) });
    add(up, 'pouch', patch(0.056, 0.064), [0.0615 * s, -0.09, 0], { rot: [0, -s * Math.PI / 2, 0], ink: false }); // velcro da manga
    add(fore, 'cloth', loft([[-0.222, 0.039, 0.041], [-0.1, 0.049, 0.052], [0.012, 0.047, 0.051], [0.046, 0.024, 0.026]], 8, 2), undefined, { camo: true, ao: (x, y) => 0.86 + 0.14 * Math.abs(Math.cos(y * 30 + 1)) });
    add(fore, 'glove', loft([[-0.262, 0.029, 0.036], [-0.216, 0.043, 0.045], [-0.206, 0.034, 0.036]], 8));
    add(fore, 'glove', loft([[-0.372, 0.018, 0.03, 0.022, 0.006 * -s, -0.008, 3], [-0.352, 0.03, 0.046, 0.035, 0, -0.003, 3], [-0.258, 0.029, 0.037, 0.033, 0, 0, 2.6]], 8, 1), undefined, { ao: (x, y) => 0.8 + 0.2 * ss(-0.375, -0.33, y) });
    add(fore, 'pad', pocket(0.066, 0.04, 0.014, 0.005, false), [0.031 * s, -0.328, -0.004], { rot: [0, -s * Math.PI / 2, 0], ink: false });
    add(fore, 'glove', box(0.026, 0.066, 0.028), [-0.034 * s, -0.306, 0.02], { rot: [0.2, 0, 0.3 * s] });
  }
  // ----- Pernas -----
  const wrinkle = (x, y) => 0.85 + 0.15 * Math.abs(Math.cos(y * 22 + x * 8));
  for (const [th, sh, ft, s] of [[B.thighL, B.shinL, B.footL, -1], [B.thighR, B.shinR, B.footR, 1]]) {
    add(th, 'pants', loft([[-0.465, 0.05, 0.05], [-0.42, 0.061, 0.064], [-0.2, 0.08, 0.085], [-0.04, 0.086, 0.094, 0.1], [0.05, 0.06, 0.066, 0.076]], 8), undefined, { camo: true, ao: wrinkle });
    add(sh, 'pants', loft([[-0.282, 0.048, 0.05], [-0.258, 0.064, 0.066, 0.069], [-0.13, 0.062, 0.062, 0.076], [0.01, 0.057, 0.061, 0.062], [0.048, 0.032, 0.034]], 8), undefined, { camo: true, ao: wrinkle });
    add(sh, 'pad', plate([[-0.036, -0.085], [0.036, -0.085], [0.052, -0.04], [0.052, 0.045], [0.034, 0.075], [-0.034, 0.075], [-0.052, 0.045], [-0.052, -0.04]], 0.042, 0.02, 7, 0.9, false), [0, -0.005, -0.064]);
    add(sh, 'strap', loft([[-0.062, 0.0635, 0.066, 0.071], [-0.042, 0.063, 0.066, 0.07]], 8), undefined, flat);
    add(sh, 'boot', loft([[-0.425, 0.043, 0.05, 0.05], [-0.36, 0.046, 0.05, 0.053], [-0.255, 0.055, 0.057, 0.063]], 8));
    // bota: seções de trás para a frente, deitadas em Z
    add(ft, 'boot', loft([[-0.078, 0.034, 0.05, 0.06, 0, -0.012, 2.6], [-0.02, 0.046, 0.056, 0.078, 0, -0.012, 2.8], [0.06, 0.048, 0.05, 0.048, 0, -0.018, 2.8], [0.145, 0.05, 0.044, 0.02, 0, -0.024, 2.8], [0.188, 0.026, 0.028, 0.002, 0, -0.036, 2.2]], 8, 3).rotateX(-Math.PI / 2));
    add(ft, 'strap', plate([[-0.044, -0.085], [0.044, -0.085], [0.053, 0.1], [0.036, 0.178], [0, 0.195], [-0.036, 0.178], [-0.053, 0.1]], 0.045, 0.004), [0, -0.0625, 0], { rot: [-Math.PI / 2, 0, 0] }); // sola
    add(ft, 'strap', patch(0.045, 0.034), [0, 0.0275, -0.078], { rot: [1.1, 0, 0], ink: false });
  }
  add(B.thighR, 'strap', pocket(0.07, 0.15, 0.07, 0.01), [0.073, -0.14, 0.005], { rot: [0, -Math.PI / 2, 0.05] }); // coldre
  add(B.thighR, 'gun', box(0.026, 0.075, 0.042), [0.096, -0.05, 0.022], { rot: [0.3, 0, 0.05] });
  add(B.thighR, 'strap', loft([[-0.185, 0.084, 0.089], [-0.16, 0.086, 0.091]], 8), undefined, flat);
  add(B.thighL, 'pouch', pocket(0.11, 0.13, 0.07, 0.01), [-0.064, -0.2, 0.0], { rot: [0, Math.PI / 2, -0.05] });
  // ----- Acabamento (enfeites) -----
  for (const s of [-1, 1]) {
    deco(B.chest, 'gun2', box(0.05, 0.026, 0.01), [0.0875 * s, 0.392, -0.146], [0.62, 0, 0]); // fivela da alça
    deco(B.chest, 'metal', box(0.03, 0.006, 0.004), [0.0875 * s, 0.392, -0.1525], [0.62, 0, 0]);
    deco(B.chest, 'gun2', pocket(0.03, 0.05, 0.012, 0.004), [0.168 * s, 0.13, -0.052], [0, -s * 1.25, 0]); // engate da faixa lateral
    for (const y of [0.3, 0.2]) deco(B.chest, 'strap', box(0.03, 0.016, 0.006), [0.1 * s, y, 0.2475]); // fitas da mochila
    deco(B.chest, 'strap', box(0.004, 0.2, 0.014), [0.1265 * s, 0.225, 0.2]); deco(B.chest, 'metal', box(0.005, 0.014, 0.02), [0.1275 * s, 0.27, 0.2]);
    deco(B.head, 'strap', strap([[0.083 * s, 0.125, -0.028], [0.079 * s, 0.075, -0.052], [0.045 * s, 0.022, -0.092], [0, 0.012, -0.108]], 0.013, 0.003, (p) => [p.x * 1.2, -0.2, p.z])); // jugular
    deco(B.head, 'metal', box(0.004, 0.012, 0.012), [0.1275 * s, 0.219, 0.045]); deco(B.head, 'metal', box(0.004, 0.012, 0.012), [0.1275 * s, 0.219, -0.045]);
    deco(B.head, 'strap', pocket(0.04, 0.05, 0.006, 0.003), [0.1215 * s, 0.146, 0.0127], [0, -s * Math.PI / 2, 0]); // tampa do fone
  }
  deco(B.chest, 'mask', pocket(0.075, 0.034, 0.005, 0.002), [0.028, 0.284, -0.1835], [0.08, 0, 0]); // nome no peito
  for (const x of [-0.09, 0, 0.09]) deco(B.chest, 'metal', box(0.012, 0.01, 0.004), [x * 1.03, 0.108, -0.2005 + 1.7 * x * x], [0, -x * 2.4, 0]);
  deco(B.chest, 'gun', box(0.012, 0.02, 0.004), [-0.103, 0.325, -0.1735], [0.1, 0.25, 0]); deco(B.chest, 'glass', patch(0.026, 0.016), [-0.101, 0.297, -0.1735], [0.1, 0.25, 0]);
  deco(B.chest, 'strap', box(0.19, 0.005, 0.005), [0, 0.21, 0.2845]); deco(B.chest, 'metal', box(0.012, 0.022, 0.004), [0.082, 0.2, 0.286]); // zíper do bolso
  deco(B.chest, 'strap', box(0.215, 0.006, 0.005), [0, 0.338, 0.2465]); deco(B.chest, 'gun2', box(0.05, 0.02, 0.02), [0, 0.374, 0.2], [0.1, 0, 0]);
  deco(B.head, 'gun', box(0.012, 0.028, 0.006), [0, 0.232, -0.1365], [0.22, 0, 0]);
  for (const [fore, s] of [[B.foreArmL, -1], [B.foreArmR, 1]]) { // cotoveleira, punho e dedos da luva
    deco(fore, 'pad', plate([[-0.026, -0.045], [0.026, -0.045], [0.036, -0.005], [0.028, 0.034], [-0.028, 0.034], [-0.036, -0.005]], 0.02, 0.009, 7, 0.9, false), [0, -0.012, 0.0505], [0, Math.PI, 0]);
    deco(fore, 'strap', loft([[-0.0555, 0.0505, 0.0545], [-0.0385, 0.0505, 0.0545]], 8)); deco(fore, 'strap', loft([[-0.238, 0.0385, 0.0425], [-0.226, 0.0435, 0.0465]], 8));
    for (let i = 0; i < 4; i++) deco(fore, 'glove', chamfer(0.017, 0.042, 0.0165, 0.005), [0.0215 * s, -0.353 + Math.abs(i - 1.4) * 0.003, -0.034 + i * 0.0195], [0, 0, 0.42 * s]);
  }
  for (const [th, sh, ft, s] of [[B.thighL, B.shinL, B.footL, -1], [B.thighR, B.shinR, B.footR, 1]]) {
    deco(sh, 'gun2', plate([[-0.022, -0.05], [0.022, -0.05], [0.03, -0.01], [0.022, 0.036], [-0.022, 0.036], [-0.03, -0.01]], 0.012, 0.006, 7, 0.9, false), [0, -0.004, -0.087]); // calota da joelheira
    for (const x of [-0.037, 0.037]) deco(sh, 'metal', box(0.008, 0.008, 0.004), [x, 0.03, -0.0745]);
    for (let i = 0; i < 6; i++) { const y = -0.272 - i * 0.025, z = -0.0605 + i * 0.0013; deco(sh, 'strap', patch(0.05, 0.0055), [0, y, z - 0.002], [0, 0, i % 2 ? 0.2 : -0.2]); for (const x of [-0.024, 0.024]) deco(sh, 'metal', patch(0.005, 0.005), [x, y, z - 0.001]); } // cadarço
    deco(sh, 'boot', loft([[-0.27, 0.0565, 0.0585, 0.0645], [-0.25, 0.0575, 0.0595, 0.0655]], 8)); // cano acolchoado
    deco(ft, 'boot', loft([[0.118, 0.0515, 0.046, 0.026, 0, -0.0235, 2.8], [0.128, 0.0515, 0.046, 0.024, 0, -0.024, 2.8]], 8).rotateX(-Math.PI / 2)); // biqueira
    deco(ft, 'boot', loft([[-0.03, 0.0475, 0.05, 0.079, 0, -0.012, 2.8], [-0.016, 0.0485, 0.05, 0.079, 0, -0.012, 2.8]], 8).rotateX(-Math.PI / 2));
  }
  // ----- Armas: origem no punho, cano para -Z. Não registram nem bloqueiam tiro. Só o tipo em uso entra no índice desenhado. -----
  const R = B.rifle;
  kind = 'rifle';
  add(R, 'gun', box(0.036, 0.062, 0.2), [0, 0.052, -0.06]);
  add(R, 'gun', box(0.028, 0.105, 0.038), [0, -0.028, 0.022], { rot: [0.32, 0, 0] });
  add(R, 'gun', box(0.033, 0.05, 0.062), [0, 0.008, -0.098]);
  add(R, 'gun2', box(0.024, 0.1, 0.055), [0, -0.05, -0.106], { rot: [-0.1, 0, 0] });
  add(R, 'gun2', box(0.024, 0.075, 0.053), [0, -0.122, -0.125], { rot: [-0.32, 0, 0] });
  add(R, 'gun2', loft([[0, 0.024, 0.027, 0.027, 0, 0, 3], [0.23, 0.022, 0.025, 0.025, 0, 0, 3]], 8, 2).rotateX(-Math.PI / 2), [0, 0.058, -0.158]);
  add(R, 'gun', box(0.018, 0.012, 0.42), [0, 0.09, -0.175], flat);
  add(R, 'metal', tube(0.0105, 0.13, 5), [0, 0.06, -0.385]);
  add(R, 'gun', tube(0.0135, 0.05, 5), [0, 0.06, -0.5]);
  add(R, 'gun', box(0.008, 0.036, 0.014), [0, 0.11, -0.37], flat);
  add(R, 'gun', box(0.032, 0.04, 0.066), [0, 0.118, -0.06]); // mira
  add(R, 'glass', patch(0.024, 0.026), [0, 0.12, -0.0265], { rot: [0, Math.PI, 0], ink: false });
  add(R, 'gun', tube(0.014, 0.12, 5), [0, 0.06, 0.155]);
  add(R, 'gun2', warp(box(0.032, 0.1, 0.15), (v) => { if (v.y < 0) v.y *= v.z > 0 ? 1.15 : 0.35; else v.y *= 0.62; }), [0, 0.05, 0.2]);
  add(R, 'metal', patch(0.05, 0.018), [0.0185, 0.062, -0.06], { rot: [0, -Math.PI / 2, 0], ink: false });
  kind = 'smg'; // caixa curta e alta, pente comprido saindo do punho, coronha de arame
  add(R, 'gun', chamfer(0.042, 0.072, 0.24, 0.006), [0, 0.055, -0.055]);
  add(R, 'gun', box(0.034, 0.1, 0.044), [0, -0.025, 0.018], { rot: [0.12, 0, 0] });
  add(R, 'gun2', box(0.024, 0.13, 0.034), [0, -0.125, 0.006], { rot: [0.05, 0, 0] });
  add(R, 'gun2', box(0.028, 0.075, 0.03), [0, -0.012, -0.142]);
  add(R, 'metal', tube(0.0135, 0.075, 6), [0, 0.058, -0.17]);
  add(R, 'gun', tube(0.017, 0.06, 6), [0, 0.058, -0.25]);
  add(R, 'gun', box(0.02, 0.022, 0.018), [0, 0.1, -0.15]); add(R, 'gun', box(0.024, 0.024, 0.02), [0, 0.1, 0.04]);
  add(R, 'metal', box(0.03, 0.012, 0.15), [0, 0.075, 0.135]); add(R, 'gun2', box(0.036, 0.09, 0.018), [0, 0.045, 0.212]);
  add(R, 'metal', patch(0.05, 0.02), [0.0215, 0.066, -0.05], { rot: [0, -Math.PI / 2, 0], ink: false });
  kind = 'sniper'; // coronha verde inteira, cano longo com freio e luneta grande
  add(R, 'vest', chamfer(0.042, 0.055, 0.36, 0.01), [0, 0.03, -0.14]);
  add(R, 'vest', box(0.03, 0.1, 0.04), [0, -0.03, 0.022], { rot: [0.35, 0, 0] });
  add(R, 'vest', warp(chamfer(0.04, 0.13, 0.24, 0.012), (v) => { if (v.y < 0 && v.z < 0) v.y *= 0.2; }), [0, 0.018, 0.2]);
  add(R, 'strap', box(0.04, 0.125, 0.02), [0, 0.014, 0.327]);
  add(R, 'gun', chamfer(0.036, 0.04, 0.28, 0.006), [0, 0.068, -0.1]);
  add(R, 'gun2', box(0.026, 0.05, 0.075), [0, -0.012, -0.12]);
  add(R, 'metal', tube(0.0125, 0.52, 6), [0, 0.064, -0.24]);
  add(R, 'gun', tube(0.019, 0.075, 6), [0, 0.064, -0.76]);
  add(R, 'gun', tube(0.0165, 0.24, 7), [0, 0.13, 0.05]); add(R, 'gun', tube(0.027, 0.07, 7), [0, 0.13, -0.16]); add(R, 'gun', loft([[0, 0.022, 0.022], [0.05, 0.022, 0.022]], 7, 3).rotateX(-Math.PI / 2), [0, 0.13, 0.085]);
  for (const z of [0.0, -0.13]) add(R, 'gun', box(0.018, 0.045, 0.02), [0, 0.1, z]);
  add(R, 'glass', patch(0.028, 0.028), [0, 0.13, 0.087], { rot: [0, Math.PI, 0], ink: false }); add(R, 'metal', box(0.05, 0.012, 0.012), [0.035, 0.06, 0.02]);
  kind = 'pistol';
  add(R, 'gun', chamfer(0.031, 0.036, 0.205, 0.004), [0, 0.056, -0.058]);
  add(R, 'gun2', box(0.028, 0.02, 0.15), [0, 0.03, -0.055]);
  add(R, 'gun2', box(0.03, 0.105, 0.05), [0, -0.024, 0.022], { rot: [0.2, 0, 0] });
  add(R, 'gun2', box(0.01, 0.008, 0.055), [0, -0.006, -0.032]); add(R, 'metal', tube(0.0085, 0.014, 5), [0, 0.056, -0.158]);
  add(R, 'gun', box(0.006, 0.012, 0.01), [0, 0.079, -0.145], flat); add(R, 'gun', box(0.018, 0.012, 0.01), [0, 0.079, 0.032], flat);
  kind = 'knife';
  add(R, 'gun', loft([[0, 0.014, 0.018], [0.05, 0.0165, 0.02], [0.115, 0.014, 0.018]], 6, 3).rotateX(-Math.PI / 2), [0, -0.03, 0.06]);
  add(R, 'gun2', box(0.018, 0.06, 0.012), [0, -0.028, -0.06]);
  add(R, 'metal', warp(box(0.007, 0.036, 0.19), (v) => { if (v.z < 0) { v.x *= 0.2; v.y = v.y < 0 ? 0.004 : v.y; } }), [0, -0.026, -0.16]);
  kind = 'grenade';
  add(R, 'boot', loft([[-0.046, 0.02, 0.02], [-0.024, 0.037, 0.037], [0.024, 0.037, 0.037], [0.05, 0.018, 0.018]], 8, 3), [0, 0.05, -0.034]);
  add(R, 'metal', loft([[0, 0.014, 0.014], [0.028, 0.014, 0.014]], 6, 2), [0, 0.098, -0.034]); add(R, 'metal', box(0.014, 0.075, 0.007), [0.02, 0.088, -0.062], { rot: [-0.25, 0, 0] });
  kind = 'bomb'; // blocos amarrados com o aparelho na frente
  add(R, 'pouch', chamfer(0.15, 0.1, 0.06, 0.008), [-0.03, 0.012, -0.045]);
  for (const x of [-0.075, 0.015]) add(R, 'strap', box(0.014, 0.104, 0.064), [x, 0.012, -0.045], flat);
  add(R, 'gun', box(0.075, 0.055, 0.02), [-0.03, 0.022, -0.082]); add(R, 'glass', patch(0.045, 0.018), [-0.03, 0.034, -0.0925], flat);
  return list;
}

/** Estampa do tecido: manchas camufladas e trama fina, repetível, feita uma vez por time. Multiplica a cor da peça. */
const CAMO_SIZE = 256, CAMO_METERS = 0.62;
function camoTexture(tones) {
  const N = CAMO_SIZE, data = new Uint8Array(N * N * 4);
  const noise = (cells, seed) => { // ruído de valor que fecha nas bordas
    const g = Array.from({ length: cells * cells }, (_, i) => { const s = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); });
    return (x, y) => {
      const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v), a = ss(0, 1, u - i), b = ss(0, 1, v - j), at = (p, q) => g[(q % cells) * cells + p % cells];
      return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
    };
  };
  const layers = tones.map((_, k) => [noise(5 + k * 2, k + 1), noise(13 + k * 3, k + 9), noise(29, k + 17)]), limit = [0.53, 0.6, 0.66];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = [1, 1, 1], o = (y * N + x) * 4;
    tones.forEach((t, k) => { const [a, b, d] = layers[k], v = a(x, y) * 0.62 + b(x, y) * 0.26 + d(x, y) * 0.12, m = ss(limit[k] - 0.012, limit[k] + 0.012, v); for (let q = 0; q < 3; q++) c[q] = lerp(c[q], t[q], m); });
    const weave = 0.965 + 0.035 * ((x + y) % 4 < 2 ? 1 : -1) * ((x >> 1) % 2 ? 1 : 0.4);
    for (let q = 0; q < 3; q++) data[o + q] = Math.round(255 * Math.min(1, c[q] * weave));
    data[o + 3] = 255;
  }
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) data.fill(255, (y * N + x) * 4, (y * N + x) * 4 + 3); // canto branco: peças lisas
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}

/** Estampa do Alto: mais fina, com manchas recortadas, gravetos escuros e salpicos claros, como farda impressa. Mesmas cores do time. */
let camoMasks = null; // os dois times usam o mesmo recorte; só as cores mudam
function camoRich(tones) {
  const N = 512, fresh = !camoMasks, masks = camoMasks ??= [], data = new Uint8Array(N * N * 4), v = new Float32Array(N * N), w = new Float32Array(N * N);
  const layer = (out, cx, cy, seed, amp) => { // ruído de valor repetível, somado linha a linha
    const g = new Float32Array(cx * cy); for (let i = 0; i < g.length; i++) { const s = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453; g[i] = s - Math.floor(s); }
    for (let y = 0; y < N; y++) { const b0 = y / N * cy, j = Math.floor(b0), b = ss(0, 1, b0 - j), r0 = j * cx, r1 = (j + 1) % cy * cx; for (let x = 0; x < N; x++) { const u = x / N * cx, i = Math.floor(u), k = (i + 1) % cx, a = ss(0, 1, u - i); out[y * N + x] += amp * lerp(lerp(g[r0 + i], g[r0 + k], a), lerp(g[r1 + i], g[r1 + k], a), b); } }
  };
  const col = new Float32Array(N * N * 3).fill(1);
  let step = 0;
  const paint = (cx, cy, seed, limit, tone) => {
    if (fresh) { v.fill(0); layer(v, cx, cy, seed, 0.56); layer(v, cx * 2 + 1, cy * 2 + 1, seed + 5, 0.26); layer(v, cx * 5, cy * 5, seed + 11, 0.18); masks.push(Uint8Array.from(v, (x) => (x <= limit - 0.012 ? 0 : 255 * ss(limit - 0.012, limit + 0.012, x)))); }
    const k = masks[step++];
    for (let i = 0; i < k.length; i++) { const m = k[i] / 255; if (m) for (let q = 0; q < 3; q++) col[i * 3 + q] = lerp(col[i * 3 + q], tone[q], m); }
  };
  const mix = (a, b, t) => a.map((x, q) => lerp(x, b[q], t)), light = [1.08, 1.07, 1.04];
  paint(6, 9, 3, 0.52, mix([1, 1, 1], tones[0], 0.55)); paint(7, 10, 1, 0.55, tones[0]); paint(9, 13, 21, 0.585, tones[1]);
  paint(8, 26, 40, 0.62, tones[2]); paint(22, 9, 52, 0.655, tones[2]); paint(24, 30, 63, 0.69, light); // gravetos nos dois sentidos e salpicos
  layer(w, 160, 160, 71, 1);
  for (let i = 0; i < w.length; i++) { const k = 0.94 + 0.12 * w[i]; for (let q = 0; q < 3; q++) data[i * 4 + q] = Math.min(255, Math.round(col[i * 3 + q] * k * 235)); data[i * 4 + 3] = 255; }
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) data.fill(255, (y * N + x) * 4, (y * N + x) * 4 + 3); // canto branco: peças lisas
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

let shared = null;
/** Uma geometria por tipo de arma: mesmos atributos (um envio só para a placa), índice próprio. Trocar de arma é trocar a referência. */
function byKind(from, indexes) {
  const out = {};
  for (const k of GUN_KINDS) { const g = out[k] = new THREE.BufferGeometry(); g.setIndex(indexes[k]); for (const name in from.attributes) g.setAttribute(name, from.attributes[name]); }
  return out;
}
function buildShared() {
  const list = parts();
  // O corpo vem antes do rifle no índice: os testes usam só os primeiros hitCount.
  const isGun = (p) => p.bone === BONES.rifle;
  const rank = (p) => (isGun(p) ? 2 : p.deco ? 1 : 0); list.sort((a, b) => rank(a) - rank(b)); // corpo que leva tiro, enfeites, armas
  let nv = 0;
  for (const p of list) nv += p.geo.attributes.position.count;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), shade = new Float32Array(nv), surf = new Float32Array(nv * 4);
  const skin = new Uint8Array(nv * 4), weight = new Uint8Array(nv * 4), idx = [], trim = []; // trim: enfeites, só de perto
  const each = () => Object.fromEntries(GUN_KINDS.map((k) => [k, []])), gunIdx = each(), gunLine = each(), gunLow = each(); // triângulos de cada arma: desenho, contorno e nível Baixo
  const hull = { pos: [], nor: [], skin: [], weight: [], idx: [], body: [], hit: 0, color: [], camo: [], shade: [] }; // contorno: vértices soldados, normal única por ponto
  const tris = Array.from({ length: BONE_COUNT }, () => []);
  const ranges = [];
  let v0 = 0, hitCount = 0;
  for (const p of list) {
    const gp = p.geo.attributes.position, gn = p.geo.attributes.normal, gu = p.geo.attributes.uv, gi = p.geo.index, n = gp.count;
    const sum = new Map(), key = (i) => `${Math.round(gp.getX(i) * 1e4)},${Math.round(gp.getY(i) * 1e4)},${Math.round(gp.getZ(i) * 1e4)}`;
    for (let i = 0; i < n; i++) {
      const o = v0 + i, k = key(i), s = sum.get(k) || { n: [0, 0, 0], i, id: -1 };
      for (let a = 0; a < 3; a++) { pos[o * 3 + a] = gp.array[i * 3 + a]; nor[o * 3 + a] = gn.array[i * 3 + a]; s.n[a] += gn.array[i * 3 + a]; }
      sum.set(k, s);
      uv[o * 2] = p.camo ? gu.getX(i) / CAMO_METERS + p.bone * 0.37 : 1.5 / CAMO_SIZE; uv[o * 2 + 1] = p.camo ? gu.getY(i) / CAMO_METERS + p.bone * 0.23 : 1.5 / CAMO_SIZE;
      // luz pintada: topo mais claro, base mais escura
      shade[o] = (0.92 + 0.1 * gn.getY(i)) * (p.ao ? p.ao(gp.getX(i), gp.getY(i), gp.getZ(i)) : 1);
      skin[o * 4] = p.bone; weight[o * 4] = 255;
      surf[o * 4] = gu.getX(i) + p.bone * 0.137; surf[o * 4 + 1] = gu.getY(i); surf[o * 4 + 2] = p.geo.attributes.seam?.getX(i) ?? NO_SEAM; surf[o * 4 + 3] = SURFACE[p.color] ?? 2;
    }
    ranges.push([v0, n, p.color, p.bone]);
    const plain = p.ink || PLAIN_KEEP.has(p.color); // Baixo: descarta os detalhes chapados que não mudam a silhueta
    const weld = (i) => {
      const s = sum.get(key(i));
      if (s.id < 0) { const l = Math.hypot(...s.n) || 1; s.id = hull.pos.length / 3; hull.pos.push(gp.getX(i), gp.getY(i), gp.getZ(i)); hull.nor.push(...s.n.map((q) => q / l)); hull.skin.push(p.bone, 0, 0, 0); hull.weight.push(255, 0, 0, 0); hull.color.push(p.color); hull.camo.push(p.camo); hull.shade.push(shade[v0 + i]); }
      return s.id;
    };
    for (let i = 0; i < gi.count; i += 3) {
      const l = [gi.getX(i), gi.getX(i + 1), gi.getX(i + 2)], t = l.map((j) => j + v0);
      if (isGun(p)) { gunIdx[p.kind].push(...t); if (plain) { const w = l.map(weld); gunLow[p.kind].push(...w); if (p.ink) gunLine[p.kind].push(...w); } continue; }
      if (p.deco) { trim.push(...t); continue; } idx.push(...t);
      if (plain) { const w = l.map(weld); hull.body.push(...w); if (p.ink) hull.idx.push(...w); hull.hit += 3; }
      const q = t.map((j) => V3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2])), e1 = q[1].clone().sub(q[0]), e2 = q[2].clone().sub(q[0]);
      hitCount += 3; tris[p.bone].push(...q[0], ...e1, ...e2);
    }
    v0 += n;
  }
  const A = (arr, n, norm) => new THREE.BufferAttribute(arr, n, norm);
  const make = (index, p, n, s, w) => {
    const g = new THREE.BufferGeometry();
    g.setIndex(A(new Uint16Array(index), 1)); g.setAttribute('position', p); g.setAttribute('normal', n); g.setAttribute('skinIndex', s); g.setAttribute('skinWeight', w);
    return g;
  };
  const indexes = Object.fromEntries(GUN_KINDS.map((k) => [k, A(new Uint16Array([...idx, ...gunIdx[k]]), 1)])); // corpo + uma arma; os vértices são os mesmos para todas
  const rich = Object.fromEntries(GUN_KINDS.map((k) => [k, A(new Uint16Array([...idx, ...gunIdx[k], ...trim]), 1)])); // de perto, com os enfeites
  const base = make(idx, A(pos, 3), A(nor, 3), A(skin, 4), A(weight, 4, true)), teams = {};
  const outlineBase = make(hull.idx, A(new Float32Array(hull.pos), 3), A(new Float32Array(hull.nor), 3), A(new Uint8Array(hull.skin), 4), A(new Uint8Array(hull.weight), 4, true));
  base.setAttribute('uv', A(uv, 2));
  const outlines = byKind(outlineBase, Object.fromEntries(GUN_KINDS.map((k) => [k, A(new Uint16Array([...hull.idx, ...gunLine[k]]), 1)])));
  const outline = outlines.rifle;
  for (const team in KITS) {
    const kit = KITS[team], g = new THREE.BufferGeometry(), col = new Float32Array(nv * 3), c = new THREE.Color();
    for (const name in base.attributes) g.setAttribute(name, base.attributes[name]);
    for (const [s, n, name] of ranges) { c.setHex(kit[name] ?? COMMON[name]); for (let i = s; i < s + n; i++) { col[i * 3] = c.r * shade[i]; col[i * 3 + 1] = c.g * shade[i]; col[i * 3 + 2] = c.b * shade[i]; } }
    g.setAttribute('color', A(col, 3));
    // Desenhado depois do cenário e do próprio contorno (ver outlineMaterial): transparent só muda a ordem, não mistura nada.
    const geometries = byKind(g, indexes);
    teams[team] = { kit, geometry: geometries.rifle, geometries, rich: byKind(g, rich), material: matte(0xffffff, { unique: true, vertexColors: true, map: camoTexture(kit.camo), transparent: true, blending: THREE.NoBlending }), outline: outlineMaterial(TEAM[team]) };
  }
  const hit = tris.map((t) => {
    const a = new Float64Array(t), bb = new THREE.Box3(), v = V3(0, 0, 0), e = V3(0, 0, 0), pts = [];
    for (let i = 0; i < a.length; i += 9) { v.fromArray(a, i); bb.expandByPoint(v); pts.push(v.clone()); for (const j of [3, 6]) { e.fromArray(a, i + j).add(v); bb.expandByPoint(e); pts.push(e.clone()); } }
    const s = bb.getBoundingSphere(new THREE.Sphere()), far = new Set();
    // pontos extremos do osso em 26 direções: bastam para saber se o corpo caído toca o chão
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (pts.length && (x || y || z)) far.add(pts.reduce((b, q) => (q.x * x + q.y * y + q.z * z > b.x * x + b.y * y + b.z * z + 1e-9 ? q : b)));
    return { tris: a, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius, support: new Float64Array([...far].flatMap((q) => q.toArray())) };
  });
  const total = (o, k) => o.length + k.rifle.length;
  for (const team in teams) { const m = teams[team].material; m.onBeforeCompile = bloody; m.customProgramCacheKey = () => 'boneco-medio'; }
  shared = { teams, outline, outlines, indexes, richIndexes: rich, trimTriangles: trim.length / 3, lowIndexes: Object.fromEntries(GUN_KINDS.map((k) => [k, A(new Uint16Array([...hull.body, ...gunLow[k]]), 1)])), hit, hitCount, lowHitCount: hull.hit, hull, ranges, shade, surf: A(surf, 4), lowTriangles: total(hull.body, gunLow) / 3, lowVertices: hull.pos.length / 3, vertices: nv, triangles: total(idx, gunIdx) / 3, hullTriangles: total(hull.idx, gunLine) / 3,
    guns: Object.fromEntries(GUN_KINDS.map((k) => [k, gunIdx[k].length / 3])) };
}
/** Corpo de um time num nível de qualidade. 0 e 2 são feitos na primeira vez que alguém pede e ficam guardados (sem vazamento). */
export function teamLook(team, level) {
  const g = sharedModel(), t = g.teams[team];
  if (level === 1) return t;
  return (t.levels ??= [])[level] ??= level === 0 ? lowLook(g, t.kit) : highLook(g, t);
}
export function sharedModel() { if (!shared) buildShared(); return shared; }

// ---------- Sangue ----------
// Até 8 feridas por boneco, guardadas na própria textura de ossos (duas matrizes a mais, sem uniforme nem desenho novo): xyz no corpo em pé, w = raio.
// Quem não foi atingido paga só um if. O sangue escorre para os pés e a borda é irregular; o miolo escuro é o furo da bala.
const WOUNDS = 8, REST_X = [0, 0, 0, -SHOULDER_X, -SHOULDER_X, SHOULDER_X, SHOULDER_X, -HIP_X, -HIP_X, -HIP_X, HIP_X, HIP_X, HIP_X, 0];
const REST_Y = [0.93, 1.03, 1.49, 1.4, 1.1, 1.4, 1.1, 0.92, 0.49, 0.085, 0.92, 0.49, 0.085, 1.2]; // altura de cada osso em pé
function bloody(s) {
  s.vertexShader = `varying vec3 vRest; varying float vTrunk; flat varying int vHurt;
    const vec2 REST[${BONE_COUNT}] = vec2[${BONE_COUNT}](${REST_Y.map((y, i) => `vec2(${REST_X[i].toFixed(3)}, ${y.toFixed(3)})`).join(', ')});\n${s.vertexShader}`
    .replace('#include <skinning_vertex>', `#include <skinning_vertex>
      int restBone = int(skinIndex.x + 0.5); vRest = position + vec3(REST[restBone], 0.0); vTrunk = restBone == ${BONES.rifle} ? -1.0 : restBone < 3 ? 1.0 : 0.0;
      vHurt = restBone < ${BONES.rifle} && texelFetch(boneTexture, ivec2(0, 7), 0).w > 0.0 ? 1 : 0;`);
  s.fragmentShader = `uniform highp sampler2D boneTexture; varying vec3 vRest; varying float vTrunk; flat varying int vHurt;
    /** Sombra de contato entre as peças, com o corpo em pé: queixo, aba do capacete, axila, cintura, entre as pernas, joelho e boca da bota. */
    float band(float v, float at, float below, float above) { return smoothstep(at - below, at, v) * (1.0 - smoothstep(at, at + above, v)); }
    float nook(vec3 p) {
      if (vTrunk < -0.5) return 1.0; float x = abs(p.x), dark;
      if (vTrunk > 0.5) dark = 0.55 * band(p.y, 1.685, 0.05, 0.012) + 0.5 * band(p.y, 1.53, 0.05, 0.045) + 0.5 * band(p.y, 1.028, 0.018, 0.03) + 0.45 * band(p.y, 0.972, 0.05, 0.01) + 0.4 * smoothstep(0.12, 0.18, x) * band(p.y, 1.36, 0.16, 0.1) + 0.5 * (1.0 - smoothstep(0.0, 0.09, x)) * (1.0 - smoothstep(0.82, 0.9, p.y));
      else if (p.y < 0.96) dark = 0.5 * (1.0 - smoothstep(0.02, 0.085, x)) * smoothstep(0.5, 0.85, p.y) + 0.4 * band(p.y, 0.236, 0.006, 0.035) + 0.3 * band(p.y, 0.43, 0.02, 0.02) + 0.45 * band(p.y, 0.085, 0.02, 0.03) + 0.35 * (1.0 - smoothstep(0.0, 0.05, p.y));
      else dark = 0.35 * band(p.y, 1.1, 0.03, 0.03) + 0.35 * (1.0 - smoothstep(0.13, 0.2, x));
      return 1.0 - min(dark, 0.7);
    }
    float dice(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    vec2 bleeding(vec3 p) { // x = tecido molhado, y = miolo
      float wet = 0.0, core = 0.0;
      float n = 0.5 * sin(p.x * 71.0 + 2.6 * sin(p.y * 43.0)) * sin(p.y * 57.0 + 2.2 * sin(p.z * 39.0)) + 0.5 * sin(p.z * 117.0 + p.x * 91.0) * sin(p.y * 133.0 + 1.7 * sin(p.x * 88.0));
      float run = 0.5 + 0.5 * sin(p.x * 173.0 + p.z * 151.0 + 1.3 * sin(p.y * 21.0)); // fios que escorrem
      vec3 cell = floor(p * 62.0), spot = fract(p * 62.0) - 0.5;
      float drop = step(0.86, dice(cell)) * (1.0 - smoothstep(0.2, 0.42, length(spot)));
      for (int i = 0; i < ${WOUNDS}; i++) {
        vec4 w = texelFetch(boneTexture, ivec2(i, 7), 0); if (w.w <= 0.0) break;
        vec3 d = p - w.xyz; float real = length(d); if (d.y < 0.0) d.y *= mix(0.62, 0.3, run);
        float k = length(d) / w.w + n * 0.3;
        wet = max(wet, max(1.0 - smoothstep(0.62, 0.92, k), drop * (1.0 - smoothstep(1.2, 1.9, k))));
        core = max(core, 1.0 - smoothstep(0.009, 0.02, real + n * 0.004));
      }
      return vec2(wet, core);
    }\n${s.fragmentShader}`
    // depois do tecido pronto, antes da luz
    .replace('#include <alphatest_fragment>', `diffuseColor.rgb *= nook(vRest); float blood = 0.0;
    if (vHurt == 1) { vec2 b = bleeding(vRest); blood = b.x; vec3 red = mix(vec3(0.30, 0.010, 0.008), vec3(0.13, 0.003, 0.003), smoothstep(0.35, 1.0, b.x)); diffuseColor.rgb = mix(diffuseColor.rgb, red + diffuseColor.rgb * 0.12, blood * 0.94); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.001, 0.001), b.y); }
    #include <alphatest_fragment>`);
}

// ---------- Nível Baixo: a malha soldada do contorno, cor chapada e luz por vértice ----------
const PLAIN_KEEP = new Set(['lens', 'pad']);
/** Sol do mapa (direção no mundo), usado só pela luz barata do nível Baixo. */
export const sunDirection = { value: new THREE.Vector3(-0.45, 0.75, -0.48).normalize() };
let lowMaterial = null;
function lowLook(g, kit) {
  const { hull, outline } = g, n = hull.color.length, col = new Uint8Array(n * 4), c = new THREE.Color(), geo = new THREE.BufferGeometry();
  const mean = [0, 1, 2].map((q) => 0.5 + 0.5 * (kit.camo[0][q] + kit.camo[1][q] + kit.camo[2][q]) / 3); // tom médio da estampa
  for (let i = 0; i < n; i++) {
    c.setHex(kit[hull.color[i]] ?? COMMON[hull.color[i]]);
    const s = hull.shade[i] * 255, m = hull.camo[i] ? mean : [1, 1, 1];
    col[i * 4] = Math.min(255, c.r * s * m[0]); col[i * 4 + 1] = Math.min(255, c.g * s * m[1]); col[i * 4 + 2] = Math.min(255, c.b * s * m[2]); col[i * 4 + 3] = 255;
  }
  for (const name in outline.attributes) geo.setAttribute(name, outline.attributes[name]);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  if (!lowMaterial) {
    lowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.NoBlending });
    lowMaterial.onBeforeCompile = (s) => {
      s.uniforms.uSun = sunDirection;
      s.vertexShader = `uniform vec3 uSun;\n${s.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 wn = normalize(mat3(modelMatrix) * objectNormal);
          vColor.rgb *= vec3(0.575, 0.566, 0.55) + vec3(0.04, 0.14, 0.27) * wn.y + vec3(1.24, 1.0, 0.71) * max(dot(wn, uSun), 0.0);`);
      bloody(s);
    };
    lowMaterial.customProgramCacheKey = () => 'boneco-baixo';
  }
  const geometries = byKind(geo, g.lowIndexes);
  return { geometry: geometries.rifle, geometries, rich: geometries, material: lowMaterial };
}

// ---------- Nível Alto: trama, dobras, costuras, fitas, desgaste, brilho por material e luz de borda ----------
// Tipo de superfície: 0 farda, 1 malha, 2 cordura, 3 colete com fitas, 4 couro, 5 plástico/arma, 6 metal, 7 lente
const SURFACE = { cloth: 0, pants: 0, helmet: 0, scarf: 1, mask: 1, vest: 3, pouch: 2, pack: 2, strap: 2, glove: 4, boot: 4, pad: 5, gun: 5, gun2: 5, metal: 6, lens: 7, glass: 7 };
let detailMap = null;
/** Relevos finos num só mapa repetível: R trama com ripstop, G cordura, B grão de couro, A ruído macio (dobras e sujeira). */
function detailTexture() {
  if (detailMap) return detailMap;
  const N = 256, data = new Uint8Array(N * N * 4), acc = new Float32Array(N * N), fine = new Float32Array(N * N);
  const add = (out, cells, seed, amp) => { // ruído de valor repetível, somado linha a linha
    const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) { const s = Math.sin((i + 1) * 91.7 + seed * 47.3) * 43758.5453; g[i] = s - Math.floor(s); }
    for (let y = 0; y < N; y++) { const v = y / N * cells, j = Math.floor(v), b = ss(0, 1, v - j), r0 = j * cells, r1 = (j + 1) % cells * cells; for (let x = 0; x < N; x++) { const u = x / N * cells, i = Math.floor(u), k = (i + 1) % cells, a = ss(0, 1, u - i); out[y * N + x] += amp * lerp(lerp(g[r0 + i], g[r0 + k], a), lerp(g[r1 + i], g[r1 + k], a), b); } }
  };
  add(acc, 4, 1, 0.5); add(acc, 8, 2, 0.28); add(acc, 16, 3, 0.14); add(acc, 32, 4, 0.08); add(fine, 48, 5, 0.6); add(fine, 96, 6, 0.4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, over = ((x >> 3) + (y >> 3)) & 1, a = Math.sin((x % 8 + 0.5) / 8 * Math.PI), b = Math.sin((y % 8 + 0.5) / 8 * Math.PI), rip = x % 64 < 5 || y % 64 < 5 ? 0.35 : 0;
    data[o * 4] = 255 * Math.min(1, (over ? a : b) * 0.6 + rip);
    const cx = x % 16, cy = (y + (x >> 4 & 1) * 8) % 16; data[o * 4 + 1] = 255 * Math.sin((cx + 0.5) / 16 * Math.PI) * Math.sin((cy + 0.5) / 16 * Math.PI);
    data[o * 4 + 2] = 255 * Math.min(1, fine[o]); data[o * 4 + 3] = 255 * Math.min(1, acc[o]);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (detailMap = t);
}
function highLook(g, team) {
  const geo = new THREE.BufferGeometry(), pos = team.geometry.attributes.position, col = new Float32Array(team.geometry.attributes.color.array), dust = new THREE.Color(0xa88f68);
  for (const name in team.geometry.attributes) geo.setAttribute(name, team.geometry.attributes[name]);
  for (const [s, n, , bone] of g.ranges) for (let i = s; i < s + n; i++) { // poeira do chão nas botas e na barra da calça
    const k = 0.24 * ss(0.5, 0.02, REST_Y[bone] + pos.getY(i)) * g.shade[i];
    col[i * 3] = lerp(col[i * 3], dust.r * 0.8, k); col[i * 3 + 1] = lerp(col[i * 3 + 1], dust.g * 0.8, k); col[i * 3 + 2] = lerp(col[i * 3 + 2], dust.b * 0.8, k);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('surf', g.surf);
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, map: camoRich(team.kit.camo), specular: 0xffffff, transparent: true, blending: THREE.NoBlending });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: detailTexture() };
    s.vertexShader = `attribute vec4 surf; varying vec3 vSurf; flat varying float vKind;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf.xyz; vKind = surf.w;');
    s.fragmentShader = `uniform sampler2D uDetail; varying vec3 vSurf; flat varying float vKind;
      const float FOLD[8] = float[8](0.0165, 0.008, 0.0020, 0.0014, 0.0016, 0.0, 0.0, 0.0);
      const float FINE[8] = float[8](0.00022, 0.0004, 0.0003, 0.0003, 0.00016, 0.00005, 0.00002, 0.0);
      const float GLOSS[8] = float[8](0.02, 0.015, 0.035, 0.03, 0.10, 0.20, 0.45, 0.16);
      const float SHINE[8] = float[8](8.0, 6.0, 12.0, 12.0, 22.0, 34.0, 50.0, 40.0);
      float seamAt(vec3 q) { return q.z < 0.5 ? abs(q.z - 0.008) : abs(q.z - 1.0); } // distância até a linha de costura
      float relief(vec3 q, int k) {
        vec3 f = texture2D(uDetail, q.xy * 21.0).rgb;
        float h = (k < 2 ? f.r : k < 4 ? f.g : f.b) * FINE[k];
        h += texture2D(uDetail, q.xy * vec2(1.9, 3.3)).a * FOLD[k]; // dobras deitadas do tecido
        if (k == 0) { // pregas do pano onde o corpo dobra: joelho, cotovelo, cintura e barra
          float at = smoothstep(0.1, 0.02, abs(q.y)) + smoothstep(0.07, 0.01, abs(q.y + 0.235)), w = texture2D(uDetail, q.xy * vec2(1.3, 2.1) + 0.17).a;
          h += at * 0.0021 * sin(q.y * 150.0 + w * 13.0 + q.x * 22.0);
        }
        if (k < 5) h -= 0.0007 * (1.0 - smoothstep(0.0005, 0.0030, seamAt(q)));
        if (k == 3) { float b = abs(fract(q.y / 0.038) - 0.5); h += 0.0022 * (1.0 - smoothstep(0.27, 0.34, b)); } // fitas do colete
        return h;
      }
      ${s.fragmentShader}`
      .replace('#include <map_fragment>', `int kind = int(vKind + 0.5);
        vec4 grime = texture2D(uDetail, vSurf.xy * vec2(2.3, 2.9) + 0.31);
        vec4 thread = texture2D(uDetail, vSurf.xy * 21.0);
        // borda da estampa irregular, como tinta no tecido; peças lisas ficam no canto branco
        vec2 printUv = vMapUv + (kind == 0 ? (texture2D(uDetail, vSurf.xy * 9.0).ba - 0.5) * 0.016 : vec2(0.0));
        diffuseColor *= texture2D(map, printUv);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float weave = kind < 2 ? thread.r : kind < 4 ? thread.g : thread.b, seam = seamAt(vSurf);
        diffuseColor.rgb *= kind < 5 ? 0.80 + 0.36 * weave : 0.92 + 0.16 * weave;
        diffuseColor.rgb *= kind == 7 ? 1.0 : 0.74 + 0.52 * grime.a;
        if (kind < 5) {
          diffuseColor.rgb *= 1.0 - 0.32 * (1.0 - smoothstep(0.0005, 0.0022, seam)); // emenda
          float stitch = (1.0 - smoothstep(0.0006, 0.0014, abs(seam - 0.0042))) * step(0.42, fract((vSurf.x + vSurf.y) * 160.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.03, stitch * 0.7); // linha pespontada
        }
        if (kind == 3) { // passantes: sombra embaixo de cada fita e tachas a cada 3,8 cm
          float near = 1.0 - smoothstep(0.004, 0.014, fwidth(vSurf.y)); // de longe as fitas somem em vez de cintilar
          float row = abs(fract(vSurf.y / 0.038) - 0.5), tack = abs(fract(vSurf.x / 0.038) - 0.5);
          diffuseColor.rgb *= 1.0 - (0.10 + 0.24 * near) * smoothstep(0.27, 0.36, row);
          diffuseColor.rgb *= 1.0 - 0.3 * near * (1.0 - smoothstep(0.02, 0.05, tack)) * (1.0 - step(0.31, row));
        }
        float edge = (1.0 - smoothstep(0.001, 0.006, abs(vSurf.z))) * smoothstep(0.35, 0.6, grime.a + 0.25 * thread.b);
        if (kind != 7) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.035, edge * 0.75); // quina gasta`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), dsx = dFdx(vSurf), dsy = dFdy(vSurf);
          float h0 = relief(vSurf, kind);
          vec2 dh = vec2(relief(vSurf + dsx, kind) - h0, relief(vSurf + dsy, kind) - h0);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }`)
      .replace('#include <specularmap_fragment>', 'float specularStrength = mix(GLOSS[int(vKind + 0.5)], 0.1, blood);')
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nmaterial.specularShininess = SHINE[kind];')
      .replace('#include <opaque_fragment>', `float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * (0.35 + 0.65 * saturate(0.5 + 0.5 * dot(normal, viewMatrix[1].xyz)));
        outgoingLight += (1.0 - 0.85 * blood) * rim * vec3(0.80, 0.92, 1.0) * (0.07 + 0.9 * diffuseColor.rgb); // luz do céu recortando a silhueta
        #include <opaque_fragment>`);
    bloody(s);
  };
  m.customProgramCacheKey = () => 'boneco-alto';
  const geometries = byKind(geo, g.indexes);
  return { geometry: geometries.rifle, geometries, rich: byKind(geo, g.richIndexes), material: m };
}

/**
 * Contorno do time: casco invertido engordado em PIXELS, então tem a mesma espessura de perto, a 45 m e na luneta.
 * Ordem por boneco: contorno (testa a profundidade do cenário, mas não escreve) e depois o corpo por cima dele. Sobra só a
 * silhueta, sem riscos entre as peças, e parede na frente esconde tudo. Bonecos vão do mais longe para o mais perto.
 */
const viewport = { value: new THREE.Vector4(0, 0, 1280, 720) };
function outlineMaterial(color) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false, fog: false, depthWrite: false, transparent: true, opacity: 0.75 }); // Nando: "bem sutil"
  m.onBeforeCompile = (s) => {
    s.uniforms.uViewport = viewport;
    s.vertexShader = `uniform vec4 uViewport;\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 along = projectionMatrix * vec4(-transformedNormal, 0.0); // BackSide inverte a normal
      vec2 push = (along.xy * gl_Position.w - gl_Position.xy * along.w) * uViewport.zw;
      float size = clamp(uViewport.w * 0.0009, 0.8, 1.7); // Nando: fino e discreto
      gl_Position.xy += push / max(length(push), 1e-6) * size * 2.0 / uViewport.zw * gl_Position.w;`);
  };
  m.customProgramCacheKey = () => 'contorno-time-2';
  return m;
}
/** Aliado atrás da parede: só os pixels escondidos do casco, com a borda forte e o meio quase transparente. Um material só, uma chamada por aliado. */
let xrayShared = null;
function xrayMaterial() {
  if (xrayShared) return xrayShared;
  const m = xrayShared = new THREE.MeshBasicMaterial({ color: TEAM.ally, toneMapped: false, fog: false, depthWrite: false, depthFunc: THREE.GreaterDepth, transparent: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = `varying vec3 vRim, vEye;\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vRim = transformedNormal; vEye = -mvPosition.xyz;`);
    s.fragmentShader = `varying vec3 vRim, vEye;\n${s.fragmentShader}`.replace('#include <opaque_fragment>', `
      diffuseColor.a = 0.1 + 0.85 * smoothstep(0.62, 0.25, abs(dot(normalize(vRim), normalize(vEye))));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'aliado-atraves';
  return m;
}
const readViewport = (renderer) => { renderer.getCurrentViewport(viewport.value); };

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
const Qs = Q(), Qp = Q(), Qc = Q(), Qh = Q(), Qr = Q(), Qf = Q(), Qt = Q(), q1 = Q(), q2 = Q(), IDQ = Q();
const ONE = new THREE.Vector3(1, 1, 1);
const gripL = V(), woundHit = { distance: 0, bone: -1, normal: V() };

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

const Qg = Q(), Qb = Q(); // caído no chão: inclinação do terreno e corpo deitado sem o giro de lado
/** Do último tiro para a mão que aperta: { bone, x, y, z, side (mão), leg (perna ferida ou 0) }. Só lugares que a mão alcança e que ficam à vista com o corpo de lado. */
function gripOf(m) {
  if (!m || m.bone > 12) return { bone: 1, x: -0.19, y: 0.06, z: -0.08, side: -1, leg: 0 }; // sem tiro (zona, queda): a barriga
  const b = m.bone;
  if (b >= 7) { const sd = b < 10 ? -1 : 1, thigh = b === 7 || b === 10; return { bone: sd < 0 ? 7 : 10, x: sd * 0.09, y: thigh ? clamp(m.y, -0.3, -0.08) : -0.34, z: -0.07, side: sd, leg: sd }; }
  if (b >= 3) { const sd = b < 5 ? -1 : 1, up = b === 3 || b === 5; return { bone: up ? b : b - 1, x: -sd * 0.03, y: up ? clamp(m.y, -0.24, -0.04) : -0.26, z: -0.08, side: -sd, leg: 0 }; } // braço ferido: a outra mão aperta
  const sd = m.x < 0 ? -1 : 1; if (b === 2) return { bone: 2, x: sd * 0.14, y: clamp(m.y, 0.06, 0.2), z: -0.06, side: sd, leg: 0 };
  return { bone: b, x: sd * 0.19, y: b ? clamp(m.y, 0.02, 0.32) : clamp(m.y, -0.05, 0.1), z: clamp(m.z, -0.12, 0.02), side: sd, leg: 0 };
}
const newFoot = (side) => ({ side, x: 0, y: 0, z: 0, yaw: 0, sx: 0, sy: 0, sz: 0, syaw: 0, swing: false, armed: true, s: 0, rate: 4, lift: 0, high: 0.07, tip: { x: 0, v: 0 }, pitch: 0, nx: 0, nz: 0, ankle: V(), ground: V(), tilt: Q() });

/**
 * Boneco animado. drive (preenchido por characters.js): position, yaw, velocity, onGround, crouch (bool),
 * ground(x,y,z,out) -> altura e normal do chão naquele ponto.
 *
 * ARMA NA MÃO (para characters.js):
 *   rig.setWeapon(id)  id do CONFIG (ou null = mãos vazias). Troca corpo, contorno e raio-x para a geometria que já tem aquela silhueta
 *                      (rifle, smg, sniper, pistol, knife, grenade, bomb, none). Só troca referências: não aloca, não recompila, não muda a
 *                      quantidade de desenhos nem a hitbox. Pode ser chamado todo quadro; com o mesmo tipo volta na hora.
 *                      As mãos deslizam sozinhas para o novo jeito de segurar. Id desconhecido vira rifle.
 *   rig.muzzle         [x, y, z] da boca do cano da arma atual no espaço de bones[13]. No mundo:
 *                      out.fromArray(rig.muzzle).applyMatrix4(rig.bones[13].matrixWorld)
 *   rig.kind           tipo atual (um de GUN_KINDS).
 */
export class Rig {
  constructor(team = 'enemy') {
    const g = sharedModel(), look = g.teams[team];
    this.team = team; this.kind = 'rifle'; this.muzzle = HOLD.rifle.muzzle; this.level = 1; this.hold = new Float64Array(HOLD.rifle.blend);
    this.root = new THREE.Group(); this.root.name = 'personagem'; this.root.matrixAutoUpdate = false;
    this.bones = Array.from({ length: BONE_COUNT }, (_, i) => { const b = new THREE.Bone(); b.name = Object.keys(BONES)[i]; b.matrixAutoUpdate = false; return b; });
    this.blood = [new THREE.Bone(), new THREE.Bone()]; // não são ossos: carregam as feridas até o shader
    this.wounds = Array.from({ length: WOUNDS }, () => ({ x: 0, y: 0, z: 0, r: 0, born: 0 })); this.hurt = 0; this.bleeding = false;
    const all = [...this.bones, ...this.blood]; this.skeleton = new THREE.Skeleton(all, all.map(() => new THREE.Matrix4()));
    const make = (geo, mat) => {
      const m = new THREE.SkinnedMesh(geo, mat);
      m.bind(this.skeleton, new THREE.Matrix4());
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.9);
      m.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -1, -2), new THREE.Vector3(2, 2.8, 2));
      m.matrixAutoUpdate = false;
      this.root.add(m);
      return m;
    };
    // contorno criado antes do corpo: na mesma distância, o desenho segue a ordem de criação; -1 = antes de faíscas e poeira
    this.outline = make(g.outline, look.outline); this.outline.name = 'contorno'; this.outline.raycast = () => {}; this.outline.onBeforeRender = readViewport;
    this.mesh = make(look.geometry, look.material); this.look = look; this.rich = false;
    // Enfeites só quando o corpo está grande na tela (uns 18 m, ou na luneta): de longe ninguém os veria e o quadro fica mais leve. Vale no quadro seguinte.
    this.mesh.onBeforeRender = (r, scene, camera) => { const a = camera.matrixWorld.elements, b = this.root.matrixWorld.elements, near = camera.projectionMatrix.elements[5] > 0.07 * Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]); if (near !== this.rich) { this.rich = near; this.dress(); } };
    this.outline.renderOrder = this.mesh.renderOrder = -1; this.xray = null; this.lined = true; this.eye = null; this.lefty = false; this.make = make;
    for (const b of this.bones) this.mesh.add(b);
    this.feet = [newFoot(-1), newFoot(1)];
    this.crouch = sp(); this.dip = sp(); this.fx = sp(); this.fz = sp(); this.fy = sp(); this.hx = sp(); this.hz = sp(); this.lean = sp(); this.turn = sp(); this.acc = sp(); this.ready = sp(); this.blind = sp();
    this.groundHit = { y: 0, nx: 0, nz: 0 }; this.jab = 0; // 1 = golpe começando agora
    this.fallDir = V(); this.pelvis = V();
    this.reset(null);
  }

  dress() { this.mesh.geometry = (this.rich ? this.look.rich : this.look.geometries)[this.kind]; }
  /** Troca só a aparência do corpo; ossos, contorno e hitbox são os mesmos nos três níveis. */
  setDetail(level) {
    const look = teamLook(this.team, level);
    this.level = level; this.look = look; this.dress(); this.mesh.material = look.material;
  }
  /** Troca a silhueta da arma (ver o topo da classe). */
  setWeapon(id) {
    const kind = id ? kindOf[id] ?? 'rifle' : 'none';
    if (kind === this.kind) return;
    this.kind = kind; this.muzzle = HOLD[kind].muzzle;
    this.dress();
    this.outline.geometry = shared.outlines[kind]; if (this.xray) this.xray.geometry = shared.outlines[kind];
  }

  /** Contorno de time. Some na morte e volta ao nascer, se estiver ligado. */
  setOutline(on) { this.lined = !!on; this.outline.visible = this.lined && !this.dead; }

  /** Ligado só para aliado. Desenhado antes de todos os corpos: enxerga apenas a profundidade do cenário. */
  setXray(on) {
    on = on && this.team === 'ally';
    if (on && !this.xray) { this.xray = this.make(shared.outlines[this.kind], xrayMaterial()); this.xray.name = 'atraves'; this.xray.renderOrder = -1.5; this.xray.raycast = () => {}; this.xray.updateMatrixWorld(true); }
    if (this.xray) this.xray.visible = on;
    this.seeThrough = on;
  }

  /**
   * Sangue onde o tiro pegou. point no mundo (ou null: acha um ponto da parte virado para quem atirou), dir = direção do tiro, size = raio em metros.
   * Perto de outra ferida, a mancha cresce em vez de repetir.
   */
  wound(part, point, dir, size = 0.09) {
    let dx = dir?.x || 0, dy = dir?.y || 0, dz = dir?.z || 0; const l = Math.hypot(dx, dy, dz);
    if (l < 0.05) { dx = Math.sin(this.lastYaw || 0); dy = 0; dz = Math.cos(this.lastYaw || 0); } else { dx /= l; dy /= l; dz /= l; }
    let bone = -1;
    if (point && this.raycast(point.x - dx * 0.3, point.y - dy * 0.3, point.z - dz * 0.3, dx, dy, dz, 0.75, woundHit)) { bone = woundHit.bone; tmp.set(point.x + dx * (woundHit.distance - 0.3), point.y + dy * (woundHit.distance - 0.3), point.z + dz * (woundHit.distance - 0.3)); }
    if (bone < 0) {
      const from = part === 'head' ? [2] : part === 'arm' ? [4, 6] : part === 'thigh' ? [7, 10] : part === 'leg' ? [8, 11] : [1], b = from[Math.floor(Math.random() * from.length)], h = shared.hit[b], j = part === 'torso' ? 0.11 : 0.03;
      A.set(h.x + (Math.random() - 0.5) * 2 * j, h.y + (Math.random() - 0.5) * 2 * j, h.z).applyMatrix4(this.bones[b].matrixWorld);
      if (this.raycast(A.x - dx, A.y - dy, A.z - dz, dx, dy, dz, 2, woundHit)) { bone = woundHit.bone; tmp.set(A.x + dx * (woundHit.distance - 1), A.y + dy * (woundHit.distance - 1), A.z + dz * (woundHit.distance - 1)); } else { bone = b; tmp.copy(A); }
    }
    const e = this.bones[bone].matrixWorld.elements, i2 = 1 / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]), x = tmp.x - e[12], y = tmp.y - e[13], z = tmp.z - e[14];
    this.mark = { bone, x: (e[0] * x + e[1] * y + e[2] * z) * i2, y: (e[4] * x + e[5] * y + e[6] * z) * i2, z: (e[8] * x + e[9] * y + e[10] * z) * i2 }; // onde a mão vai se este tiro derrubar
    const wx = (e[0] * x + e[1] * y + e[2] * z) * i2 + REST_X[bone], wy = (e[4] * x + e[5] * y + e[6] * z) * i2 + REST_Y[bone], wz = (e[8] * x + e[9] * y + e[10] * z) * i2, now = performance.now();
    for (let i = 0; i < this.hurt; i++) { const w = this.wounds[i]; if (Math.hypot(w.x - wx, w.y - wy, w.z - wz) < 0.05) { w.r = Math.min(0.24, Math.hypot(w.r, size)); this.bleed(now); return; } }
    let w = this.wounds[this.hurt]; if (w) this.hurt++; else w = this.wounds.reduce((a, b) => (b.r < a.r ? b : a));
    w.x = wx; w.y = wy; w.z = wz; w.r = size; w.born = now; this.bleed(now);
  }
  /** Leva as feridas ao shader: abrem depressa e a mancha segue crescendo por uns segundos. */
  bleed(now = performance.now()) {
    let young = false;
    for (let i = 0; i < WOUNDS; i++) {
      const w = this.wounds[i], e = this.blood[i >> 2].matrixWorld.elements, o = (i & 3) * 4, on = i < this.hurt, age = Math.max(0, now - w.born) / 1000;
      e[o] = w.x; e[o + 1] = w.y; e[o + 2] = w.z; e[o + 3] = on ? w.r * (0.45 + 0.55 * Math.min(1, age / 0.18)) * (1 + 0.45 * Math.min(1, age / 7)) : 0;
      if (on && age < 7) young = true;
    }
    this.bleeding = young;
  }
  clean() { this.hurt = 0; this.bleed(0); }
  /** Câmera da morte: as feridas que `o` já tinha naquele instante (ms do relógio da página). */
  copyBlood(o, at) {
    this.hurt = 0; for (let i = 0; i < o.hurt; i++) if (o.wounds[i].born <= at) Object.assign(this.wounds[this.hurt++], o.wounds[i]);
    this.bleed(at);
  }

  /** Encaixa tudo no lugar, sem transição (nascimento). */
  reset(drive) {
    this.clean(); this.legYaw = this.course = this.heading = 0; this.backing = false;
    for (const s of [this.crouch, this.dip, this.fx, this.fz, this.fy, this.hx, this.hz, this.lean, this.turn, this.acc, this.ready, this.blind]) { s.x = 0; s.v = 0; }
    this.slope = 0; this.speed = 0; this.phase = 0; this.air = this.sky = this.hang = this.skyT = this.low = this.crawl = this.flat = 0; this.tail = { x: 0, y: 0, z: 0, nx: 0, nz: 0 }; this.lie = 0.25; this.gx = this.gz = 0; this.mark = this.grip = null; this.moving = false; this.dead = false; this.deadT = 0; this.fallTime = 0.72; this.swayT = 0; this.scale = 1; this.drop = 0; this.breath = Math.random() * 6;
    if (this.xray) this.xray.visible = this.seeThrough;
    this.outline.visible = this.lined; this.eye?.shut();
    this.hold.set(HOLD[this.kind].blend);
    this.wasGround = true; this.vy = 0; this.lastSpeed = 0; this.move = 0; this.fallSide = 0; this.fallDir.set(0, 0, 0);
    if (!drive) return;
    this.visY = this.lastVis = drive.position.y; this.lastX = drive.position.x; this.lastZ = drive.position.z; this.lastYaw = drive.yaw;
    for (const f of this.feet) { this.home(f, drive, 0, 0, 0); f.swing = false; f.armed = true; f.pitch = f.tip.x = f.tip.v = 0; f.lift = 0; f.nx = f.nz = 0; f.x = f.tx; f.z = f.tz; f.y = drive.position.y; f.yaw = f.tyaw; this.probe(f, drive); }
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
    if (part === 'leg' || part === 'thigh') this.dip.v = Math.max(this.dip.v - 2.2 * p, -4);
  }
  /** Tranco grande de explosão que não matou: dobra o tronco e os joelhos. k = força 0..1. */
  blast(dx, dz, yaw, k) {
    this.flinch('torso', dx, dz, yaw, 1);
    const c = Math.cos(yaw), s = Math.sin(yaw), lx = c * dx - s * dz, lz = s * dx + c * dz, p = lerp(0.55, 1, k);
    this.fx.v = clamp(this.fx.v + lz * 6 * p, -10, 10); this.fz.v = clamp(this.fz.v - lx * 6 * p, -10, 10); this.fy.v = clamp(this.fy.v + (lx > 0 ? 4 : -4) * p, -8, 8);
    this.hx.v = clamp(this.hx.v + lz * 4 * p, -11, 11); this.dip.v = Math.max(this.dip.v - 3 * p, -4.5);
  }
  /** fallTime: tempo até o corpo bater no chão (explosão derruba mais rápido). */
  die(dx, dz, yaw, fallTime = 0.72) {
    this.fallTime = fallTime; if (this.xray) this.xray.visible = false; this.outline.visible = false;
    const c = Math.cos(yaw), s = Math.sin(yaw), l = Math.hypot(dx, dz) || 1;
    this.fallDir.set((c * dx - s * dz) / l, 0, (s * dx + c * dz) / l);
    this.dead = true; this.deadT = 0; this.fallSide = this.fallDir.x >= 0 ? 1 : -1;
  }

  update(dt, drive) {
    const k = (r) => 1 - Math.exp(-r * dt), pos = drive.position, yaw = drive.yaw, vel = drive.velocity, live = !this.dead;
    if (this.bleeding) this.bleed();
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
    spring(this.blind, live ? drive.blind || 0 : 0, (drive.blind || 0) > this.blind.x ? 13 : 7, dt);
    const bl = clamp(this.blind.x, 0, 1); // ofuscado: encolhe, abaixa o rifle e cobre os olhos com o antebraço
    this.swayT += dt * bl;
    const reel = Math.sin(this.swayT * 2.1) * bl;
    // mira da IA: rifle no ombro apontado para onde ela olha (pitch), tronco e cabeça acompanham; parado no treino é sempre 0
    spring(this.ready, live ? (drive.aim || 0) * (1 - bl) : 0, 11, dt);
    this.flat += ((live && drive.prone ? 1 : 0) - this.flat) * k(9); const pr = this.flat < 0.004 ? (this.flat = 0) : this.flat; // deitado (Battle Royale)
    const ar = Math.max(clamp(this.ready.x, 0, 1), pr * (1 - bl)), hd = (this.lefty = !!drive.lefty) ? -1 : 1, trig = this.lefty ? 0 : 1, /* canhoto: gatilho na mão esquerda e pose do tronco espelhada */ ap = live ? drive.pitch || 0 : 0, ahead = hs < 0.3 ? 1 : clamp(-(vel.x * sy + vel.z * cy) / hs, -0.4, 1);

    // ----- passos: pé apoiado fica travado no mundo, então nunca patina -----
    const wasMoving = this.moving;
    this.moving = live && grounded && hs > (wasMoving ? 0.22 : 0.4);
    this.slope += (Math.min(0.4, Math.max(Math.hypot(this.feet[0].nx, this.feet[0].nz), Math.hypot(this.feet[1].nx, this.feet[1].nz))) - this.slope) * k(8); // rampa: passos mais curtos
    const cycle = (0.52 + 0.39 * speed - 0.12 * cr) * (1 - 0.75 * this.slope), duty = Math.min(lerp(0.62, 0.36, run), lerp(0.76 - 0.03 * run, 0.6, cr) / cycle);
    if (this.moving && !wasMoving && mv < 0.25) this.phase = duty + (this.feet[0].z * cy + this.feet[0].x * sy > this.feet[1].z * cy + this.feet[1].x * sy ? 0 : 0.5);
    const dph = this.moving ? speed * dt / cycle : 0;
    this.phase = (this.phase + dph) % 1;
    const ph = this.phase, inv = 1 / (hs || 1);
    // De lado ou em diagonal, quadril e pernas viram para onde o corpo anda e o tronco segue mirando; de costas, os passos vão para trás.
    if (hs > 0.4) {
      const a = Math.atan2(sy * vel.z - cy * vel.x, -(sy * vel.x + cy * vel.z)), m = Math.abs(a);
      // Inverteu de lado (A, D, A): as pernas ficam viradas para onde já estavam e só o passo troca de sentido, sem o quadril chicotear.
      if (a * this.heading < 0 && m > 1.45 && m < 1.7 && Math.abs(this.heading) > 1.3) this.backing = !this.backing; else this.backing = m > (this.backing ? 1.45 : 1.95);
      this.heading = a;
      this.course = clamp(this.backing ? wrap(a + Math.PI) : a, -1.35, 1.35);
    }
    this.legYaw += ((live ? this.course * mv : 0) - this.legYaw) * k(11);
    const legs = this.legYaw, hips = legs * 0.62, cl = Math.cos(yaw + legs), sl = Math.sin(yaw + legs), ch = Math.cos(hips), sh = Math.sin(hips);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = this.feet[1 - i];
      if (!f.swing || !live) f.lift *= Math.exp(-18 * dt);
      if (!live) { f.swing = false; continue; }
      if (!grounded) { // no ar o apoio acompanha o corpo; ao pousar, trava onde estiver
        this.home(f, drive, 0, 0, legs);
        const q = k(9);
        f.x += pos.x - this.lastX; f.z += pos.z - this.lastZ; f.y += this.visY - this.lastVis;
        f.x += (f.tx - f.x) * q; f.z += (f.tz - f.z) * q; f.y += (this.visY - f.y) * q; f.yaw += wrap(f.tyaw - f.yaw) * q; f.nx -= f.nx * q; f.nz -= f.nz * q;
        f.swing = false; f.armed = true; f.landed = false;
        continue;
      }
      if (f.landed === false) { f.landed = true; this.probe(f, drive); }
      if (Math.abs(f.x - pos.x) + Math.abs(f.z - pos.z) > 4) { this.home(f, drive, 0, 0, legs); f.x = f.tx; f.z = f.tz; f.yaw = f.tyaw; f.swing = false; f.lift = 0; this.probe(f, drive); } // o corpo foi posto em outro lugar
      const fr = (ph + i * 0.5) % 1;
      if (fr < duty) f.armed = true;
      if (!f.swing) {
        this.home(f, drive, 0, 0, legs);
        const err = Math.hypot(f.x - f.tx, f.z - f.tz), twist = Math.abs(wrap(f.yaw - f.tyaw));
        const step = this.moving ? fr >= duty && f.armed : !o.swing && (err > 0.075 || twist > 0.4) && err >= Math.hypot(o.x - (o.tx ?? o.x), o.z - (o.tz ?? o.z)) - 0.05;
        if (step || err > 0.62) {
          f.swing = true; f.armed = false; f.s = 0; f.sx = f.x; f.sy = f.y; f.sz = f.z; f.syaw = f.yaw;
        }
      }
      if (f.swing) {
        const rate = Math.max(this.moving ? speed / cycle / (1 - duty) : 0, 3.1);
        const was = f.s, e0 = was * was * (3 - 2 * was); f.s = Math.min(1, f.s + rate * dt);
        const left = (1 - f.s) / rate, reach = this.moving ? duty * cycle * lerp(0.5, 0.42, run) : 0;
        this.home(f, drive, vel.x * (left + reach * inv), vel.z * (left + reach * inv), legs + clamp(this.turn.x * left, -0.6, 0.6));
        const e = f.s * f.s * (3 - 2 * f.s);
        // Anda a parte que falta do caminho: se o corpo inverte ou para no meio do passo, o pé muda de destino sem pular de lugar.
        const part = e0 < 1 ? (e - e0) / (1 - e0) : 1, dx = (f.tx - f.x) * part, dz = (f.tz - f.z) * part, far = Math.hypot(dx, dz), top = (4 + 2.6 * speed) * dt, cut = far > top ? top / far : 1;
        f.x += dx * cut; f.z += dz * cut; f.yaw += wrap(f.tyaw - f.yaw) * part;
        if (cut < 1 && f.s > 0.8 && dt > 0) f.s = Math.max(was, 0.8); // ainda longe: segue no ar até chegar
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
    let hipY = lerp(HIP_Y, 0.475, cr) - 0.02 * mv * (1 - run) - 0.055 * run - 0.05 * bl * (1 - cr) + gait * c2 * lerp(0.016, -0.034, run) + this.dip.x + br * 0.004 * (1 - mv);
    hipY += air * 0.02 - this.slope * 0.3 * mv * (1 - cr);
    hipY = Math.max(hipY, 0.33);
    P.set(-side * lerp(0.028, 0.016, run) * gait, hipY, cr * 0.05 - run * 0.02);
    const twist = -c1 * lerp(0.1, 0.2, run) * gait;
    const pitchBody = -(0.03 * mv + 0.2 * run * (drive.brain ? ahead * (1 - 0.6 * ar) : 1) + 0.08 * cr) - clamp(this.acc.x * 0.018, -0.16, 0.16) * (1 - air) + this.fx.x * 0.35;
    qe(Qp, pitchBody, twist, this.lean.x * 0.75 + side * 0.03 * gait + this.fz.x * 0.35); if (hips) Qp.premultiply(qe(q2, 0, hips, 0));

    // ----- pés no espaço do boneco -----
    let need = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], wx = f.x - pos.x, wz = f.z - pos.z;
      const lx = cy * wx - sy * wz, lz = sy * wx + cy * wz, ly = f.y - this.visY + f.lift;
      const fy = wrap(f.yaw - yaw), behind = sl * wx + cl * wz - P.z;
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
      T.set(f.side * 0.1, hipY - lerp(0.74, lead ? 0.51 : 0.64, ss(-0.9, 0.6, rise)), lead ? -0.2 : 0.13 + 0.05 * rise);
      f.ankle.copy(f.ground).lerp(T, air);
      const hx = P.x + f.side * HIP_X * ch, dxz = Math.hypot(f.ankle.x - hx, f.ankle.z - P.z + f.side * HIP_X * sh), hip = f.ankle.y + Math.sqrt(Math.max(0.05, LEG * LEG - dxz * dxz)) - (P.y - 0.02);
      if (!f.swing) need = Math.min(need, hip);
    }
    this.drop += (need - this.drop) * k(22);
    P.y += Math.max(this.drop, -0.24);

    // ----- queda -----
    let w = 0, tilt = 0, limp = 0, back = 0;
    if (this.dead) {
      this.deadT += dt;
      const u = clamp(this.deadT / this.fallTime, 0, 1), after = Math.max(0, this.deadT - this.fallTime);
      w = Math.pow(u, 1.9) * (1 + 0.0 * u); limp = ss(0, 0.55, this.deadT);
      const bounce = after > 0 ? Math.exp(-after * 7) * Math.abs(Math.sin(after * 11)) : 0;
      tilt = (Math.PI / 2) * w - bounce * 0.11;
      back = Math.max(0, this.fallDir.z); // caindo de costas (+Z): a mochila levanta o tronco
      const front = Math.max(0, -this.fallDir.z), lateral = Math.abs(this.fallDir.x);
      const lie = 0.15 + 0.115 * back + 0.055 * front + 0.09 * lateral * lateral;
      const buckle = Math.sin(Math.PI * clamp(this.deadT / 0.62, 0, 1)) * 0.13;
      P.x = lerp(P.x, this.fallDir.x * 0.53, w); P.z = lerp(P.z, this.fallDir.z * 0.53, w); P.y = lerp(P.y, lie, w) - buckle * (1 - w) + bounce * 0.05;
      tmp.set(this.fallDir.z, 0, -this.fallDir.x); // eixo = cima x direção da queda
      Qt.setFromAxisAngle(tmp, tilt);
      Qp.slerp(IDQ, limp); Qp.premultiply(Qt);
    } else Qt.identity();
    // Queda livre (drive.sky) e pendurado no paraquedas (drive.hang): deitado de barriga para baixo, ou em pé com as mãos nas cordas.
    this.sky += ((live ? drive.sky || 0 : 0) - this.sky) * k(9); this.hang += ((drive.hang || 0) - this.hang) * k(5);
    const sky = this.sky < 0.004 ? (this.sky = 0) : this.sky, hang = this.hang, gust = sky ? (this.skyT += dt) : 0;
    if (sky) {
      const side = clamp((vel.x * cy - vel.z * sy) * 0.03, -0.45, 0.45), flat = 1 - hang, dive = clamp((-vel.y - 34) / 22, 0, 1);
      qe(Qs, lerp(-1.38 - 0.42 * dive + 0.04 * Math.sin(gust * 3.1), -0.12 + 0.07 * Math.sin(gust * 1.7), hang), 0, -side * (0.5 + 0.5 * flat) + 0.05 * Math.sin(gust * 2.3));
      Qp.slerp(Qs, sky); P.lerp(tmp.set(0, drive.down ? 0.27 + Math.abs(Math.sin(gust * 2.6)) * 0.03 * Math.min(1, Math.hypot(vel.x, vel.z)) : 0.95, 0), sky); // drive.down: caído, se arrastando no chão
    }
    // Caído esperando ajuda (drive.down): se arrasta meio de lado, um braço e uma perna puxam e a outra mão aperta o ferimento.
    this.low += ((live && drive.down ? 1 : 0) - this.low) * k(7); const low = this.low < 0.004 ? (this.low = 0) : this.low; let grip = this.grip, ps = 0, cs = 0, pull = 0, up = 0;
    if (!drive.down && !low) this.grip = null; else if (!grip) grip = this.grip = gripOf(this.mark);
    if (low) {
      ps = grip.side; cs = -ps; this.gx += ((cy * (this.feet[0].nx + this.feet[1].nx) - sy * (this.feet[0].nz + this.feet[1].nz)) / 2 - this.gx) * k(8); this.gz += ((sy * (this.feet[0].nx + this.feet[1].nx) + cy * (this.feet[0].nz + this.feet[1].nz)) / 2 - this.gz) * k(8);
      const go = Math.min(speed, 3) * (vel.x * sy + vel.z * cy > 0.2 ? -1 : 1); this.crawl = (this.crawl + dt * go / 0.66 + 1) % 1;
      const c = this.crawl; if (c < 0.6) pull = c / 0.6; else { const u = (c - 0.6) / 0.4; pull = 1 - u * u * (3 - 2 * u); up = Math.sin(Math.PI * u); }
      const gn = Math.hypot(this.gx, this.gz); if (gn > 1e-4) Qg.setFromAxisAngle(tmp.set(this.gz / gn, 0, -this.gx / gn), Math.asin(Math.min(0.8, gn))); else Qg.identity();
      const heave = Math.sin(this.breath * 1.6), wag = Math.sin(TAU * c) * Math.min(1, speed);
      Qb.copy(Qg).multiply(qe(q1, -1.5, 0, 0)); Qs.copy(Qb).multiply(qe(q1, 0, cs * (0.72 + 0.03 * heave + 0.07 * wag), 0.09 * wag)); Qp.slerp(Qs, low); P.lerp(tmp.set(0, this.lie, 0.2), low);
    }
    // Deitado de bruços (drive.prone): a cabeça fica onde a câmera está, o corpo vai para trás acompanhando o chão, cotovelos apoiados; ao rastejar, uma perna puxa de cada vez.
    if (pr) {
      const t = this.tail, L = 1.15; t.x = pos.x + sy * L; t.z = pos.z + cy * L; this.probe(t, drive); const rise = clamp((t.y - pos.y) / L, -0.9, 0.9), nx = (cy * (this.feet[0].nx + t.nx) - sy * (this.feet[0].nz + t.nz)) / 2;
      this.gx += (nx - this.gx) * k(10); this.gz += (-rise / Math.sqrt(1 + rise * rise) - this.gz) * k(10);
      const go = Math.min(speed, 3) * (vel.x * sy + vel.z * cy > 0.2 ? -1 : 1); this.crawl = (this.crawl + dt * go / 1.05 + 1) % 1; const wag = Math.sin(TAU * this.crawl) * Math.min(1, speed * 1.5);
      const gn = Math.hypot(this.gx, this.gz); if (gn > 1e-4) Qg.setFromAxisAngle(tmp.set(this.gz / gn, 0, -this.gx / gn), Math.asin(Math.min(0.8, gn))); else Qg.identity();
      Qb.copy(Qg).multiply(qe(q1, -1.5, 0, 0)); Qs.copy(Qb).multiply(qe(q1, 0, 0.1 * wag, 0.1 * wag)); Qp.slerp(Qs, pr); const z = 0.5; P.lerp(tmp.set(0.02 * wag, this.lie - this.gz * z, z), pr);
    }
    const floor = (x, z) => -(this.gx * x + this.gz * z) / Math.sqrt(Math.max(0.36, 1 - this.gx * this.gx - this.gz * this.gz));
    this.pelvis.copy(P);

    // ----- tronco e cabeça -----
    C.set(0, WAIST, 0).applyQuaternion(Qp).add(P); C.y += br * 0.003 * (1 - w);
    const alive = 1 - limp;
    qe(q1, (-(0.02 + 0.07 * run + 0.4 * cr) + br * 0.014 + air * -0.12 + gait * c2 * 0.012 - bl * lerp(0.24, 0.06, cr)) * alive + this.fx.x * 0.8,
      (-0.2 * hd * aim - twist * 1.75 + reel * 0.07) * alive + this.fy.x * 0.6 + limp * 0.12 * (this.fallSide || 1), (this.lean.x * 0.35 - side * 0.045 * gait + reel * 0.03) * alive + this.fz.x * 0.8);
    if (ar > 0 || ap) { qe(q2, ap * 0.42 * alive, 0.2 * hd * aim * ar * alive, 0); q1.premultiply(q2); }
    if (hips) q1.premultiply(qe(q2, 0, -hips * alive, 0));
    if (sky) q1.slerp(qe(q2, 0.2 * (1 - hang), 0, 0), sky); // peito arqueado contra o vento
    if (low) q1.slerp(qe(q2, 0.2 + 0.03 * Math.sin(this.breath * 1.6), 0, cs * 0.06 * Math.sin(TAU * this.crawl)), low); // peito um pouco acima do chão, apoiado no braço
    if (pr) q1.slerp(qe(q2, 0.42 + clamp(ap, -0.3, 0.6) * 0.4, 0, -0.08 * Math.sin(TAU * this.crawl) * Math.min(1, speed)), pr); // peito erguido nos cotovelos
    Qc.copy(Qp).multiply(q1);
    H.set(0, NECK, 0).applyQuaternion(Qc).add(C);
    qe(q1, -0.03 * run - 0.05 * cr - br * 0.008 + this.hx.x * 0.9 + this.fx.x * 0.4 - bl * 0.3, clamp(this.turn.x * 0.05, -0.28, 0.28) - bl * 0.2 + reel * 0.1 - c1 * 0.015 * gait, this.lean.x * 0.35 + this.hz.x * 0.9 + this.fz.x * 0.4);
    if (ap || ar > 0) { qe(q2, ap * 0.85 - 0.06 * ar, 0, -0.12 * hd * ar); q1.premultiply(q2); }
    Qh.copy(q1);
    if (sky) Qh.slerp(qe(q2, lerp(-0.5, -0.3, hang), 0, 0), sky);
    if (low) Qh.slerp(qe(q2, -0.4 + 0.1 * Math.sin(this.breath * 0.9), cs * 0.12, cs * -0.22).premultiply(Qg), low); // olha para a frente, com a cabeça pesada
    if (pr) Qh.slerp(qe(q2, ap * 0.85, 0, -0.05), pr);
    if (limp > 0) { // cabeça mole acompanha o tronco
      const f = this.fallDir;
      qe(q2, 0.12 * f.z + 0.2 * Math.max(0, -f.z), 0.45 * (this.fallSide || 1) * Math.abs(f.z), -0.12 * f.x);
      q2.premultiply(Qc); Qh.slerp(q2, limp);
    }

    // ----- arma nas mãos, presa ao tronco. hold: 0-2 mira, 3-5 descanso, 6 giro, 7-9 mão de apoio, 10 mão solta, 11-13 ponto dela -----
    const swing = c1 * gait, hold = this.hold, goal = HOLD[this.kind].blend, hk = k(16);
    for (let i = 0; i < 14; i++) hold[i] += (goal[i] - hold[i]) * hk;
    rp.set(lerp(0.1, 0.09, run) + swing * lerp(0.008, 0.035, run), lerp(lerp(0.225, 0.17, run), 0.29, cr * aim) + gait * Math.cos(2 * TAU * (ph - duty / 2) - 0.7) * lerp(0.008, -0.018, run) + br * 0.004 + this.air * 0.05, lerp(-0.25, -0.24, run) + this.acc.x * 0.002);
    rp.x += hold[3]; rp.y += hold[4]; rp.z += hold[5];
    rp.x += bl * 0.05; rp.y -= bl * 0.05; rp.z += bl * 0.03; rp.x *= hd;
    qe(q1, lerp(lerp(-0.3, 0.26, run), 0.1, cr * aim) + br * 0.012 + air * 0.15 - this.fx.x * 0.4 - bl * 0.38, hd * (lerp(lerp(0.52, 0.95, run), 0.3, cr * aim) * hold[6] + swing * lerp(0.03, 0.14, run)), hd * (lerp(-0.12, -0.3, run) + swing * 0.05));
    rp.applyQuaternion(Qc).add(C);
    Qr.copy(Qc).multiply(q1);
    if (ar > 0 && !this.dead) { // no ombro (direito; esquerdo se canhoto), mira logo abaixo dos olhos
      qe(q2, ap, 0, 0); tmp.set(hold[0] * hd, hold[1] - 0.02 * cr, hold[2]).applyQuaternion(q2).add(H); tmp.y += this.fx.x * 0.05;
      rp.lerp(tmp, ar); Qr.slerp(q2, ar);
    }
    if (this.jab > 0 && !this.dead) { this.jab = Math.max(0, this.jab - dt / 0.42); tmp.set(-0.12 * hd, 0.26, -0.34).applyQuaternion(qe(q2, ap, 0, 0)); rp.addScaledVector(tmp, Math.sin(Math.PI * Math.min(1, (1 - this.jab) * 1.25))); } // soco ou facada: a mão direita vai à frente do rosto
    if (this.dead) { // o rifle escapa e cai ao lado
      const u = clamp((this.deadT - 0.04) / 0.6, 0, 1), g = u * u, f = this.fallDir, sd = this.fallSide || 1;
      tmp.set(f.x * 0.75 + -f.z * 0.42 * sd, HOLD[this.kind].lie ?? 0.034, f.z * 0.75 + f.x * 0.42 * sd);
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
      const helps = i !== trig; // a mão de apoio
      if (!helps) T.fromArray(TRIGGER_HAND); else T.set(hold[7] * hd, hold[8], hold[9]);
      if (!this.dead) {
        T.applyQuaternion(Qr).add(rp);
        if (helps && hold[10] > 0.001) { gripL.set(hold[11] * hd, hold[12], hold[13]).applyQuaternion(Qc).add(C); T.lerp(gripL, hold[10]); } // faca, granada, C4: a de apoio fica solta à frente do peito
        if (helps && bl > 0) { // mão de apoio solta o rifle e sobe por fora até a frente dos olhos
          gripL.set(0.05 * hd, 0.215, -0.19 - 0.1 * Math.sin(Math.PI * bl)).applyQuaternion(Qh).add(H);
          T.lerp(gripL, bl);
        }
        if (sky) { const w1 = Math.sin(gust * 9 + i * 2) * 0.018 * (1 - hang); gripL.set(sd * lerp(0.56, 0.25, hang), lerp(0.6, 0.93, hang) + w1, lerp(0.13, -0.06, hang) + w1).applyQuaternion(Qc).add(C); T.lerp(gripL, sky); }
        if (low && sd === cs) { const z = A.z - 0.44 + 0.38 * pull, x = A.x + cs * 0.12; gripL.set(x, floor(x, z) + 0.055 + 0.1 * up, z); T.lerp(gripL, low); }
      }
      else {
        // ponto que a mão segurava, no tronco -> braço solto
        qe(q1, -0.3, 0.52 * hd, -0.12 * hd); T.applyQuaternion(q1); T.x += 0.1 * hd; T.y += 0.225; T.z -= 0.25;
        const f = this.fallDir, fl = Math.sin(Math.PI * clamp(this.deadT / 0.75, 0, 1));
        gripL.set(sd * (0.63 - 0.23 * Math.abs(f.x)), lerp(0.2, i ? 0.72 : 0.13, Math.abs(f.z)) + fl * 0.18, -f.z * -0.1 - 0.05 - 0.12 * Math.abs(f.x) - fl * 0.12);
        const lat = f.x * f.x, upper = sd !== (this.fallSide || 1); // de lado: o braço de cima tomba para a frente, o de baixo fica esticado
        if (upper) tmp.set(-sd * 0.12, 0.2, -0.4); else tmp.set(sd * 0.25, 0.72, -0.24);
        gripL.lerp(tmp, lat * ss(0.1, 0.65, this.deadT));
        T.lerp(gripL, ss(0, 0.5, this.deadT)).applyQuaternion(Qc).add(C);
        T.y = Math.max(T.y, 0.06); // mão nunca entra no chão
      }
      pole.set(sd * lerp(0.75, 0.95, run), -0.9, 0.55).applyQuaternion(Qc);
      if (helps && bl > 0) { tmp.set(-1.1 * hd, 0.25, -0.75).applyQuaternion(Qc); pole.lerp(tmp, bl); } // cotovelo para fora: o antebraço cruza o rosto
      if (sky) pole.lerp(tmp.set(sd, lerp(-0.5, 0, hang), lerp(0.1, -0.3, hang)).applyQuaternion(Qc), sky);
      if (low) pole.lerp(tmp.set(sd, 0.35, 0.5), low);
      if (pr) pole.lerp(tmp.set(sd * 0.7, -1, 0.1), pr);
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
      right.applyQuaternion(qe(q2, 0, hips + (fy - hips) * 0.6 + kneeOut, 0));
      if (this.dead) {
        const lz = this.fallDir;
        const lat = lz.x * lz.x, bk = Math.max(0, lz.z);
        gripL.set(sd * 0.13, lerp(-0.82, -0.72, lat) + (i ? 0.12 * bk : 0), -lat * (i ? 0.2 : 0.04)).applyQuaternion(Qt).add(P);
        gripL.y = lerp(0.1 + 0.05 * Math.max(0, -lz.z), Math.max(0.1 + (gripL.y - 0.1) * 0.4, 0.1), lat);
        T.lerp(gripL, ss(0.05, 1, w)); T.y = Math.max(T.y, ANKLE + 0.13 * Math.max(0, -lz.z) * Math.sin(Math.PI * w));
        tmp.set(1, 0, 0).applyQuaternion(Qt); right.lerp(tmp, w);
        q1.copy(Qt).multiply(qe(q2, -0.35 - 0.95 * Math.max(0, -lz.z), -sd * 0.3 * Math.abs(lz.z), 0)); Qf.slerp(q1, w);
      }
      if (sky) {
        const w1 = Math.sin(gust * 7.3 + i * 2.4) * 0.02 * (1 - hang) + Math.sin(gust * 1.7 + i * 0.7) * 0.05 * hang;
        gripL.set(sd * lerp(0.31, 0.1, hang), lerp(-0.63, -0.8, hang), lerp(0.3, 0.1 + i * 0.07, hang) + w1).applyQuaternion(Qp).add(P); T.lerp(gripL, sky);
        right.lerp(tmp.set(1, sd * 0.28 * (1 - hang), 0).applyQuaternion(Qp), sky).normalize(); q1.copy(Qp).multiply(qe(q2, lerp(-1.75, -0.6, hang), -sd * 0.25, 0)); Qf.slerp(q1, sky);
      }
      if (low) {
        const bad = grip.leg === sd, push = grip.leg ? !bad : sd === ps, z = P.z + (bad ? 0.5 : push ? 0.46 + 0.36 * pull : 0.8), x = sd * (bad ? 0.26 : push ? 0.3 - 0.1 * pull : 0.13);
        gripL.set(x, floor(x, z) + 0.085 + (push ? 0.05 * up : 0), z); T.lerp(gripL, low); const o = bad ? 1.25 : push ? 1.2 : 0.35;
        right.lerp(tmp.set(Math.cos(o), 0, sd * Math.sin(o)).applyQuaternion(Qb), low).normalize(); q1.copy(Qb).multiply(qe(q2, -1.25, -sd * (push || bad ? 0.7 : 0.3), 0)); Qf.slerp(q1, low);
      }
      if (pr) {
        const c = (this.crawl + i * 0.5) % 1, go = Math.min(1, speed * 1.4), pull = go * (c < 0.5 ? c * 2 : 2 - c * 2), z = P.z + 0.835 - 0.3 * pull, x = sd * (0.17 + 0.16 * pull), o = 0.4 + 0.75 * pull;
        gripL.set(x, floor(x, z) + 0.085, z); T.lerp(gripL, pr); right.lerp(tmp.set(Math.cos(o), 0, sd * Math.sin(o)).applyQuaternion(Qb), pr).normalize(); q1.copy(Qb).multiply(qe(q2, -1.45, -sd * 0.5, 0)); Qf.slerp(q1, pr);
      }
      solveLeg(M[7 + i * 3].matrix, M[8 + i * 3].matrix, hipP, T, right);
      M[9 + i * 3].matrix.compose(T, Qf, ONE);
    }
    if (low) { // a mão no ferimento vai por último: ele pode estar na perna, que já está no lugar
      const i = ps > 0 ? 1 : 0; A.set(ps * SHOULDER_X, SHOULDER_Y, 0).applyQuaternion(Qc).add(C); T.set(grip.x, grip.y, grip.z).applyMatrix4(M[grip.bone].matrix);
      T.y = Math.max(T.y, floor(T.x, T.z) + 0.06); gripL.setFromMatrixPosition(M[4 + i * 2].matrix).addScaledVector(tmp.setFromMatrixColumn(M[4 + i * 2].matrix, 1), -FOREARM); T.lerp(gripL, 1 - low);
      pole.set(ps, 0.9, 0.35); solveArm(M[3 + i * 2].matrix, M[4 + i * 2].matrix, A, T, pole);
      let under = 1; for (let b = 0; b < 2; b++) { const m = M[b].matrix.elements, p = shared.hit[b].support; for (let j = 0; j < p.length; j += 3) { const x = m[0] * p[j] + m[4] * p[j + 1] + m[8] * p[j + 2] + m[12], y = m[1] * p[j] + m[5] * p[j + 1] + m[9] * p[j + 2] + m[13], z = m[2] * p[j] + m[6] * p[j + 1] + m[10] * p[j + 2] + m[14]; under = Math.min(under, y - floor(x, z)); } }
      if (low > 0.6) this.lie = clamp(this.lie - under * k(14), 0.12, 0.45); // o tronco encosta no chão, sem entrar nele
    }
    if (pr > 0.6) { // o tronco encosta no chão, sem entrar nele
      let under = 1; for (let b = 0; b < 2; b++) { const m = M[b].matrix.elements, p = shared.hit[b].support; for (let j = 0; j < p.length; j += 3) { const x = m[0] * p[j] + m[4] * p[j + 1] + m[8] * p[j + 2] + m[12], y = m[1] * p[j] + m[5] * p[j + 1] + m[9] * p[j + 2] + m[13], z = m[2] * p[j] + m[6] * p[j + 1] + m[10] * p[j + 2] + m[14]; under = Math.min(under, y - floor(x, z)); } }
      this.lie = clamp(this.lie - under * k(14), 0.1, 0.4);
    }
    if (this.dead) { // nada do corpo entra no chão: sobe o que faltar
      let low = 0;
      for (let b = 0; b < 13; b++) { const m = M[b].matrix.elements, p = shared.hit[b].support; for (let i = 0; i < p.length; i += 3) low = Math.min(low, m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13]); }
      for (let b = 0; b < 13; b++) M[b].matrix.elements[13] -= low;
    }

    // Olho na luneta (drive.scope): só enfeite, preso à cabeça e fora da hitbox.
    if (live && drive.scope && bl < 0.5 && !low && !sky) (this.eye ??= createEye(M[2], this.team)).open(hd);
    this.eye?.update(dt, live && !!drive.scope && bl < 0.5 && !low && !sky);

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
      for (let i = 0; i < n; i += 9) { // Möller–Trumbore; face de costas não conta, como no desenho
        const e1x = t[i + 3], e1y = t[i + 4], e1z = t[i + 5], e2x = t[i + 6], e2y = t[i + 7], e2z = t[i + 8];
        const px = ry * e2z - rz * e2y, py = rz * e2x - rx * e2z, pz = rx * e2y - ry * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det < 1e-14) continue;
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
