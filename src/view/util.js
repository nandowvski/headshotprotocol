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
  metal: [0.6, 0.42, 0, 0.4, 1.9], steel: [0.92, 0.3, 0, 0.35, 1.1], brass: [0.95, 0.3, 0, 0.3, 1.15], polymer: [0, 0.55, 0, 0.25, 1.5], paint: [0.05, 0.5, 0, 0.3, 1],
  wood: [0, 0.42, 1, 0.25, 0.8], cloth: [0, 0.95, 2, 0.12, 0.78], rubber: [0, 0.8, 0, 0.12, 1.3], glass: [0.3, 0.06, 0, 0, 1],
  glow: [0, 1, 0, 0, 5], // ponto das miras: cor acima de 1, parece aceso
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

/** Cor e acabamento de um ponto, no formato dos atributos. */
export function finishRow(color, finish) { const f = FINISH[finish ?? finishOf(color)]; _c.set(color).multiplyScalar(f[4]); return { color: [_c.r, _c.g, _c.b], finish: [f[0], f[1], f[2], 0] }; }

export const NOISE = `
      varying vec4 vFin; varying vec3 vObj;
      float vHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vNoise(vec3 p) {
        vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(vHash(i), vHash(i + vec3(1, 0, 0)), f.x), mix(vHash(i + vec3(0, 1, 0)), vHash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(vHash(i + vec3(0, 0, 1)), vHash(i + vec3(1, 0, 1)), f.x), mix(vHash(i + vec3(0, 1, 1)), vHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }`;
