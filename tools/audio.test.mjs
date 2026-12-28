// Mede cada som gerado (sem navegador). Uso: node tools/audio.test.mjs [-v]
import { SOUNDS, RATE, synthesize } from '../src/sounds.js';
const bank = new Map(); let bytes = 0, bad = 0, slowest = 0, slow = '';
const fail = (m) => { bad++; console.log('FALHA', m); };
const it = synthesize((n, v, ch) => { if (!bank.has(n)) bank.set(n, []); bank.get(n)[v] = ch; bytes += ch.length * ch[0].length * 4; });
const T0 = performance.now(); let calls = 0;
for (;;) { const a = performance.now(); const r = it.next(); const d = performance.now() - a; if (d > slowest) { slowest = d; slow = [...bank.keys()].pop(); } calls++; if (r.done) break; }
const total = performance.now() - T0;
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let s = 2; s <= n; s <<= 1) for (let k = 0; k < s / 2; k++) { const c = Math.cos(-2 * Math.PI * k / s), d = Math.sin(-2 * Math.PI * k / s); for (let i = k; i < n; i += s) { const j = i + s / 2, x = re[j] * c - im[j] * d, y = re[j] * d + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
export function measure(c) {
  let p = 0, e = 0, dc = 0; for (const x of c) { if (!Number.isFinite(x)) return { nan: true }; p = Math.max(p, Math.abs(x)); e += x * x; dc += x; }
  const n = 32768, re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < Math.min(n, c.length); i++) re[i] = c[i]; fft(re, im);
  let a = 0, b = 0; const bands = new Array(9).fill(0); for (let i = 1; i < n / 2; i++) { const w = re[i] ** 2 + im[i] ** 2, f = i * RATE / n; a += Math.sqrt(w) * f; b += Math.sqrt(w); bands[Math.max(0, Math.min(8, Math.floor(Math.log2(f / 45))))] += w; }
  let acc = 0, t90 = 0; for (let i = 0; i < c.length; i++) { acc += c[i] ** 2; if (acc > e * 0.95) { t90 = i / RATE; break; } }
  const sum = bands.reduce((x, y) => x + y); return { peak: p, rms: Math.sqrt(e / c.length), energy: e, dc: dc / c.length, centroid: a / b, t95: t90, bands: bands.map((x) => x / sum) };
}
const M = new Map();
for (const s of SOUNDS) for (const [v, chs] of bank.get(s.name).entries()) for (const c of chs) {
  const m = measure(c); if (v === 0) M.set(s.name, m);
  if (m.nan) { fail(s.name + ' NaN'); continue; }
  if (m.peak > 1 || m.peak < 0.05) fail(`${s.name} pico ${m.peak}`);
  if (Math.abs(m.dc) > 0.002) fail(`${s.name} DC ${m.dc}`);
  if (c[0] || Math.abs(c[c.length - 1]) > 1e-4) fail(`${s.name} pontas ${c[0]} ${c[c.length - 1]}`);
  if (v === 0 && c === chs[0] && (process.argv.includes('-v') || /^shot|^tail/.test(s.name))) console.log(s.name.padEnd(18), `${(c.length / RATE).toFixed(2)}s pico ${m.peak.toFixed(2)} rms ${m.rms.toFixed(3)} centro ${m.centroid.toFixed(0)}Hz t95 ${(m.t95 * 1000).toFixed(0)}ms`);
}
// Tiros distintos: diferença de espectro (bandas de oitava, dB) + duração + energia
const guns = [...M.keys()].filter((k) => k.startsWith('shot.')); let least = [1e9];
for (const a of guns) for (const b of guns) if (a < b) {
  const x = M.get(a), y = M.get(b); const d = Math.sqrt(x.bands.reduce((s, q, i) => s + (Math.sqrt(q) - Math.sqrt(y.bands[i])) ** 2, 0)) + Math.abs(Math.log2(x.t95 / y.t95)) * 0.3 + Math.abs(Math.log2(x.centroid / y.centroid)) * 0.3;
  if (d < least[0]) least = [d, a, b]; if (d < 0.25) fail(`${a} e ${b} parecidos: ${d.toFixed(2)}`);
}
console.log('par de tiros mais próximo', least);
// Modo Destruição: tudo que o contrato pede existe; a C4 dura e pesa mais que a granada; o bip tem caixa e sala, não é onda pura
for (const n of ['drop', 'fall.heavy', 'fall.light', 'fall.bomb', 'pick', 'c4.plant', 'c4.armed', 'c4.beep', 'c4.defuse', 'c4.defuse.kit', 'alert.plant', 'alert.end', 'c4.cut', 'c4.body', 'c4.tail', 'c4.debris', 'win', 'lose', 'round.start', 'round.live', 'hurt', 'hurt.head', 'die']) if (!M.has(n)) fail('falta o som ' + n);
{ // toda arma do CONFIG tem tiro, cauda, recarga, saque e, se for de ferrolho, abrir e fechar
  const { CONFIG } = await import('../src/config.js');
  for (const [id, w] of Object.entries(CONFIG.weapons)) if (w.kind === 'gun') for (const n of [`shot.${id}`, `tail.${id}`, `equip.${id === 'python' ? id : w.category}`, ...['start', 'magout', 'magin', 'bolt', 'end', ...(w.boltTime ? ['open', 'close'] : [])].map((p) => `${id}.${p}`)]) if (!M.has(n)) fail('falta o som ' + n);
}
for (const n of ['fall.rifle', 'fall.smg']) if (!M.has(n)) fail('falta o som ' + n);
const low = (n) => (M.get(n).bands[0] + M.get(n).bands[1]) * M.get(n).energy; if (!(M.get('c4.body').t95 > M.get('boom.body').t95 * 1.8 && low('c4.body') > low('boom.body') * 1.8)) fail('explosão da C4 menor que a da granada');
{ const b = bank.get('c4.beep')[0][0], e = (a, z) => { let s = 0; for (let i = Math.floor(a * RATE); i < z * RATE; i++) s += b[i] ** 2; return Math.sqrt(s / ((z - a) * RATE)); }, room = e(0.13, 0.3) / e(0.01, 0.08); if (!(room > 0.03 && room < 0.4)) fail(`sala do bip ${room}`); if (Math.max(...M.get('c4.beep').bands) > 0.985) fail('bip é uma onda pura'); }
console.log(`${SOUNDS.length} sons, ${[...bank.values()].flat().length} variações, ${(bytes / 1e6).toFixed(1)} MB; síntese ${total.toFixed(0)} ms em ${calls} fatias, maior ${slowest.toFixed(1)} ms (depois de ${slow})`);
console.log(bad ? `${bad} falhas` : 'TUDO OK'); process.exitCode = bad ? 1 : 0;
