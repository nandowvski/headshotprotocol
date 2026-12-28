// Ferramentas da primeira pessoa: peças com cor por vértice, contorno, curvas de animação e molas.
//
// MODELAGEM (só na montagem; aqui pode alocar)
//   box(l,a,p, cor, pos, rot)         caixa: largura X, altura Y, comprimento Z
//   cyl(r1,r2,comp, cor, pos, rot, n) cilindro deitado no eixo Z; r1 = raio da ponta (-Z), r2 = raio de trás
//   prism([[f,y],...], larg, cor, pos, rot, chanfro)  perfil lateral extrudado em X; f = metros PARA A FRENTE (-Z)
//   piece(geo, cor, pos, rot, esc)    qualquer BufferGeometry do three
//   mesh([peças], { ink })            junta tudo num Mesh só (1 desenho + 1 do contorno). ink = espessura relativa, 0 desliga
//   point(x,y,z)                      Object3D vazio (boca do cano, ejeção, mira)
// ANIMAÇÃO (sem alocar)
//   clamp01 lerp smooth(a,b,x) bump(a,b,x) cycle(idade,ida,volta)
//   key(linhas, t, canal)             curva suave por pontos: linhas = [[t, c1, c2, ...], ...]
//   place(obj, linhas, t)             linhas = [[t, px,py,pz, rx,ry,rz], ...]
//   setPose(obj, [px,py,pz,rx,ry,rz])
//   attach(mao, peca, [px,py,pz,rx,ry,rz], w)  leva a mão até a peça (0..1) e a mantém presa nela
//   class Spring(omega)               mola criticamente amortecida, solução exata (igual em qualquer fps)
import * as THREE from 'three';
import { toon, PALETTE } from '../look.js';

// Materiais só da arma: nunca use estes no cenário (luzes diferentes forçariam troca de shader).
export const viewMaterial = toon(0xffffff, { unique: true, vertexColors: true });
export function makeInk() { // contorno com espessura constante na tela
  const m = new THREE.MeshBasicMaterial({ color: PALETTE.ink, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>',
      `float inkDepth = clamp(-(modelViewMatrix * vec4(position, 1.0)).z, 0.12, 1.2);
       vec3 transformed = position + normal * (0.0034 * inkDepth);`);
  };
  m.customProgramCacheKey = () => 'viewInk';
  return m;
}
export const viewInk = makeInk();

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

/** Assa posição, cor e a normal do contorno (média das faces que dividem o canto, para o casco não abrir fresta). */
export function piece(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(_m.compose(_p.set(...pos), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])), _s.set(...scale)));
  const P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const groups = new Map(), ids = new Array(n);
  for (let i = 0; i < n; i++) {
    const id = `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`;
    ids[i] = id;
    let list = groups.get(id);
    if (!list) groups.set(id, list = []);
    const x = N.getX(i), y = N.getY(i), z = N.getZ(i);
    if (!list.some((v) => v[0] * x + v[1] * y + v[2] * z > 0.98)) list.push([x, y, z]);
  }
  const ink = new Float32Array(n * 3), col = new Float32Array(n * 3);
  _c.set(color);
  for (const list of groups.values()) {
    let x = 0, y = 0, z = 0;
    for (const v of list) { x += v[0]; y += v[1]; z += v[2]; }
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    let d = 1;
    for (const v of list) d = Math.min(d, v[0] * x + v[1] * y + v[2] * z);
    const k = Math.min(1.7, 1 / Math.max(d, 0.3));
    list.out = [x * k, y * k, z * k];
  }
  for (let i = 0; i < n; i++) { ink.set(groups.get(ids[i]).out, i * 3); col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  return { position: P.array, normal: N.array, ink, color: col, count: n };
}
export const box = (w, h, d, color, pos, rot) => piece(new THREE.BoxGeometry(w, h, d), color, pos, rot);
export function cyl(r1, r2, len, color, pos, rot, seg = 8) {
  const g = new THREE.CylinderGeometry(r1, r2, len, seg);
  g.rotateX(-Math.PI / 2); // topo vira -Z (frente)
  return piece(g, color, pos, rot);
}
export function prism(points, width, color, pos, rot, bevel = 0.003) {
  const shape = new THREE.Shape(points.map(([f, y]) => new THREE.Vector2(f, y)));
  const b = Math.min(bevel, width * 0.4);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * b, steps: 1, curveSegments: 4, bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 });
  g.translate(0, 0, -(width - 2 * b) / 2);
  g.rotateY(Math.PI / 2); // f -> -Z
  return piece(g, color, pos, rot);
}
export function mergePieces(pieces) {
  let n = 0;
  for (const p of pieces) n += p.count;
  const arrays = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), ink: new Float32Array(n * 3) };
  let o = 0;
  for (const p of pieces) { for (const k in arrays) arrays[k].set(p[k], o); o += p.count * 3; }
  const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(arrays.position, 3);
  g.setAttribute('position', pos);
  g.setAttribute('normal', new THREE.BufferAttribute(arrays.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(arrays.color, 3));
  g.computeBoundingSphere();
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', pos);
  hull.setAttribute('normal', new THREE.BufferAttribute(arrays.ink, 3));
  hull.boundingSphere = g.boundingSphere;
  return { geometry: g, hull };
}
export function mesh(pieces, { ink = 1 } = {}) {
  const { geometry, hull } = mergePieces(pieces);
  const m = new THREE.Mesh(geometry, viewMaterial);
  if (ink) {
    if (ink !== 1) { const a = hull.attributes.normal.array; for (let i = 0; i < a.length; i++) a[i] *= ink; }
    const o = new THREE.Mesh(hull, viewInk);
    o.name = 'outline';
    m.add(o);
  }
  return m;
}
export function point(x, y, z) { const o = new THREE.Object3D(); o.position.set(x, y, z); return o; }

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 0 -> 1 -> 0 suave entre a e b. */
export const bump = (a, b, x) => { const t = clamp01((x - a) / (b - a)); const s = 4 * t * (1 - t); return s * s * (3 - 2 * s); };
/** Vai e volta rápido de uma peça depois do tiro: 0 -> 1 em `go`, volta em `back` (s). */
export const cycle = (age, go = 0.02, back = 0.045) => (age < 0 || age >= go + back ? 0 : age < go ? smooth(0, go, age) : 1 - smooth(go, go + back, age));