const COLOR = [null, /* Médio */ `
      vec3 vP = vObj + 7.0;
      float wood = step(0.5, vFin.z) * step(vFin.z, 1.5), cloth = step(1.5, vFin.z);
      float broad = vNoise(vP * vec3(120.0, 120.0, 55.0));
      float fine = vNoise(wood > 0.5 ? vP * vec3(420.0, 520.0, 16.0) : vP * 850.0);
      float veins = 0.5 + 0.5 * sin((vObj.y * 1.6 + vObj.x) * 520.0 + broad * 5.0 + vObj.z * 22.0);
      diffuseColor.rgb *= mix(0.9 + 0.12 * broad + 0.08 * fine, 0.6 + 0.3 * veins + 0.38 * fine, wood) * mix(1.0, 0.84 + 0.3 * fine, cloth);
      float wear = vFin.w * smoothstep(0.25, 0.7, broad * 0.75 + fine * 0.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.09, wear);`, /* Alto: grão fino, riscos, aresta gasta quebrada, poros e verniz na madeira, trama no tecido; tudo também mexe no relevo */ `
      vec3 vP = vObj + 7.0;
      float wood = step(0.5, vFin.z) * step(vFin.z, 1.5), cloth = step(1.5, vFin.z);
      float hard = (1.0 - wood) * (1.0 - cloth), metal = hard * step(0.02, vFin.x), plastic = hard - metal;
      float px = length(fwidth(vObj)); // tamanho do pixel no objeto: o detalhe some antes de cintilar
      float near = 1.0 - smoothstep(0.0006, 0.0016, px);
      float broad = vNoise(vP * vec3(120.0, 120.0, 55.0));
      float fine = vNoise(wood > 0.5 ? vP * vec3(420.0, 520.0, 16.0) : vP * 850.0);
      float grain = mix(0.5, vNoise(vP * (wood > 0.5 ? vec3(1500.0, 1700.0, 60.0) : vec3(2100.0))), near);
      float smear = vNoise(vP * vec3(38.0, 46.0, 24.0));
      // riscos: ruído muito esticado em duas direções, só onde a peça foi mais usada
      vec2 q = vec2(vP.z, vP.y + vP.x * 0.6);
      float s1 = vNoise(vec3(dot(q, vec2(0.96, 0.28)) * 34.0, dot(q, vec2(-0.28, 0.96)) * 850.0, 3.0));
      float s2 = vNoise(vec3(dot(q, vec2(0.8, -0.6)) * 48.0, dot(q, vec2(0.6, 0.8)) * 1000.0, 9.0));
      float scratch = max(smoothstep(0.83, 0.95, s1) * smoothstep(0.42, 0.62, smear), smoothstep(0.86, 0.96, s2) * smoothstep(0.5, 0.7, broad)) * near * hard;
      // madeira: veios largos, poros escuros compridos
      float veins = 0.5 + 0.5 * sin((vObj.y * 1.6 + vObj.x) * 520.0 + broad * 5.0 + vObj.z * 22.0);
      float pore = wood * smoothstep(0.62, 0.85, grain) * (0.4 + 0.6 * fine);
      // tecido: fios cruzados a 45 graus
      float th = 1.0 - smoothstep(0.0005, 0.0013, px);
      float wa = sin((vObj.x + vObj.y + vObj.z) * 2300.0), wb = sin((vObj.x + vObj.y - vObj.z) * 2300.0);
      float weave = 0.5 + 0.5 * mix(0.0, max(wa * 0.9, wb) * step(0.0, wa * wb) + min(wa, wb) * 0.45, th);
      vec3 base = diffuseColor.rgb;
      base *= mix(0.86 + 0.16 * broad + 0.1 * fine + 0.08 * (grain - 0.5), 1.0, wood);
      base = mix(base, base * mix(vec3(0.5, 0.42, 0.36), vec3(1.12, 1.04, 0.94), clamp(0.12 + 0.55 * veins + 0.45 * fine, 0.0, 1.0)) * (1.0 - 0.5 * pore), wood);
      // camuflagem discreta na manga (só no verde-oliva da farda; a luva não é verde)
      float farda = cloth * smoothstep(0.02, 0.05, base.g - base.b);
      float mancha = vNoise(vP * vec3(34.0, 34.0, 25.0)) * 0.75 + broad * 0.25;
      float recorte = fine * 0.16 + broad * 0.2, galho = vNoise(vP * vec3(30.0, 30.0, 150.0) + 5.0) * 0.8 + fine * 0.2, folha = vNoise(vP * vec3(70.0, 70.0, 52.0) + 3.0);
      base = mix(base, base * vec3(1.6, 1.3, 1.15), farda * smoothstep(0.40, 0.37, mancha * 0.72 + recorte * 0.8));
      base = mix(base, base * vec3(0.55, 0.56, 0.56), farda * smoothstep(0.50, 0.53, mancha * 0.72 + recorte));
      base = mix(base, vec3(0.055, 0.042, 0.028), farda * 0.85 * smoothstep(0.62, 0.65, galho * 0.7 + folha * 0.3));
      // aço e polímero: escovado no sentido do cano; tinta: salpico fino e fosco
      float brush = vNoise(vP * vec3(900.0, 900.0, 26.0)), paint = hard * step(0.02, vFin.x) * step(vFin.x, 0.1); metal -= paint;
      base *= 1.0 + metal * (0.34 * (brush - 0.5) - 0.16) * mix(0.5, 1.0, near);
      base = mix(base, base * (0.62 + 0.42 * smoothstep(0.35, 0.65, grain)) * (0.86 + 0.28 * smear), paint);
      base *= mix(1.0, (0.62 + 0.6 * weave) * (0.84 + 0.3 * smear), cloth);
      base *= 1.0 - 0.22 * hard * smoothstep(0.55, 0.85, smear); // óleo e fuligem em manchas largas
      float edge = vFin.w * smoothstep(0.34, 0.6, broad * 0.5 + fine * 0.3 + grain * 0.28);
      float bare = clamp(edge * 2.0, 0.0, 1.0) * mix(0.5, 1.0, metal);
      base = mix(base, mix(base * 1.5 + 0.06, vec3(0.42, 0.43, 0.45), metal * 0.7), bare);
      base = mix(base, base * 1.35 + mix(0.05, 0.1, metal), scratch * mix(0.35, 0.75, metal));
      diffuseColor.rgb = base;
      float wear = max(bare, scratch * 0.8);
      float relief = hard * (grain * mix(0.00009, 0.00005, metal) - scratch * 0.00006) + wood * (fine * 0.00008 - pore * 0.00016) + cloth * weave * 0.00022 * th;`];
const ROUGH = [null, 'float roughnessFactor = clamp(vFin.y + (broad - 0.5) * 0.16 - wear * 0.12, 0.05, 1.0);',
  'float roughnessFactor = clamp(vFin.y * mix(1.0, 0.72, max(metal, wood)) + (smear - 0.5) * 0.24 * (1.0 - cloth) + (fine - 0.5) * 0.12 + (brush - 0.5) * 0.3 * metal + paint * 0.2 + pore * 0.3 - wear * 0.1, 0.06, 1.0);'];
const METAL = [null, 'float metalnessFactor = vFin.x;', 'float metalnessFactor = mix(vFin.x, 0.95, wear * metal);'];

