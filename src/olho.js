// Olho esbugalhado de quem está com a luneta aberta (pedido do Nando): o olho que mira salta para fora do óculos. Só os outros veem; não entra na hitbox.
import * as THREE from 'three';
import { matte } from './look.js';

const R = 0.046, OUT = new THREE.Vector3(0.036, 0.158, -0.137); // raio (uns 40% da largura da cabeça) e lugar no osso da cabeça
const SKIN = { enemy: 0xc98f6d, ally: 0xd2a07c };
let kit = null;

/** Globo pintado: branco com veias finas, íris verde-acinzentada, pupila e brilho. u = ângulo em volta do olhar, v = 1 na frente e 0 atrás. */
function paint() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), M = S / 2, TAU = Math.PI * 2;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const disc = (r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(M, M, r, 0, TAU); g.fill(); };
  const white = g.createRadialGradient(M, M, 20, M, M, M); white.addColorStop(0, '#ffffff'); white.addColorStop(0.62, '#fbf8f3'); white.addColorStop(0.84, '#efd9cf'); white.addColorStop(1, '#d79a8a'); g.fillStyle = white; g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  for (let i = 0; i < 15; i++) { // veias: nascem na borda e somem antes da íris
    let a = (i + rnd() * 0.7) / 15 * TAU, r = M * 0.99; const end = M * (0.58 + rnd() * 0.2); g.strokeStyle = `rgba(196,62,54,${0.25 + rnd() * 0.25})`; g.lineWidth = 1 + rnd() * 1.1; g.beginPath(); g.moveTo(M + Math.cos(a) * r, M + Math.sin(a) * r);
    while (r > end) { r -= 7; a += (rnd() - 0.5) * 0.13; g.lineTo(M + Math.cos(a) * r, M + Math.sin(a) * r); } g.stroke();
  }
  const I = M * 0.33; disc(I + 3, 'rgba(40,46,42,.35)'); disc(I, '#39463f');
  const iris = g.createRadialGradient(M, M, I * 0.35, M, M, I * 0.94); iris.addColorStop(0, '#b9b98a'); iris.addColorStop(0.4, '#8fa389'); iris.addColorStop(1, '#5d7a74'); disc(I * 0.92, iris);
  for (let i = 0; i < 70; i++) { const a = i / 70 * TAU + rnd() * 0.05, r0 = I * (0.42 + rnd() * 0.1), r1 = I * (0.7 + rnd() * 0.2); g.strokeStyle = i % 2 ? 'rgba(236,238,206,.4)' : 'rgba(35,52,46,.35)'; g.lineWidth = 1 + rnd(); g.beginPath(); g.moveTo(M + Math.cos(a) * r0, M + Math.sin(a) * r0); g.lineTo(M + Math.cos(a) * r1, M + Math.sin(a) * r1); g.stroke(); }
  disc(I * 0.45, '#0b0c0d');
  const spark = (x, y, r, k) => { const q = g.createRadialGradient(x, y, r * 0.4, x, y, r); q.addColorStop(0, `rgba(255,255,255,${k})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  spark(M - I * 0.42, M - I * 0.46, I * 0.34, 1); spark(M + I * 0.4, M + I * 0.42, I * 0.16, 0.75);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function build() {
  const ball = new THREE.SphereGeometry(R, 20, 14).rotateX(-Math.PI / 2), p = ball.attributes.position, uv = ball.attributes.uv; // polo da frente em -Z
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y) || 1, a = Math.acos(Math.min(1, Math.max(-1, -p.getZ(i) / R))) / Math.PI, d = Math.min(0.5, a * 0.8); uv.setXY(i, 0.5 - x / r * d, 0.5 + y / r * d); }
  // Pálpebras: casca de pele em volta do globo, aberta na frente, mais descida em cima, com a borda grossa.
  const W = 22, H = 6, pos = [], idx = [];
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
    const a = i / W * Math.PI * 2, up = Math.sin(a), edge = 1.12 - 0.2 * Math.max(0, up) + 0.06 * Math.max(0, -up), k = j / H; // ângulo a partir da frente onde a pele começa
    const t = j === H ? edge + 0.03 : 2.5 + (edge - 2.5) * Math.min(1, k * 1.18), r = R * (j === H ? 0.985 : 1.075 + 0.05 * Math.sin(Math.PI * k) + (j === H - 1 ? 0.035 : 0));
    pos.push(Math.cos(a) * Math.sin(t) * r, up * Math.sin(t) * r, -Math.cos(t) * r);
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i, b = a + W + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const lid = new THREE.BufferGeometry(); lid.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lid.setIndex(idx); lid.computeVertexNormals();
  const map = paint();
  return { ball, lid, white: matte(0xffffff, { unique: true, map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22 }), skin: Object.fromEntries(Object.entries(SKIN).map(([k, c]) => [k, matte(c, { unique: true, side: THREE.DoubleSide })])) };
}

/** Um por boneco, criado na primeira vez que ele mira. bone: osso da cabeça. */
export function createEye(bone, team) {
  kit ??= build();
  const root = new THREE.Group(), ball = new THREE.Mesh(kit.ball, kit.white), lid = new THREE.Mesh(kit.lid, kit.skin[team] ?? kit.skin.enemy);
  root.name = 'olho'; root.add(ball, lid); root.visible = false; bone.add(root); ball.raycast = lid.raycast = () => {};
  let size = 0, v = 0, t = 0;
  return {
    root,
    get size() { return size; },
    /** side: 1 olho direito, -1 esquerdo. */
    open(side) { root.position.set(OUT.x * side, OUT.y, OUT.z); root.rotation.y = -0.1 * side; },
    shut() { size = v = 0; root.visible = false; },
    update(dt, on) {
      if (!on && !root.visible) return;
      for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); v += (((on ? 1 : 0) - size) * (on ? 420 : 700) - v * (on ? 17 : 44)) * h; size += v * h; } // salta com um balanço de mola; fecha seco
      if (!on && size < 0.06) { this.shut(); return; }
      t += dt; const s = Math.max(size, 0.05);
      root.visible = true; root.scale.set(s, s, s * (1 + 0.12 * (s - 1))); ball.rotation.set(Math.sin(t * 5.3) * 0.045 + Math.sin(t * 13.1) * 0.02, Math.sin(t * 4.1 + 1) * 0.05, 0); // a íris treme de concentração
    },
  };
}