function slope(rows, i, c) { // tangente monotônica: não passa do ponto nem para em cada chave
  if (i <= 0 || i >= rows.length - 1) return 0;
  const a = rows[i - 1], b = rows[i], d = rows[i + 1];
  const s0 = (b[c] - a[c]) / (b[0] - a[0]), s1 = (d[c] - b[c]) / (d[0] - b[0]);
  return s0 * s1 <= 0 ? 0 : 2 * s0 * s1 / (s0 + s1);
}
export function key(rows, t, c = 1) {
  const n = rows.length;
  if (t <= rows[0][0]) return rows[0][c];
  if (t >= rows[n - 1][0]) return rows[n - 1][c];
  let i = 0;
  while (t >= rows[i + 1][0]) i++;
  const a = rows[i], b = rows[i + 1], h = b[0] - a[0], u = (t - a[0]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * slope(rows, i, c) + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * slope(rows, i + 1, c);
}
export function place(o, rows, t) {
  o.position.set(key(rows, t, 1), key(rows, t, 2), key(rows, t, 3));
  o.rotation.set(key(rows, t, 4), key(rows, t, 5), key(rows, t, 6));
}
export function setPose(o, a) { o.position.set(a[0], a[1], a[2]); o.rotation.set(a[3], a[4], a[5]); }

const _hq = new THREE.Quaternion(), _hp = new THREE.Vector3();
/** Mistura a pose atual da mão com "presa à peça" (mesmo pai para as duas). */
export function attach(hand, part, grip, w) {
  if (w <= 0) return;
  _hq.setFromEuler(_e.set(grip[3], grip[4], grip[5])).premultiply(part.quaternion);
  _hp.set(grip[0], grip[1], grip[2]).applyQuaternion(part.quaternion).add(part.position);
  hand.position.lerp(_hp, w);
  hand.quaternion.slerp(_hq, w);
}

export class Spring {
  constructor(omega) { this.omega = omega; this.x = 0; this.v = 0; }
  update(target, dt) {
    const w = this.omega, d = this.x - target, e = Math.exp(-w * dt), c = (this.v + w * d) * dt;
    this.x = target + (d + c) * e;
    this.v = (this.v - w * c) * e;
    return this.x;
  }
  /** Impulso que leva a mola até um pico de `peak` antes de voltar. */
  kick(peak) { this.v += peak * Math.E * this.omega; }
  reset(x = 0) { this.x = x; this.v = 0; }
}
