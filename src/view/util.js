// Ferramentas da primeira pessoa: peças com cor e acabamento por vértice, material único, curvas de animação e molas.
//
// MODELAGEM (só na montagem; aqui pode alocar)
//   box(l,a,p, cor, pos, rot, acab)         caixa: largura X, altura Y, comprimento Z
//   cyl(r1,r2,comp, cor, pos, rot, n, acab) cilindro deitado no eixo Z; r1 = raio da ponta (-Z), r2 = raio de trás
//   prism([[f,y],...], larg, cor, pos, rot, chanfro, acab)  perfil lateral extrudado em X; f = metros PARA A FRENTE (-Z)
//   turn([[f,r],...], cor, pos, rot, n, acab)  torneado no eixo Z com degraus vivos (cano, luneta); f crescente, sem tampas onde r = 0
//   loft([[x,y,z, rx,ry, q],...], cor, pos, rot, n, acab)  pele lisa por anéis no plano XY ao longo de Z; q = 1 elipse, 0.6 quase retângulo
//   beam([[x,y],...], f0, f1, cor, chanfro, acab)  seção transversal extrudada ao longo do cano, de f0 a f1
//   piece(geo, cor, pos, rot, esc, acab)    qualquer BufferGeometry do three
//   mesh([peças])                           junta tudo num Mesh só (1 desenho)
//   point(x,y,z)                            Object3D vazio (boca do cano, ejeção, mira)
//   acab (opcional): 'metal' oxidado | 'steel' aço | 'brass' | 'polymer' | 'wood' | 'cloth' | 'rubber' | 'glass' | 'paint'.
//   Sem ele, vale o acabamento da cor da PALETTE mais próxima. Chanfros (prism e ExtrudeGeometry) ganham desgaste claro sozinhos.
// ANIMAÇÃO (sem alocar)
//   clamp01 lerp smooth(a,b,x) bump(a,b,x) cycle(idade,ida,volta)
//   key(linhas, t, canal)             curva suave por pontos: linhas = [[t, c1, c2, ...], ...]
//   place(obj, linhas, t)             linhas = [[t, px,py,pz, rx,ry,rz], ...]
//   setPose(obj, [px,py,pz,rx,ry,rz])
//   attach(mao, peca, [px,py,pz,rx,ry,rz], w)  leva a mão até a peça (0..1) e a mantém presa nela
//   class Spring(omega)               mola criticamente amortecida, solução exata (igual em qualquer fps)
import * as THREE from 'three';
import { PALETTE } from '../look.js';

// Acabamento por vértice: [metal, aspereza, tipo de grão (0 liso, 1 madeira, 2 tecido), quanto o chanfro clareia, ganho da cor]
const FINISH = {
  metal: [0.6, 0.45, 0, 0.4, 1.9], steel: [0.92, 0.3, 0, 0.35, 1.1], brass: [0.95, 0.3, 0, 0.3, 1.15], polymer: [0, 0.55, 0, 0.25, 1.5], paint: [0.05, 0.5, 0, 0.3, 1],
  wood: [0, 0.42, 1, 0.25, 0.8], cloth: [0, 0.95, 2, 0.12, 0.78], rubber: [0, 0.8, 0, 0.12, 1.3], glass: [0.3, 0.06, 0, 0, 1],
};
const BY_COLOR = [
  ['gun', 'metal'], ['gunLight', 'metal'], ['metal', 'steel'], ['steel', 'steel'], ['brass', 'brass'], ['black', 'polymer'], ['wood', 'wood'], ['woodDark', 'wood'], ['rust', 'wood'],
  ['olive', 'paint'], ['tan', 'paint'], ['safety', 'paint'], ['white', 'paint'], ['sleeve', 'cloth'], ['glove', 'cloth'],
].map(([k, f]) => [new THREE.Color(PALETTE[k]), PALETTE[k], f]);
const _c = new THREE.Color();
function finishOf(color) {
  let best = 'metal', d = Infinity;
  _c.set(color);
  for (const [c, hex, f] of BY_COLOR) {
    if (hex === color) return f;
    const e = (c.r - _c.r) ** 2 + (c.g - _c.g) ** 2 + (c.b - _c.b) ** 2;
    if (e < d) { d = e; best = f; }
  }
  return best;
}

