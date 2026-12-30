// Vidro quebrando: os cacos saem do ponto do tiro, caem, dão um pulinho, ficam uns segundos no chão e somem. Pontas ficam presas na moldura.
// O processador só faz a conta uma vez, na hora da quebra; daí em diante o voo inteiro é da placa de vídeo, com um desenho por janela.
import * as THREE from 'three';

const POOL = 6, MAX = 300; // janelas com cacos ao mesmo tempo; cacos por janela
const G = 9.8, REST = 5, GONE = 1.2; // s no chão; s sumindo
const FAR = 90; // m: mais longe que isso ninguém vê caco
const STEPS = 9, STEP = 0.16; // caminho do caco, em trechos retos, até achar o chão

export function createGlass({ scene, camera, world, player, bus }) {
  const material = () => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(-0.47, 0.77, 0.43) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 aOff, aVel, aEdge; attribute vec4 aSeed; attribute vec2 aFall; // aSeed: atraso, giro, rumo, sorte; aFall: quando toca o chão, altura dele
      uniform float uTime; varying vec3 vEdge, vAt; varying float vLuck;
      mat3 spin(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s, a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k); }
      void main() {
        float t = max(0.0, uTime - aSeed.x), size = 1.0; vec3 c = position, o = aOff;
        if (aFall.x > 0.0) {
          float f = min(t, aFall.x), after = clamp((t - aFall.x) / 0.24, 0.0, 1.0), flat_ = smoothstep(aFall.x - 0.05, aFall.x + 0.2, t);
          c += aVel * f; c.y -= ${(G / 2).toFixed(2)} * f * f;
          c.xz += aVel.xz * 0.1 * (1.0 - (1.0 - after) * (1.0 - after));
          c.y = mix(c.y, aFall.y + 0.012 + aSeed.w * 0.01, step(aFall.x, t)) + after * (1.0 - after) * 0.32 * aSeed.w;
          vec3 axis = normalize(vec3(sin(aSeed.z), cos(aSeed.z * 1.7), cos(aSeed.z)) + 0.001);
          vec3 fly = spin(axis, aSeed.y * f) * o; float side = abs(o.x) > abs(o.z) ? o.x : o.z, a = aSeed.z, l = o.x + o.z;
          vec3 lie = vec3(cos(a) * l - sin(a) * o.y, 0.0, sin(a) * l + cos(a) * o.y);
          o = mix(fly, lie, flat_);
          size = 1.0 - smoothstep(0.0, 1.0, (t - aFall.x - ${REST.toFixed(1)} - aSeed.w * 0.8) / ${GONE.toFixed(1)});
        }
        vec4 p = modelViewMatrix * vec4(c + o * size, 1.0); vAt = p.xyz; vEdge = aEdge; vLuck = aSeed.w; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform vec3 uSun; varying vec3 vEdge, vAt; varying float vLuck;
      void main() {
        vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt))), h = normalize(normalize((viewMatrix * vec4(uSun, 0.0)).xyz) - normalize(vAt));
        float shine = pow(abs(dot(n, h)), 24.0), rim = 1.0 - smoothstep(0.0, 0.16, min(vEdge.x, min(vEdge.y, vEdge.z)));
        vec3 color = mix(vec3(0.60, 0.80, 0.80), vec3(0.80, 0.97, 0.94), rim) + shine * 1.4 + vLuck * 0.08;
        gl_FragColor = vec4(color, clamp(0.26 + rim * 0.42 + shine * 0.7, 0.0, 0.95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const SIZES = { position: 3, aOff: 3, aVel: 3, aEdge: 3, aSeed: 4, aFall: 2 };
  const pool = Array.from({ length: POOL }, () => {
    const g = new THREE.BufferGeometry();
    for (const k in SIZES) { const a = new THREE.BufferAttribute(new Float32Array(MAX * 3 * SIZES[k]), SIZES[k]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const m = new THREE.Mesh(g, material()); m.name = 'cacos'; m.frustumCulled = false; m.visible = false; m.renderOrder = 1; m.matrixAutoUpdate = false; m.raycast = () => {}; scene.add(m);
    return { m, g, t: 0, n: 0 };
  });
  let turn = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const at = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3(), v = new THREE.Vector3(), hit = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const land = [0, 0]; // quando e em que altura
  /** Onde o caco que sai de `p` com velocidade `v` encontra o chão. Parede no caminho tira o embalo dele. */
  function fall(p) {
    for (let again = 0; again < 2; again++) {
      at.copy(p); let wall = false;
      for (let i = 1; i <= STEPS; i++) {
        const t = i * STEP; to.copy(p).addScaledVector(v, t); to.y -= G / 2 * t * t; dir.subVectors(to, at); const l = dir.length(); if (l < 1e-5) continue;
        if (world.raycast(at, dir.multiplyScalar(1 / l), l, hit)) {
          if (hit.normal.y > 0.5) { land[0] = Math.max(0.05, t - STEP + STEP * hit.distance / l); land[1] = hit.point.y; return; }
          if (hit.normal.y > -0.5) { wall = true; const k = Math.max(0, (t - STEP) / (STEPS * STEP)) * 0.5; v.x *= k; v.z *= k; break; }
        }
        at.copy(to);
      }
      if (!wall) break;
    }
    const y = world.raycast(p, dir.set(0, -1, 0), 12, hit) ? hit.point.y : p.y - 12; land[1] = y; land[0] = Math.max(0.05, (v.y + Math.sqrt(v.y * v.y + 2 * G * Math.max(0, p.y - y))) / G); v.x *= 0.2; v.z *= 0.2;
  }

  function shatter({ pane: b, point, direction }) {
    const alongX = b.x1 - b.x0 > b.z1 - b.z0, W = alongX ? b.x1 - b.x0 : b.z1 - b.z0, H = b.y1 - b.y0, c = alongX ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2, U = alongX ? b.x0 : b.z0;
    const s = pool[turn++ % POOL], A = s.g.attributes, u0 = (alongX ? point.x : point.z) - U, v0 = point.y - b.y0;
    const push = direction.lengthSq() > 0.01 ? (alongX ? direction.z : direction.x) : 0, way = Math.abs(push) > 0.05 ? Math.sign(push) : Math.random() < 0.5 ? 1 : -1;
    let n = 0;
    /** Um caco: três pontos no plano do vidro (u, v). */
    const shard = (q, fixed, k = 1) => {
      if (n >= MAX) return;
      const cu = (q[0][0] + q[1][0] + q[2][0]) / 3, cv = (q[0][1] + q[1][1] + q[2][1]) / 3, du = cu - u0, dv = cv - v0, far = Math.hypot(du, dv), near = 1 / (0.35 + far), luck = Math.random();
      const delay = fixed ? 0 : Math.min(0.16, far * 0.045) * rnd(0.6, 1.2);
      const x = alongX ? U + cu : c, y = b.y0 + cv, z = alongX ? c : U + cu;
      if (fixed) { v.set(0, 0, 0); land[0] = 0; land[1] = 0; } else {
        const out = way * (rnd(0.35, 1.2) + near * rnd(0.5, 1.7)) * (luck < 0.16 ? -0.6 : 1) * k, side = du * near * rnd(0.6, 1.5) + rnd(-0.35, 0.35), up = dv * near * rnd(0.3, 1.1) + rnd(-0.2, 0.7);
        v.set(alongX ? side : out, up, alongX ? out : side); fall(p0.set(x, y, z));
      }
      const a = rnd(0, 6.283), turnBy = rnd(3, 13) * (Math.random() < 0.5 ? -1 : 1);
      for (let i = 0; i < 3; i++) {
        const o = n * 3 + i, ou = q[i][0] - cu, ov = q[i][1] - cv;
        A.position.setXYZ(o, x, y, z); A.aOff.setXYZ(o, alongX ? ou : 0, ov, alongX ? 0 : ou); A.aVel.setXYZ(o, v.x, v.y, v.z); A.aEdge.setXYZ(o, i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0); A.aSeed.setXYZW(o, delay, turnBy, a, luck); A.aFall.setXY(o, land[0], land[1]);
      }
      n++;
    };
    // Malha torta: cada quadrinho vira dois cacos.
    const nx = Math.min(13, Math.max(4, Math.round(W / 0.27))), ny = Math.min(8, Math.max(3, Math.round(H / 0.27))), P = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) P.push([(i + (i && i < nx ? rnd(-0.38, 0.38) : 0)) * W / nx, (j + (j && j < ny ? rnd(-0.38, 0.38) : 0)) * H / ny]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const e = j * (nx + 1) + i, [p, q, r, w] = [P[e], P[e + 1], P[e + nx + 2], P[e + nx + 1]]; if (Math.random() < 0.5) { shard([p, q, r]); shard([p, r, w]); } else { shard([p, q, w]); shard([q, r, w]); } }
    // Pontas presas na moldura, até a rodada acabar.
    for (const [l, put] of [[W, (e, d) => [e, d]], [W, (e, d) => [e, H - d]], [H, (e, d) => [d, e]], [H, (e, d) => [W - d, e]]]) for (let e = rnd(0, 0.2); e < l - 0.08;) { const w = Math.min(rnd(0.1, 0.24), l - e); if (Math.random() < 0.62) shard([put(e, 0), put(e + w, 0), put(e + w * rnd(0.2, 0.8), rnd(0.04, 0.13))], true); e += w + rnd(0, 0.12); }
    // Farelo que brilha, do lugar do tiro.
    for (let i = 0; i < 34; i++) { const e = Math.min(W, Math.max(0, u0 + rnd(-0.3, 0.3))), d = Math.min(H, Math.max(0, v0 + rnd(-0.3, 0.3))), r = rnd(0.012, 0.03), a = rnd(0, 6.283); shard([0, 2.2, 4.1].map((q) => [e + Math.cos(a + q) * r, d + Math.sin(a + q) * r]), false, 1.7); }
    for (const k in SIZES) A[k].needsUpdate = true;
    s.g.setDrawRange(0, n * 3); s.n = n; s.t = 0; s.m.material.uniforms.uTime.value = 0; s.m.visible = true;
  }
  const p0 = new THREE.Vector3();

  bus.on('glassBreak', (e) => { if (!e.quiet && camera.position.distanceTo(e.point) < FAR) shatter(e); });
  const clear = () => { for (const s of pool) s.m.visible = false; };
  bus.on('glassMend', clear);

  const chest = new THREE.Vector3(), run = new THREE.Vector3();
  return {
    update(dt) {
      for (const s of pool) if (s.m.visible) s.m.material.uniforms.uTime.value = s.t += dt;
      // Pular contra a janela também quebra: ninguém fica preso dentro de casa.
      const p = player.state, speed = Math.hypot(p.velocity.x, p.velocity.z);
      if (!p.onGround && speed > 2.5 && p.alive !== false && world.panes.length) {
        run.set(p.velocity.x / speed, 0, p.velocity.z / speed);
        for (const h of [0.5, 1.2]) { chest.copy(p.position); chest.y += h; if (world.raycast(chest, run, 0.62 + speed * dt, hit)) world.smash(hit, run); }
      }
    },
    reset: clear, get live() { return pool.filter((s) => s.m.visible).length; }, pool,
  };
}
