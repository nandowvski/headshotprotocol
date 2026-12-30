// O tempo na tela: chuva que não entra em casa, nuvem escura com cortina de água ao longe, poças, relâmpagos e árvores que queimam até sobrar o tronco.
// Tudo na placa de vídeo e em poucos desenhos: nada aqui roda por gota.
import * as THREE from 'three';
import { matte } from '../look.js';
import { HALF, SEA } from './terreno.js';
import { BURN, forecast, rainAt, rainOn, wetness } from './tempo.js';

const DROPS = [900, 2200, 4000], PX = 1024, CELL = HALF * 2 / PX, HIGH = 135, POOLS = 230, FIRES = 10, OUT = '#include <colorspace_fragment>\n';
const NOISE = 'float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }\nfloat n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }\nfloat fbm(vec2 p) { return n(p) * 0.55 + n(p * 2.3 + 7.0) * 0.3 + n(p * 5.1 + 3.0) * 0.15; }\n';
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

export function createWeather({ root, scene, camera, info, solids, ground, blocks, nature }) {
  const uTime = { value: 0 }, put = (o, name, order) => { o.name = name; o.frustumCulled = false; o.raycast = () => {}; o.renderOrder = order; o.visible = false; root.add(o); return o; };
  const shader = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, ...o });

  // ---------- Telhados: altura da coisa mais alta em cada ponto, para a chuva parar nela ----------
  const roof = (() => {
    const d = new Float32Array(PX * PX), at = (v) => Math.floor((v + HALF) / CELL);
    for (const o of solids) {
      if (o.draw === false || o.move === false && !o.poly || o.y1 > 58 || (o.x1 - o.x0) * (o.z1 - o.z0) < 0.6) continue;
      for (let k = Math.max(0, at(o.z0)); k <= Math.min(PX - 1, at(o.z1)); k++) for (let i = Math.max(0, at(o.x0)); i <= Math.min(PX - 1, at(o.x1)); i++) {
        if (o.poly) { const x = (i + 0.5) * CELL - HALF, z = (k + 0.5) * CELL - HALF; let inside = false; for (let a = 0, b = o.poly.length - 1; a < o.poly.length; b = a++) { const [ax, az] = o.poly[a], [bx, bz] = o.poly[b]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside; } if (!inside) continue; }
        if (o.y1 > d[k * PX + i]) d[k * PX + i] = o.y1;
      }
    }
    const t = new THREE.DataTexture(d, PX, PX, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return { t, d, top: (x, z) => d[Math.min(PX - 1, Math.max(0, at(z))) * PX + Math.min(PX - 1, Math.max(0, at(x)))] };
  })();

  // ---------- Gotas em volta da câmera ----------
  const dropGeo = quad(), seat = new Float32Array(DROPS[2] * 4); for (let i = 0; i < seat.length; i++) { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; seat[i] = v - Math.floor(v); } dropGeo.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4)); dropGeo.instanceCount = DROPS[1];
  const drops = put(new THREE.Mesh(dropGeo, shader({ uniforms: { t: uTime, k: { value: 0 }, roof: { value: roof.t }, half_: { value: HALF } },
    vertexShader: `attribute vec4 seat; uniform float t, k, half_; uniform sampler2D roof; varying float vA; varying vec2 vAt;
      void main() { vec3 box = vec3(30.0, 18.0, 30.0), wind = vec3(2.6, -23.0 - seat.w * 6.0, 1.4); vec3 at = mod(seat.xyz * box + wind * t - cameraPosition, box) - box * 0.5 + cameraPosition;
        vec3 way = normalize(wind); float long_ = 0.42 + seat.w * 0.5, d = distance(at, cameraPosition); vec3 side = normalize(cross(way, at - cameraPosition));
        float top = texture2D(roof, (at.xz + half_) / (half_ * 2.0)).r; vec3 w = at + side * position.x * (0.006 + d * 0.0011) - way * position.y * long_;
        vA = seat.w > 0.0 && fract(seat.w * 7.31) < k * 1.05 ? (0.26 + 0.3 * k) * smoothstep(0.7, 2.5, d) * (1.0 - smoothstep(11.0, 16.0, d)) : 0.0; vAt = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); if (vA < 0.004 || at.y < top) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying float vA; varying vec2 vAt; void main() { gl_FragColor = vec4(0.78, 0.85, 0.92, vA * (1.0 - abs(vAt.x)) * smoothstep(0.0, 0.35, vAt.y) * (1.0 - vAt.y * 0.6) * 1.7); ${OUT}}`.replace(OUT, `\n${OUT}`) })), 'chuva', 6);

  // ---------- Nuvem e cortina de água, uma dupla por chuva ----------
  const clouds = [0, 1, 2].map((i) => {
    const u = { t: uTime, k: { value: 0 }, r: { value: 1 }, off: { value: i * 17 }, flash: { value: 0 } };
    const lid = put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shader({ uniforms: u, vertexShader: 'varying vec2 at; varying vec3 w; void main() { at = position.xz; vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
      fragmentShader: `uniform float t, k, r, off, flash; varying vec2 at; varying vec3 w; ${NOISE}
        void main() { float d = length(at), f = fbm(w.xz * 0.012 + vec2(off + t * 0.012, t * 0.007)), a = smoothstep(1.0, 0.62, d + (0.5 - f) * 0.45) * k; if (a < 0.01) discard; float s = fbm(w.xz * 0.03 - t * 0.01); vec3 c = mix(vec3(0.16, 0.19, 0.23), vec3(0.47, 0.52, 0.57), smoothstep(0.25, 0.8, f * 0.6 + s * 0.4)); c += flash * vec3(0.55, 0.6, 0.75) * smoothstep(0.35, 0.8, s); gl_FragColor = vec4(c, min(0.96, a * 1.25)); ${OUT}}`.replace(OUT, `\n${OUT}`) })), 'nuvem', 11);
    const veil = put(new THREE.Mesh(new THREE.CylinderGeometry(1, 0.97, 1, 48, 1, true).translate(0, 0.5, 0), shader({ uniforms: u, side: THREE.BackSide, vertexShader: 'varying vec2 vUv; varying float far; void main() { vUv = uv; vec4 q = modelMatrix * vec4(position, 1.0); far = distance(q.xyz, cameraPosition); gl_Position = projectionMatrix * viewMatrix * q; }',
      fragmentShader: `uniform float t, k, r, off; varying vec2 vUv; varying float far; ${NOISE}
        void main() { float x = vUv.x * r * 0.35, s = n(vec2(x, vUv.y * 3.0 + t * 1.6)) * 0.5 + n(vec2(x * 3.7, vUv.y * 5.0 + t * 2.4)) * 0.5, a = (0.24 + 0.42 * s) * k * smoothstep(20.0, 90.0, far) * smoothstep(0.0, 0.06, vUv.y); gl_FragColor = vec4(0.52, 0.58, 0.64, a); ${OUT}}`.replace(OUT, `\n${OUT}`) })), 'cortina', 7);
    return { lid, veil, u };
  });

  // ---------- Escurecer e clarear a tela: um quadro só. Cor final = tom + imagem × alfa ----------
  const tone = put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({ uniforms: { add: { value: new THREE.Color(0) }, keep: { value: 1 } }, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform vec3 add; uniform float keep; void main() { gl_FragColor = vec4(add, keep); }' })), 'luz-da-chuva', 60);

  // ---------- Poças: sempre nos mesmos lugares planos; a água só aparece onde choveu ----------
  const pools = []; for (let i = 0; i < 9000 && pools.length < POOLS; i++) {
    const q = (k) => { const v = Math.sin(i * 91.7 + k * 217.3) * 43758.5453; return v - Math.floor(v); }, x = (q(1) * 2 - 1) * 300, z = (q(2) * 2 - 1) * 285, y = ground(x, z), s = 0.9 + q(3) * 1.5; if (y < SEA + 1.2) continue;
    let flat = true; for (let a = 0; a < 6.2; a += 0.785) { const X = x + Math.cos(a) * s * 1.3, Z = z + Math.sin(a) * s * 1.3; if (Math.abs(ground(X, Z) - y) > 0.075 * s || roof.top(X, Z) > y - 0.3) { flat = false; break; } } if (!flat || roof.top(x, z) > y - 0.3 || pools.some((p) => Math.hypot(p.x - x, p.z - z) < 6)) continue;
    pools.push({ x, y, z, s, turn: q(4) * 6.28, w: 0, nx: ground(x - 1, z) - ground(x + 1, z), nz: ground(x, z - 1) - ground(x, z + 1) });
  }
  const poolGeo = new THREE.InstancedBufferGeometry(), disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2); poolGeo.index = disc.index; poolGeo.setAttribute('position', disc.attributes.position);
  poolGeo.setAttribute('spot', new THREE.InstancedBufferAttribute(Float32Array.from(pools.flatMap((p) => [p.x, p.y, p.z, p.s])), 4)); poolGeo.setAttribute('lean', new THREE.InstancedBufferAttribute(Float32Array.from(pools.flatMap((p) => [p.nx, p.nz, p.turn])), 3)); const wet = new THREE.InstancedBufferAttribute(new Float32Array(pools.length), 1); poolGeo.setAttribute('wet', wet); poolGeo.instanceCount = pools.length;
  const water = put(new THREE.Mesh(poolGeo, shader({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { t: uTime, k: { value: 0 } },
    vertexShader: `attribute vec4 spot; attribute vec3 lean; attribute float wet; varying vec2 at; varying vec3 w; varying float vWet, vSeed;
      void main() { float c = cos(lean.z), s = sin(lean.z); vec2 p = mat2(c, s, -s, c) * (position.xz * vec2(1.0, 0.72)) * spot.w; at = position.xz; vWet = wet; vSeed = lean.z; w = vec3(spot.x + p.x, spot.y + 0.02 - (lean.x * p.x + lean.y * p.y) * 0.5, spot.z + p.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); if (wet < 0.03) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `uniform float t, k; varying vec2 at; varying vec3 w; varying float vWet, vSeed; ${NOISE}
      float ring(vec2 p) { vec2 c = floor(p), f = fract(p) - 0.5; float o = h(c), g = fract(t * 0.9 + o * 7.0); float d = length(f - (vec2(h(c + 3.1), h(c + 5.7)) - 0.5) * 0.4); return sin((d - g * 0.5) * 60.0) * smoothstep(0.09, 0.0, abs(d - g * 0.5)) * (1.0 - g); }
      void main() { float edge = length(at) + (fbm(at * 2.2 + vSeed) - 0.5) * 0.75, size = 0.25 + 0.72 * vWet, a = smoothstep(size, size - 0.1, edge); if (a < 0.02) discard;
        vec3 see = normalize(cameraPosition - w); float r = (ring(w.xz * 2.6) + ring(w.xz * 3.7 + 9.0)) * k, fres = pow(1.0 - clamp(see.y + r * 0.15, 0.0, 1.0), 1.7), cl = fbm((w.xz + see.xz * 6.0 / max(see.y, 0.15)) * 0.09 + r * 0.05); vec3 sky = mix(mix(vec3(0.36, 0.58, 0.86), vec3(0.95, 0.97, 1.0), smoothstep(0.35, 0.7, cl)), mix(vec3(0.5, 0.56, 0.62), vec3(0.85, 0.89, 0.93), smoothstep(0.3, 0.75, cl)), k), c = mix(vec3(0.075, 0.065, 0.05), sky, 0.08 + 0.95 * fres) + r * 0.22; c = mix(vec3(0.1, 0.08, 0.055), c, smoothstep(size, size - 0.22, edge));
        c += pow(max(dot(reflect(-see, vec3(0.0, 1.0, 0.0)), normalize(vec3(-0.47, 0.76, 0.43))), 0.0), 220.0) * (1.0 - k); gl_FragColor = vec4(c, a * (0.72 + 0.28 * fres)); ${OUT}}`.replace(OUT, `\n${OUT}`) })), 'pocas', 1);

  // ---------- Relâmpago ----------
  const BOLTS = 3, SEG = 90, /* desenhado depois do tom escuro da chuva, para brilhar */ bolts = Array.from({ length: BOLTS }, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEG * 3 * 4 * 3), 3)); g.setAttribute('s', new THREE.BufferAttribute(Float32Array.from({ length: SEG * 12 }, (_, i) => (i % 4 === 0 || i % 4 === 3 ? -1 : 1)), 1)); const idx = []; for (let i = 0; i < SEG * 3; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(idx); return { age: 9, mesh: put(new THREE.Mesh(g, shader({ blending: THREE.AdditiveBlending, uniforms: { on: { value: 0 } }, vertexShader: 'attribute float s; varying float vS; void main() { vS = s; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float on; varying float vS; void main() { float d = abs(vS), core = smoothstep(0.2, 0.08, d), halo = pow(1.0 - d, 2.6); gl_FragColor = vec4((vec3(1.0) * core * 1.6 + vec3(0.4, 0.52, 1.0) * halo * 0.95) * on, 1.0); }' })), 'raio', 61) }; });
  /** Onde o raio bate: clarão azulado no chão e uma chuva de faíscas. */
  const burst = (() => {
    const N = 70, g = quad(), seat2 = new Float32Array(N * 3); for (let i = 0; i < seat2.length; i++) seat2[i] = Math.random(); g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat2, 3)); g.instanceCount = N; let age = 9; const age_ = { value: 9 };
    const sparks = put(new THREE.Mesh(g, shader({ blending: THREE.AdditiveBlending, uniforms: { t: age_ }, vertexShader: `attribute vec3 seat; uniform float t; varying float vA; varying vec2 vAt; void main() { float a = seat.x * 6.283, up = 3.0 + seat.y * 9.0, out_ = 1.5 + seat.z * 6.5; vec3 v = vec3(cos(a) * out_, up - 15.0 * t, sin(a) * out_), p = (modelMatrix * vec4(0.0, 0.2, 0.0, 1.0)).xyz + vec3(cos(a) * out_ * t, up * t - 7.5 * t * t, sin(a) * out_ * t); vec3 way = normalize(v), side = normalize(cross(way, p - cameraPosition)); float w = 0.012 + distance(p, cameraPosition) * 0.0012; p += side * position.x * w - way * position.y * 0.4; vA = 1.0 - smoothstep(0.35 + seat.y * 0.5, 0.6 + seat.y * 0.6, t); vAt = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`, fragmentShader: 'varying float vA; varying vec2 vAt; void main() { gl_FragColor = vec4(mix(vec3(1.0, 0.75, 0.4), vec3(0.85, 0.92, 1.0), 1.0 - vAt.y) * vA * (1.0 - vAt.y * 0.8) * (1.0 - abs(vAt.x)) * 1.6, 1.0); }' })), 'faiscas', 61);
    const glow = put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({ blending: THREE.AdditiveBlending, uniforms: { t: age_ }, vertexShader: 'varying vec2 at; void main() { at = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.5, 0.0, 1.0); c.xy += position.xy * 5.0; gl_Position = projectionMatrix * c; }', fragmentShader: 'uniform float t; varying vec2 at; void main() { float d = 1.0 - min(1.0, length(at)); gl_FragColor = vec4((vec3(0.35, 0.5, 1.0) * d * d + vec3(1.0) * pow(d, 9.0)) * max(0.0, 1.0 - t * 2.6), 1.0); }' })), 'clarao', 61);
    return { at(e) { age = age_.value = 0; for (const m of [sparks, glow]) { m.position.set(e.x, e.y, e.z); m.visible = true; } }, update(dt) { if (age > 1.3) return; age = age_.value = age + dt; if (age > 1.3) sparks.visible = glow.visible = false; } };
  })();
  let flash = 0, nextBolt = 0; const A = new THREE.Vector3(), B = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Vector3();
  function strike(e) {
    const b = bolts[nextBolt = (nextBolt + 1) % BOLTS], pos = b.mesh.geometry.attributes.position; b.age = 0; let o = 0; const far = Math.hypot(e.x - camera.position.x, e.z - camera.position.z), wide = Math.max(0.5, far * 0.011);
    /** Caminho quebrado de verdade: o meio de cada pedaço sai do lugar, cada vez menos. */
    const path = (from, to, deep, wild) => { let l = [from, to]; for (let j = 0, w = from.distanceTo(to) * wild; j < deep; j++, w *= 0.56) { const n = [l[0]]; for (let i = 1; i < l.length; i++) { const m = l[i - 1].clone().lerp(l[i], 0.4 + Math.random() * 0.2); m.x += (Math.random() - 0.5) * w; m.y += (Math.random() - 0.5) * w * 0.35; m.z += (Math.random() - 0.5) * w; n.push(m, l[i]); } l = n; } return l; };
    const line = (l, w0, w1) => { for (let i = 1; i < l.length && o < SEG * 3; i++, o++) { const n = l.length - 1, A = l[i - 1], B = l[i]; S.subVectors(camera.position, A).cross(D.subVectors(B, A)).normalize(); const a = w0 + (w1 - w0) * ((i - 1) / n), c = w0 + (w1 - w0) * (i / n); pos.setXYZ(o * 4, A.x - S.x * a, A.y - S.y * a, A.z - S.z * a); pos.setXYZ(o * 4 + 1, A.x + S.x * a, A.y + S.y * a, A.z + S.z * a); pos.setXYZ(o * 4 + 2, B.x + S.x * c, B.y + S.y * c, B.z + S.z * c); pos.setXYZ(o * 4 + 3, B.x - S.x * c, B.y - S.y * c, B.z - S.z * c); } };
    const top = new THREE.Vector3(e.x + (Math.random() - 0.5) * 50, HIGH, e.z + (Math.random() - 0.5) * 50), end = new THREE.Vector3(e.x, e.y, e.z); if (e.y > 60) { end.x += 90 * (Math.random() < 0.5 ? -1 : 1); end.z += (Math.random() - 0.5) * 120; } const main = path(top, end, 6, 0.36); line(main, wide * 1.35, wide);
    for (const u of [0.15, 0.28, 0.4, 0.5, 0.62, 0.74, 0.85]) { const f = main[Math.floor(u * 64)], h = (1 - u) * 34 + 6, g = f.clone().add(D.set((Math.random() - 0.5) * h * 2, -h * (0.35 + Math.random() * 0.6), (Math.random() - 0.5) * h * 2)); line(path(f, g, 4, 0.3), wide * (0.35 + Math.random() * 0.25), wide * 0.08); }
    b.mesh.geometry.setDrawRange(0, o * 6); pos.needsUpdate = true; b.mesh.visible = true; if (e.y < 60) burst.at(e); flash = Math.max(flash, far < 60 ? 1 : 1 / (1 + far / 170));
  }

  // ---------- Árvores queimando ----------
  const fires = [], fireGeo = quad(), PER = 44; fireGeo.setAttribute('seat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: PER * 2 }, (_, i) => { const v = Math.sin(i * 7.77 + 1.3) * 43758.5453; return v - Math.floor(v); }), 2)); fireGeo.instanceCount = PER;
  const flame = () => put(new THREE.Mesh(fireGeo, shader({ uniforms: { t: uTime, on: { value: 1 }, tall: { value: 5 } },
    vertexShader: `attribute vec2 seat; uniform float t, on, tall; varying vec2 vAt; varying float vAge, vA, vSmoke, vLuck;
      void main() { vSmoke = step(0.68, fract(seat.x * 5.3)); float life = vSmoke > 0.5 ? 3.4 : 0.9 + seat.y * 0.5, age = fract(t / life + seat.x), size = (vSmoke > 0.5 ? 0.9 + age * 2.6 : (1.35 + seat.y * 0.9) * (1.0 - age * 0.65)) * (0.45 + 0.55 * on); vAge = age; vLuck = seat.y; vAt = position.xy * vec2(1.0, 2.0) - vec2(0.0, 1.0);
        vec3 at = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + vec3((seat.y - 0.5) * tall * 0.34 * (1.0 - age * 0.4), tall * (vSmoke > 0.5 ? 0.75 + age * 1.3 : fract(seat.x * 3.7) * 0.85 + age * 0.28), (fract(seat.y * 9.1) - 0.5) * tall * 0.34); at.x += vSmoke * age * 2.4;
        vec4 v = viewMatrix * vec4(at, 1.0); v.xyz *= 1.0 - min(0.3, 1.5 / max(1.0, -v.z)); v.xy += vAt * vec2(0.62, 1.0) * size; vA = on * 1.25 * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.55, 1.0, age)); gl_Position = projectionMatrix * v; if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `uniform float t; varying vec2 vAt; varying float vAge, vA, vSmoke, vLuck; ${NOISE}
      void main() { float w = fbm(vAt * 1.6 + vec2(vLuck * 30.0, -t * (vSmoke > 0.5 ? 0.4 : 2.6))), r = length(vAt * vec2(1.0 + 0.5 * max(vAt.y, 0.0), 1.0)), a = smoothstep(0.95, 0.2, r + (0.5 - w) * 1.1) * vA; if (a < 0.02) discard;
        if (vSmoke > 0.5) { gl_FragColor = vec4(vec3(0.07, 0.065, 0.06) + w * 0.07, a * 0.5); } else { float hot = clamp(1.25 - r - vAge * 0.7 + (w - 0.5) * 0.7, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.85, 0.12, 0.02), mix(vec3(1.0, 0.48, 0.06), vec3(1.0, 0.93, 0.55), smoothstep(0.55, 1.0, hot)), smoothstep(0.1, 0.6, hot)), a); } ${OUT}}`.replace(OUT, `\n${OUT}`) })), 'fogo', 61);
  const cyl = (r, r2, l, at, turn) => ({ g: new THREE.CylinderGeometry(r2, r, l, 7), at, turn, c: 0x17130f });
  const char = new THREE.InstancedMesh(blocks([cyl(0.24, 0.13, 2.5, [0, 1.2, 0]), cyl(0.13, 0.04, 1.5, [0.05, 3.1, 0.03], [0.06, 0, -0.07]), cyl(0.06, 0.02, 1.0, [0.36, 2.2, 0], [0, 0, -0.9]), cyl(0.055, 0.02, 0.8, [-0.28, 2.7, 0.08], [0.2, 0, 0.8]), cyl(0.05, 0.015, 0.7, [0.02, 1.8, -0.3], [-1.0, 0, 0]), { g: new THREE.CircleGeometry(1.25, 14).rotateX(-Math.PI / 2), at: [0, 0.03, 0], c: 0x1a1713 }]), matte(0xffffff, { vertexColors: true }), 24); char.count = 0; put(char, 'tronco-queimado', 0); char.castShadow = true;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  function ignite(i, t0) { const t = info.trees[i]; if (!t || fires.some((f) => f.i === i)) return; const m = fires.filter((f) => f.mesh).length < FIRES ? flame() : null; if (m) { m.position.set(t.x, t.y, t.z); m.material.uniforms.tall.value = 4.6 * t.s; } fires.push({ i, t, t0, mesh: m, done: false }); }
  const drop = (m) => { root.remove(m); m.material.dispose(); };

  // ---------- Quadro ----------
  let list = [], now = [], clock = 9, local = 0, seen = -1; const calm = { color: new THREE.Color(), near: 0, far: 0, fog: null }, grey = new THREE.Color(0x7d8a93), add = tone.material.uniforms.add.value;
  function release() { if (calm.fog) { calm.fog.color.copy(calm.color); calm.fog.near = calm.near; calm.fog.far = calm.far; calm.fog = null; } }
  return {
    /** Partida nova ou volta para uma em andamento. burnt: [[árvore, instante do raio]]. */
    set(server) { release(); for (const f of fires) if (f.mesh) drop(f.mesh); fires.length = 0; char.count = 0; char.visible = false; nature()?.grow(); list = server.weather ?? forecast(server.seed, server.mode); for (const [i, t] of server.burnt ?? []) ignite(i, t); for (const b of bolts) { b.age = 9; b.mesh.visible = false; } flash = 0; clock = 9; seen = -1; },
    stop: release, strike, ignite, setDetail(d) { dropGeo.instanceCount = DROPS[d]; },
    /** Força da chuva onde a câmera está, e o fogo mais perto: para os sons. */
    get rain() { return local; }, get list() { return list; }, get pools() { let c = 0; for (let i = 0; i < pools.length; i++) if (wet.array[i] > 0.03) c++; return c; }, get charred() { return char.count; }, get fire() { let b = null, d0 = 45; for (const f of fires) { if (f.done) continue; const d = Math.hypot(f.t.x - camera.position.x, f.t.z - camera.position.z); if (d < d0) { d0 = d; b = f.t; } } return b; }, at: (x, z) => rainOn(now, x, z),
    update(dt, time) {
      uTime.value = (uTime.value + dt) % 3600; rainAt(list, time, now); const e = camera.position, target = rainOn(now, e.x, e.z); local = target;
      drops.visible = local > 0.02 && e.y < HIGH; drops.material.uniforms.k.value = local;
      flash *= Math.exp(-dt * 7); const lit = flash * (Math.random() < 0.25 ? 0.55 : 1);
      clouds.forEach((c, i) => { const q = now[i]; c.lid.visible = c.veil.visible = !!q && q.k > 0.01; if (!q) return; c.u.k.value = Math.min(1, q.k * 1.5); c.u.r.value = q.r; c.u.flash.value = q.storm ? lit : 0; c.lid.position.set(q.x, HIGH, q.z); { const w = q.r > 200 ? 900 : q.r * 1.25; c.lid.scale.set(w, 1, w); }; c.veil.position.set(q.x, SEA - 1, q.z); c.veil.scale.set(q.r, HIGH - SEA, q.r); });
      const dark = 0.5 * local; tone.visible = dark > 0.01 || lit > 0.01; add.setRGB(0.045 * local + lit * 0.26, 0.055 * local + lit * 0.29, 0.066 * local + lit * 0.37); tone.material.uniforms.keep.value = 1 - dark;
      if (scene.fog && local > 0.01) { if (calm.fog !== scene.fog) { release(); calm.fog = scene.fog; calm.color.copy(scene.fog.color); calm.near = scene.fog.near; calm.far = scene.fog.far; } scene.fog.color.copy(calm.color).lerp(grey, local * 0.85); scene.fog.near = calm.near + (25 - calm.near) * local; scene.fog.far = calm.far + (430 - calm.far) * local; } else release();
      if ((clock += dt) > 1) { // a água das poças muda devagar: uma vez por segundo
        clock = 0; let any = false; const jump = seen < 0 || time < seen || time - seen > 3; pools.forEach((p, i) => { if (jump) p.w = list.length ? wetness(list, p.x, p.z, time) : 0; else { const k = rainOn(now, p.x, p.z); p.w = Math.min(1, Math.max(0, p.w + (time - seen) * (k > 0.05 ? k / 40 : -1 / 420))); } wet.array[i] = p.w; any ||= p.w > 0.03; }); wet.needsUpdate = true; water.visible = any; seen = time;
      }
      water.material.uniforms.k.value = local;
      for (const b of bolts) if (b.mesh.visible) { b.age += dt; b.mesh.material.uniforms.on.value = b.age < 0.08 ? 1 : b.age < 0.13 ? 0.2 : b.age < 0.22 ? 1 : b.age < 0.28 ? 0.35 : b.age < 0.36 ? 0.85 : Math.max(0, 0.7 - (b.age - 0.36) * 2); if (b.age > 0.7) b.mesh.visible = false; }
      burst.update(dt);
      for (const f of fires) { if (f.done) continue; const u = time - f.t0; if (f.mesh) { f.mesh.visible = Math.hypot(f.t.x - e.x, f.t.z - e.z) < 330; f.mesh.material.uniforms.on.value = Math.min(1, u / 2.5) * Math.min(1, Math.max(0, (BURN + 9 - u) / 9)); }
        if (u > BURN * 0.72 && !f.bare) { f.bare = true; nature()?.fell(f.i); if (char.count < 24) { Q.setFromAxisAngle(UP, f.t.turn); M.compose(A.set(f.t.x, f.t.y - 0.05, f.t.z), Q, B.setScalar(f.t.s)); char.setMatrixAt(char.count++, M); char.instanceMatrix.needsUpdate = true; char.visible = true; } }
        if (u > BURN + 9) { f.done = true; if (f.mesh) { drop(f.mesh); f.mesh = null; } } }
    },
  };
}