/** Médio: luz simples, um ruído só e um reflexo de céu e chão calculado na hora, sem ler o ambiente. */
function mediumViewMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; varying vec4 vFin; varying vec3 vObj, vEye;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFin = finish; vObj = position; vEye = -mvPosition.xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + NOISE + ' varying vec3 vEye;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float wood = step(0.5, vFin.z) * step(vFin.z, 1.5);
      float fine = vNoise(vObj * (wood > 0.5 ? vec3(300.0, 380.0, 14.0) : vec3(260.0, 260.0, 150.0)) + 7.0);
      diffuseColor.rgb *= mix(0.88 + 0.2 * fine, 0.62 + 0.7 * fine, wood);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.09, vFin.w * smoothstep(0.3, 0.6, fine));
      vec3 tint = diffuseColor.rgb; diffuseColor.rgb *= 1.0 - 0.75 * vFin.x;`)
      .replace('#include <opaque_fragment>', `{
        vec3 eye = normalize(vEye), up = viewMatrix[1].xyz, ray = reflect(-eye, normal); float h = dot(ray, up), gloss = 1.0 - vFin.y;
        vec3 air = mix(vec3(0.5, 0.45, 0.38), mix(vec3(1.05, 1.02, 0.96), vec3(0.62, 0.72, 0.84), clamp(h, 0.0, 1.0)), smoothstep(-0.5 * vFin.y - 0.05, 0.5 * vFin.y + 0.05, h));
        float rim = 1.0 - max(dot(eye, normal), 0.0); rim *= rim; rim *= rim;
        outgoingLight += air * (tint * vFin.x + (0.04 + 0.5 * rim * gloss) * gloss);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'viewGun1';
  return m;
}
/** Material das armas e mãos por nível: 0 Lambert simples, 1 padrão, 2 rico. Nunca use no cenário (luzes diferentes forçariam troca de shader). */
export function makeViewMaterial(detail = 1) {
  if (!detail) return new THREE.MeshLambertMaterial({ vertexColors: true });
  if (detail === 1) return mediumViewMaterial();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; varying vec4 vFin; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = finish; vObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>' + COLOR[detail])
      .replace('#include <roughnessmap_fragment>', ROUGH[detail])
      .replace('#include <metalnessmap_fragment>', METAL[detail]);
    if (detail > 1) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `
      { // relevo a partir da altura, sem textura (mesma conta do bumpMap do three)
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        vec3 g = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2);
        normal = normalize(abs(det) * normal - g);
        diffuseColor.rgb *= 0.5 + 0.5 * smoothstep(-0.9, 0.3, dot(normal, viewMatrix[1].xyz)); // por baixo chega menos luz
      }`);
  };
  m.customProgramCacheKey = () => 'viewGun' + detail;
  return m;
}
/** Um material por nível, dividido por todas as armas: trocar de qualidade é só trocar a referência. */
export const VIEW_MATERIALS = [0, 1, 2].map(makeViewMaterial);
export const viewMaterial = VIEW_MATERIALS[1];

