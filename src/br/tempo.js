// Tempo do Battle Royale: chuva, nuvem de passagem e tempestade. Só números, tirados da semente da partida, então todas as telas têm o mesmo céu. Os raios são sorteio do dono da sala.
import { lottery } from './regras.js';
const soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const RAMP = 14; // s para a chuva engrossar e para ir embora
export const BURN = 26; // s que a árvore atingida leva queimando até sobrar o tronco

/** O tempo de uma partida: lista de chuvas { kind: 'nuvem' | 'chuva' | 'tempestade', from, to, r, x, z, dx, dz, hard }. Vazia: céu limpo. */
export function forecast(seed, mode) {
  const rnd = lottery((seed ^ 0x5bd1e995) >>> 0), long = mode.zone.close, luck = rnd(), out = [], turn = () => rnd() * 6.2832;
  const add = (kind, from, last, r, speed, hard) => { const a = turn(), miss = kind === 'nuvem' ? rnd() * 150 - 75 : rnd() * 80 - 40, half = speed * last / 2; out.push({ kind, from, to: from + last, r, dx: Math.cos(a) * speed, dz: Math.sin(a) * speed, x: -Math.cos(a) * half - Math.sin(a) * miss, z: -Math.sin(a) * half + Math.cos(a) * miss, hard }); };
  const span = (rnd() * 0.5 + 0.75) * Math.min(120, long * 0.42); // por volta de 2 minutos na partida cheia
  if (luck < 0.2) return out;
  if (luck < 0.45) { const n = 1 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) add('nuvem', 35 + rnd() * long * 0.5, 60 + rnd() * 50, 60 + rnd() * 45, 2.2 + rnd() * 2, 0.55 + rnd() * 0.2); return out; }
  add(luck < 0.74 ? 'chuva' : 'tempestade', 35 + rnd() * long * 0.32, span, 285, 0.5, luck < 0.74 ? 0.75 : 1); // raio de 285 m: uns 80% da ilha
  if (rnd() < 0.4) add('nuvem', Math.min(long * 0.8, out[0].to + 15), 50, 70, 3, 0.55);
  return out;
}
/** Onde está cada chuva no instante t: { x, z, r, k: força de 0 a 1 }. */
export function rainAt(list, t, out = []) {
  out.length = 0; for (const f of list) { if (t < f.from || t > f.to) continue; const u = t - f.from; out.push({ x: f.x + f.dx * u, z: f.z + f.dz * u, r: f.r, k: f.hard * soft(0, RAMP, u) * soft(0, RAMP, f.to - t), storm: f.kind === 'tempestade' }); } return out;
}
/** Força da chuva num ponto. */
export function rainOn(now, x, z) { let k = 0; for (const c of now) k = Math.max(k, c.k * (1 - soft(c.r * 0.86, c.r, Math.hypot(x - c.x, z - c.z)))); return k; }
/** Quanto de água já juntou num ponto, de 0 a 1: enche em uns 40 s de chuva cheia e depois da chuva fica lá, secando bem devagar. */
export function wetness(list, x, z, t, step = 4) {
  let w = 0; const now = []; for (let s = 0; s < t; s += step) { const k = rainOn(rainAt(list, s, now), x, z); w = Math.min(1, Math.max(0, w + step * (k > 0.05 ? k / 40 : -1 / 420))); } return w;
}