/** Material das armas e mãos. Nunca use no cenário (luzes diferentes forçariam troca de shader). */
export function makeViewMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; varying vec4 vFin; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = finish; vObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vFin; varying vec3 vObj;
      float vHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vNoise(vec3 p) {
        vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(vHash(i), vHash(i + vec3(1, 0, 0)), f.x), mix(vHash(i + vec3(0, 1, 0)), vHash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(vHash(i + vec3(0, 0, 1)), vHash(i + vec3(1, 0, 1)), f.x), mix(vHash(i + vec3(0, 1, 1)), vHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 vP = vObj + 7.0;
      float wood = step(0.5, vFin.z) * step(vFin.z, 1.5), cloth = step(1.5, vFin.z);
      float broad = vNoise(vP * vec3(120.0, 120.0, 55.0));
      float fine = vNoise(wood > 0.5 ? vP * vec3(420.0, 520.0, 16.0) : vP * 850.0);
      float veins = 0.5 + 0.5 * sin((vObj.y * 1.6 + vObj.x) * 520.0 + broad * 5.0 + vObj.z * 22.0);
      diffuseColor.rgb *= mix(0.9 + 0.12 * broad + 0.08 * fine, 0.6 + 0.3 * veins + 0.38 * fine, wood) * mix(1.0, 0.84 + 0.3 * fine, cloth);
      float wear = vFin.w * smoothstep(0.25, 0.7, broad * 0.75 + fine * 0.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.09, wear);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vFin.y + (broad - 0.5) * 0.16 - wear * 0.12, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.x;');
  };
  m.customProgramCacheKey = () => 'viewGun';
  return m;
}
export const viewMaterial = makeViewMaterial();

/** Ambiente mínimo para os reflexos (céu, horizonte claro, chão de areia, blocos escuros); o three o filtra uma vez no primeiro desenho. */
export function makeEnvironment() {
  const W = 256, H = 128, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  const zen = new THREE.Color(0x9fb4c6), hor = new THREE.Color(0xf2ece0), gnd = new THREE.Color(PALETTE.sand), dark = new THREE.Color(PALETTE.concreteDark);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const y = Math.sin(((j + 0.5) / H - 0.5) * Math.PI), a = i / W * Math.PI * 2;
    if (y > 0) _c.copy(hor).lerp(zen, Math.min(1, y * 1.5)).multiplyScalar(1.15); else _c.copy(hor).lerp(gnd, Math.min(1, -y * 9)).multiplyScalar(0.8 + 0.2 * y);
    const wall = 0.1 + 0.13 * Math.max(0, Math.sin(a * 3 + 0.7)) + 0.06 * Math.sin(a * 7);
    if (y > -0.04 && y < wall) _c.lerp(dark, 0.72);
    const box = Math.max(0, 1 - Math.abs(y - 0.72) * 5) * Math.max(0, Math.sin(a * 2 + 1)) * 2.6; // nuvens claras: brilho comprido no aço
    const o = (j * W + i) * 4;
    data[o] = half(_c.r + box); data[o + 1] = half(_c.g + box); data[o + 2] = half(_c.b + box); data[o + 3] = half(1);
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** Assa posição, normal, cor e acabamento de uma peça. */
export function piece(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], finish) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const N0 = geo.attributes.normal, ax = N0.getX(0), ay = N0.getY(0), az = N0.getZ(0); // na extrusão a primeira face é a tampa
  const n = g.attributes.position.count, col = new Float32Array(n * 3), fin = new Float32Array(n * 4);
  const f = FINISH[finish ?? finishOf(color)], bevel = geo.type === 'ExtrudeGeometry' && geo.parameters.options.bevelEnabled;
  _c.set(color).multiplyScalar(f[4]);
  for (let i = 0; i < n; i++) {
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    fin[i * 4] = f[0]; fin[i * 4 + 1] = f[1]; fin[i * 4 + 2] = f[2];
    if (bevel) { const d = Math.abs(N0.getX(i) * ax + N0.getY(i) * ay + N0.getZ(i) * az); if (d > 0.15 && d < 0.95) fin[i * 4 + 3] = f[3]; }
  }
  g.applyMatrix4(_m.compose(_p.set(...pos), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])), _s.set(...scale)));
  return { position: g.attributes.position.array, normal: g.attributes.normal.array, color: col, finish: fin, count: n };
}
export const box = (w, h, d, color, pos, rot, finish) => piece(new THREE.BoxGeometry(w, h, d), color, pos, rot, undefined, finish);
export function cyl(r1, r2, len, color, pos, rot, seg = 8, finish) {
  const g = new THREE.CylinderGeometry(r1, r2, len, seg);
  g.rotateX(-Math.PI / 2); // topo vira -Z (frente)
  return piece(g, color, pos, rot, undefined, finish);
}
export function prism(points, width, color, pos, rot, bevel = 0.003, finish) {
  const shape = new THREE.Shape(points.map(([f, y]) => new THREE.Vector2(f, y)));
  const b = Math.min(bevel, width * 0.4);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * b, steps: 1, curveSegments: 4, bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 });
  g.translate(0, 0, -(width - 2 * b) / 2);
  g.rotateY(Math.PI / 2); // f -> -Z
  return piece(g, color, pos, rot, undefined, finish);
}
export function beam(points, f0, f1, color, bevel = 0.002, finish) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: f1 - f0 - 2 * bevel, steps: 1, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1 });
  g.translate(0, 0, bevel - f1);
  return piece(g, color, undefined, undefined, undefined, finish);
}
export function turn(profile, color, pos, rot, seg = 10, finish) {
  const P = [], N = [];
  const put = (f, r, a, nr, nz) => { const c = Math.cos(a), s = Math.sin(a); P.push(c * r, s * r, -f); N.push(c * nr, s * nr, nz); };
  for (let k = 0; k + 1 < profile.length; k++) {
    const [f0, r0] = profile[k], [f1, r1] = profile[k + 1], l = Math.hypot(f1 - f0, r1 - r0) || 1, nr = (f1 - f0) / l, nz = (r1 - r0) / l;
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2;
      if (r0 > 0) { put(f0, r0, a, nr, nz); put(f1, r1, b, nr, nz); put(f0, r0, b, nr, nz); }
      if (r1 > 0) { put(f0, r0, a, nr, nz); put(f1, r1, a, nr, nz); put(f1, r1, b, nr, nz); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return piece(g, color, pos, rot, undefined, finish);
}
export function loft(rings, color, pos, rot, seg = 10, finish) {
  const P = [], I = [], n = rings.length;
  const sq = (v, q) => Math.sign(v) * Math.abs(v) ** q;
  for (const [x, y, z, rx, ry, q = 1] of rings) for (let i = 0; i < seg; i++) { const a = (i + 0.5) / seg * Math.PI * 2; P.push(x + sq(Math.cos(a), q) * rx, y + sq(Math.sin(a), q) * ry, z); }
  const flip = rings[n - 1][2] < rings[0][2];
  const tri = (a, b, c) => (flip ? I.push(a, c, b) : I.push(a, b, c));
  for (let k = 0; k + 1 < n; k++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, a = k * seg; tri(a + i, a + j, a + seg + j); tri(a + i, a + seg + j, a + seg + i); }
  for (let i = 1; i + 1 < seg; i++) { tri(0, i + 1, i); const a = (n - 1) * seg; tri(a, a + i, a + i + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return piece(g, color, pos, rot, undefined, finish);
}
const SIZES = { position: 3, normal: 3, color: 3, finish: 4 };
export function mergePieces(pieces) {
  let n = 0;
  for (const p of pieces) n += p.count;
  const g = new THREE.BufferGeometry();
  for (const k in SIZES) {
    const a = new Float32Array(n * SIZES[k]);
    let o = 0;
    for (const p of pieces) { a.set(p[k], o); o += p[k].length; }
    g.setAttribute(k, new THREE.BufferAttribute(a, SIZES[k]));
  }
  g.computeBoundingSphere();
  return g;
}
export const mesh = (pieces) => new THREE.Mesh(mergePieces(pieces), viewMaterial);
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
