// Relevo da ilha: malha de alturas em quadrados de T metros, cada um com dois triângulos. O mesmo desenho serve para pisar, atirar e mostrar.
// Só números: funciona fora do navegador. O mar fica em SEA; embaixo do relevo (y perto de 0) cabem as salas subterrâneas.
export const T = 4, HALF = 356, N = HALF * 2 / T, SEA = 4, BED = 2.95; // BED: fundo do mar e dos rios; de pé, a cabeça fica fora da água
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, soft = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Ruído suave de 0 a 1. */
export function noise(x, y) {
  const i = Math.floor(x), k = Math.floor(y), u = soft(x - i), v = soft(y - k);
  return mix(mix(hash(i, k), hash(i + 1, k), u), mix(hash(i, k + 1), hash(i + 1, k + 1), u), v);
}
export function toLine(line, x, z) { // distância até uma linha quebrada
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
  }
  return best;
}

/**
 * plan: { shore(x, z) → metros para dentro da praia, hills: [x, z, altura, largura], pads: [x, z, raio, altura, borda], rivers: [linhas], roads: [linhas], holes: [{x0,x1,z0,z1}] }.
 * pads são os lugares planos onde ficam as construções; holes, as bocas das escadas para baixo da terra.
 */
export function createTerrain(plan) {
  const S = N + 1, h = new Float32Array(S * S), cut = new Uint8Array(N * N);
  function shape(x, z) {
    const shore = plan.shore(x, z);
    let y = 6.4 + noise(x * 0.028 + 9, z * 0.028 + 4) * 3 + noise(x * 0.09, z * 0.09) * 0.5;
    for (const [hx, hz, up, wide] of plan.hills) { const d = Math.hypot(x - hx, z - hz) / wide; if (d < 1) y += up * soft(1 - d); }
    for (const [px, pz, rad, at, edge] of plan.pads) { const k = 1 - soft((Math.hypot(x - px, z - pz) - rad) / edge); if (k > 0) y = mix(y, at, k); }
    y = mix(BED, y, soft((shore + 4) / 20));
    for (const line of plan.rivers) { const d = toLine(line, x, z); if (d < 13) y = Math.min(y, mix(BED, y, soft((d - 4) / 9))); }
    let mouth = 1; for (const o of plan.holes) mouth = Math.min(mouth, soft(Math.hypot(Math.max(0, o.x0 + 2 - x, x - o.x1), Math.max(0, o.z0 - z, z - o.z1)) / T)); // a saída da escada fica livre: casa vizinha não levanta terra na frente dela
    for (const [[fx, fz, at], w, d, deg] of plan.flats ?? []) { // chão nivelado embaixo de cada construção, com folga de um quadrado da malha
      const X = x - fx, Z = z - fz; if (Math.abs(X) > 32 || Math.abs(Z) > 32) continue; const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), k = 1 - soft((Math.hypot(Math.max(0, Math.abs(X * c - Z * s) - w / 2), Math.max(0, Math.abs(X * s + Z * c) - d / 2)) - 4.6) / 8); if (k > 0) y = mix(y, Math.max(at, SEA + 1.4), k * mouth);
    }
    return y;
  }
  for (let k = 0; k < S; k++) for (let i = 0; i < S; i++) h[k * S + i] = shape(i * T - HALF, k * T - HALF);
  for (const o of plan.holes) for (let k = (o.z0 + HALF) / T; k < (o.z1 + HALF) / T; k++) for (let i = (o.x0 + HALF) / T; i < (o.x1 + HALF) / T; i++) cut[k * N + i] = 1;

  const cell = (v) => clamp(Math.floor((v + HALF) / T), 0, N - 1);
  /** Altura do chão. Sobre um buraco devolve 0. */
  function height(x, z) {
    const i = cell(x), k = cell(z); if (cut[k * N + i]) return 0;
    const u = clamp((x + HALF) / T - i, 0, 1), v = clamp((z + HALF) / T - k, 0, 1), o = k * S + i, a = h[o], b = h[o + 1], c = h[o + S], d = h[o + S + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); // divide pela diagonal b–c
  }
  /** Altura em que se apoia quem está em y: bem abaixo do chão é uma sala subterrânea, e o piso dela é 0. */
  function base(x, z, y) { const g = height(x, z); return g - y > 1.3 && below(x, z, y) ? 0 : g; }
  /** Só as escadas e as salas secretas têm piso embaixo da terra. No resto da ilha, quem entrar no chão volta para cima dele. */
  function below(x, z, y) { for (const o of plan.holes) if (z > o.z0 - 2.4 && z < o.z1 + 2.4 && x > o.x0 - 8.8 && x < o.x1 + 0.3) return x > o.x0 - 0.45 ? z > o.z0 - 0.45 && z < o.z1 + 0.45 : y < 3.4; return false; }
  const out = { t: 0, nx: 0, ny: 1, nz: 0 };
  /** Primeiro ponto em que o raio entra no chão vindo de cima, ou null. */
  function ray(ox, oy, oz, dx, dy, dz, max) {
    let i = Math.floor((ox + HALF) / T), k = Math.floor((oz + HALF) / T), t0 = 0;
    const si = dx > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1, ti = dx ? T / Math.abs(dx) : Infinity, tk = dz ? T / Math.abs(dz) : Infinity;
    let ni = dx ? ((i + (dx > 0 ? 1 : 0)) * T - HALF - ox) / dx : Infinity, nk = dz ? ((k + (dz > 0 ? 1 : 0)) * T - HALF - oz) / dz : Infinity;
    while (t0 <= max) {
      const t1 = Math.min(ni, nk, max);
      if (i >= 0 && i < N && k >= 0 && k < N) {
        if (!cut[k * N + i]) {
          const o = k * S + i, a = h[o], b = h[o + 1], c = h[o + S], d = h[o + S + 1], y0 = oy + dy * t0, y1 = oy + dy * t1;
          if (Math.min(y0, y1) <= Math.max(a, b, c, d)) for (let s = 0; s < 2; s++) { // os dois triângulos: y = p + gx·u + gz·v
            const gx = (s ? d - c : b - a) / T, gz = (s ? d - b : c - a) / T, x0 = i * T - HALF, z0 = k * T - HALF, p = s ? b + c - d : a;
            const f = oy - (p + (ox - x0) * gx + (oz - z0) * gz), g = dy - dx * gx - dz * gz;
            if (g >= 0) continue; // saindo do chão, ou por baixo dele
            const t = -f / g; if (t < t0 - 1e-6 || t > t1 + 1e-6 || t < 0 || t >= max) continue;
            const u = (ox + dx * t - x0) / T, v = (oz + dz * t - z0) / T;
            if (s ? u + v < 1 - 1e-6 : u + v > 1 + 1e-6) continue;
            const l = 1 / Math.hypot(gx, 1, gz); out.t = t; out.nx = -gx * l; out.ny = l; out.nz = -gz * l;
            return out;
          }
        }
      } else if ((i < 0 && si < 0) || (i >= N && si > 0) || (k < 0 && sk < 0) || (k >= N && sk > 0)) return null;
      if (t1 === Infinity || t1 >= max) return null;
      t0 = t1; if (ni < nk) { ni += ti; i += si; } else { nk += tk; k += sk; }
    }
    return null;
  }
  return { height, base, below, ray, h, cut, plan, road: (x, z) => { let d = Infinity; for (const l of plan.roads) d = Math.min(d, toLine(l, x, z)); return d; } };
}