/** Ambiente mínimo para os reflexos (céu, horizonte claro, chão de areia, blocos escuros); o three o filtra uma vez no primeiro desenho. */
export function makeEnvironment(rich = false) {
  const W = rich ? 512 : 256, H = W / 2, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  const zen = new THREE.Color(0x9fb4c6), hor = new THREE.Color(0xf2ece0), gnd = new THREE.Color(PALETTE.sand), dark = new THREE.Color(PALETTE.concreteDark);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const y = Math.sin(((j + 0.5) / H - 0.5) * Math.PI), a = i / W * Math.PI * 2;
    if (y > 0) _c.copy(hor).lerp(zen, Math.min(1, y * 1.5)).multiplyScalar(1.15); else _c.copy(hor).lerp(gnd, Math.min(1, -y * 9)).multiplyScalar(0.8 + 0.2 * y);
    const wall = 0.1 + 0.13 * Math.max(0, Math.sin(a * 3 + 0.7)) + 0.06 * Math.sin(a * 7);
    if (y > -0.04 && y < wall) _c.lerp(dark, 0.72);
    const box = Math.max(0, 1 - Math.abs(y - 0.72) * 5) * Math.max(0, Math.sin(a * 2 + 1)) * 2.6; // nuvens claras: brilho comprido no aço
    if (rich) { // Alto: céu mais contrastado, faixa de luz estreita e quina das construções nítida, para reflexos que correm pelo metal
      const strip = Math.max(0, 1 - Math.abs(y - 0.42) * 22) * smooth(0.1, 0.3, Math.sin(a * 2 + 2.2)) * 2.4;
      const win = y > 0.02 && y < wall * 0.8 && Math.sin(a * 46) > 0.55 ? 0.5 : 0;
      _c.multiplyScalar(y < 0 ? 0.82 : 0.94); _c.r += strip + win; _c.g += strip * 0.97 + win * 0.85; _c.b += strip * 0.92 + win * 0.6;
    }
    const o = (j * W + i) * 4;
    data[o] = half(_c.r + box); data[o + 1] = half(_c.g + box); data[o + 2] = half(_c.b + box); data[o + 3] = half(1);
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** Chanfro com luz de quina arredondada: a normal vai da tampa até a lateral, sem um triângulo a mais. */
function roundBevel(g, fin, ax, ay, az) {
  const P = g.attributes.position, N = g.attributes.normal, at = (i) => P.getX(i) * ax + P.getY(i) * ay + P.getZ(i) * az;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < P.count; i++) { const t = at(i); if (t < lo) lo = t; if (t > hi) hi = t; }
  for (let i = 0; i < P.count; i++) {
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), d = nx * ax + ny * ay + nz * az;
    if (Math.abs(d) <= 0.15 || Math.abs(d) >= 0.95) continue; // só as faces do chanfro
    const t = at(i), s = Math.sign(d);
    if (Math.min(t - lo, hi - t) < 1e-6) N.setXYZ(i, ax * s, ay * s, az * s);
    else { const x = nx - d * ax, y = ny - d * ay, z = nz - d * az, l = Math.hypot(x, y, z) || 1; N.setXYZ(i, x / l, y / l, z / l); }
  }
}
/** Armas longas (a luneta fica colada na tela): peças redondas com mais lados, para o contorno sair liso. O resto fica como foi desenhado. */
let finer = false;
export const finerRounds = (on) => { finer = on; };
const round = (seg) => (finer && seg >= 8 ? Math.min(28, Math.round(seg * 0.8) * 2) : seg);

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
  if (bevel) roundBevel(g, fin, ax, ay, az);
  g.applyMatrix4(_m.compose(_p.set(...pos), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])), _s.set(...scale)));
  return { position: g.attributes.position.array, normal: g.attributes.normal.array, color: col, finish: fin, count: n };
}
export const box = (w, h, d, color, pos, rot, finish) => piece(new THREE.BoxGeometry(w, h, d), color, pos, rot, undefined, finish);
export function cyl(r1, r2, len, color, pos, rot, seg = 8, finish) {
  const g = new THREE.CylinderGeometry(r1, r2, len, round(seg));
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
  seg = round(seg);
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
/** Pose [x,y,z, rx,ry,rz] e, se for uma pegada de mão (27 números, ver maos.js), também os dedos. */
export function setPose(o, a) { o.position.set(a[0], a[1], a[2]); o.rotation.set(a[3], a[4], a[5]); if (a.length > 6) fingers(o, a, 1); }
/** Dedos da mão a caminho da pegada `a`, uma parte w. */
export function fingers(hand, a, w) { const c = hand.userData.curl; for (let i = 0; i < 21; i++) c[i] += (a[6 + i] - c[i]) * w; }
/** Abre os dedos: 0 = como estão, 1 = quase esticados. */
export function loosen(hand, w) { if (w <= 0) return; const c = hand.userData.curl; for (let i = 0; i < 16; i++) if (i % 4) c[i] *= 1 - 0.62 * w; c[17] *= 1 - 0.7 * w; c[19] *= 1 - 0.5 * w; c[20] *= 1 - 0.5 * w; }
/** Mesma pegada com a mão entreaberta, para o meio do caminho. */
export const ajar = (a, w = 0.6) => a.map((v, i) => { const k = i - 6; return k < 0 ? v : k < 16 ? (k % 4 ? v * (1 - 0.62 * w) : v) : k === 17 ? v * (1 - 0.7 * w) : k > 18 ? v * (1 - 0.5 * w) : v; });
const _ha = new THREE.Quaternion(), _hb = new THREE.Quaternion();
/** Mão ao longo de linhas [t, pegada de 27 números]: posição em curva, giro pelo caminho mais curto e dedos juntos. */
export function placeHand(o, rows, t) {
  o.position.set(key(rows, t, 1), key(rows, t, 2), key(rows, t, 3));
  let i = 0; while (i < rows.length - 2 && t >= rows[i + 1][0]) i++;
  const a = rows[i], b = rows[i + 1], u = smooth(a[0], b[0], t), c = o.userData.curl;
  o.quaternion.slerpQuaternions(_ha.setFromEuler(_e.set(a[4], a[5], a[6])), _hb.setFromEuler(_e.set(b[4], b[5], b[6])), u);
  for (let k = 0; k < 21; k++) c[k] = a[7 + k] + (b[7 + k] - a[7 + k]) * u;
}

const _hq = new THREE.Quaternion(), _hp = new THREE.Vector3();
/** Mistura a pose atual da mão com "presa à peça" (mesmo pai para as duas). */
export function attach(hand, part, grip, w) {
  if (w <= 0) return;
  _hq.setFromEuler(_e.set(grip[3], grip[4], grip[5])).premultiply(part.quaternion);
  _hp.set(grip[0], grip[1], grip[2]).applyQuaternion(part.quaternion).add(part.position);
  hand.position.lerp(_hp, w);
  hand.quaternion.slerp(_hq, w);
  if (grip.length > 6) { fingers(hand, grip, w); loosen(hand, 3 * w * (1 - w)); } // no caminho a mão vai aberta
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
