// O que viaja na rede: conferência do que chega de fora e o pacote compacto de posições. Puro: roda em node.
// Tudo que vem da rede é dado de estranho: número fora da faixa, texto comprido ou campo torto vira nada, nunca erro.
import { CONFIG } from '../config.js';

export const GUNS = Object.keys(CONFIG.weapons); // a posição na lista é o número da arma no pacote
const gunAt = new Map(GUNS.map((id, i) => [id, i]));
export const F = { crouch: 1, ground: 2, aim: 4, alive: 8, scope: 256, left: 512 }; // scope: luneta aberta; left: canhoto. Os mesmos números em br/rede.js
/** O que esta pessoa mostra aos outros além da pose: luneta aberta e mão da arma. */
export const hasScope = (id) => !!(CONFIG.weapons[id]?.scope || CONFIG.weapons[id]?.optic); // snipers, Galil e Parafal; SG 553 e AUG miram pela óptica
export const seen = (player, weapons) => (weapons.scoped || (weapons.ads > 0.6 && hasScope(weapons.id)) ? F.scope : 0) | (player.lefty ? F.left : 0);
export const ACT = { miss: 0, world: 1, body: 2, reload: 3, quick: 4, heavy: 5 }; // tiro (até onde foi), recarga e golpes de faca
const MAX_ACTS = 6, HEAD = 14, SPOT = 256; // SPOT: partes por metro
const TAU = Math.PI * 2;

export const isObject = (m) => !!m && typeof m === 'object' && !Array.isArray(m) && !ArrayBuffer.isView(m);
/** Número finito dentro da faixa, ou null. */
export const num = (v, lo = -1e6, hi = 1e6) => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
export const str = (v, max = 64) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
/** Três números com módulo até `lim`, ou null. */
export const vec = (a, lim = 200) => (Array.isArray(a) && a.length === 3 && a.every((v) => num(v, -lim, lim) !== null) ? a : null);
export const own = (o, k) => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined);
export const weapon = (id) => own(CONFIG.weapons, id);
export const r2 = (v) => Math.round(v * 100) / 100;
export const r3 = (v) => Math.round(v * 1000) / 1000;
export const pack3 = (v) => [r3(v.x), r3(v.y), r3(v.z)];
/** Texto de chat e nome: sem controle nem marcas invisíveis de direção. */
export const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim().slice(0, max);

// ---------- Posições ----------
/**
 * Uma pose: { time (ms, 16 bits), x, y, z, yaw, pitch, flags, gun, acts: [{ kind, gun, x, y, z }] }. 14 bytes, mais 8 por tiro.
 * Subida: [1, rodada, pose]. Descida: [2, rodada, quantas, (vaga, pose)...]. A rodada (8 bits) descarta posição atrasada da rodada anterior.
 */
const sizeOf = (p) => HEAD + Math.min(p.acts?.length ?? 0, MAX_ACTS) * 8;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const far = (v) => clamp(Math.round(v * SPOT), -32768, 32767);
function write(d, o, p) {
  d.setUint16(o, p.time & 0xffff); d.setInt16(o + 2, far(p.x)); d.setInt16(o + 4, far(p.y)); d.setInt16(o + 6, far(p.z));
  d.setInt16(o + 8, Math.round((p.yaw - TAU * Math.round(p.yaw / TAU)) / Math.PI * 32767)); d.setInt8(o + 10, clamp(Math.round(p.pitch * 80), -127, 127));
  d.setUint8(o + 11, (p.flags & 15) | (p.flags >> 4 & 48)); d.setUint8(o + 12, gunAt.get(p.gun) ?? 0);
  const n = Math.min(p.acts?.length ?? 0, MAX_ACTS); d.setUint8(o + 13, n); o += HEAD;
  for (let i = 0; i < n; i++, o += 8) { const a = p.acts[i]; d.setUint8(o, a.kind); d.setUint8(o + 1, gunAt.get(a.gun) ?? 0); d.setInt16(o + 2, far(a.x)); d.setInt16(o + 4, far(a.y)); d.setInt16(o + 6, far(a.z)); }
  return o;
}
function read(d, o, len, out) {
  if (o + HEAD > len) return -1;
  const gun = d.getUint8(o + 12), n = d.getUint8(o + 13);
  if (gun >= GUNS.length || n > MAX_ACTS || o + HEAD + n * 8 > len) return -1;
  const p = { time: d.getUint16(o), x: d.getInt16(o + 2) / SPOT, y: d.getInt16(o + 4) / SPOT, z: d.getInt16(o + 6) / SPOT, yaw: d.getInt16(o + 8) / 32767 * Math.PI, pitch: d.getInt8(o + 10) / 80, flags: (d.getUint8(o + 11) & 15) | (d.getUint8(o + 11) & 48) << 4, gun: GUNS[gun], acts: null };
  o += HEAD;
  if (n) p.acts = [];
  for (let i = 0; i < n; i++, o += 8) { const g = d.getUint8(o + 1), kind = d.getUint8(o); if (g >= GUNS.length || kind > 5) return -1; p.acts.push({ kind, gun: GUNS[g], x: d.getInt16(o + 2) / SPOT, y: d.getInt16(o + 4) / SPOT, z: d.getInt16(o + 6) / SPOT }); }
  out.pose = p;
  return o;
}
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export function packUp(round, pose) { const b = new Uint8Array(2 + sizeOf(pose)); b[0] = 1; b[1] = round; write(view(b), 2, pose); return b; }
export function readUp(b) {
  if (!(b instanceof Uint8Array) || b[0] !== 1) return null;
  const out = {};
  return read(view(b), 2, b.length, out) === b.length ? { round: b[1], pose: out.pose } : null;
}
/** list: [{ slot, pose }] */
export function packDown(round, list) {
  let n = 3; for (const e of list) n += 1 + sizeOf(e.pose);
  const b = new Uint8Array(n), d = view(b); b[0] = 2; b[1] = round; b[2] = list.length;
  let o = 3; for (const e of list) { b[o] = e.slot; o = write(d, o + 1, e.pose); }
  return b;
}
export function readDown(b) {
  if (!(b instanceof Uint8Array) || b[0] !== 2 || b.length < 3 || b.length > 1200) return null;
  const list = [], d = view(b), out = {};
  let o = 3;
  for (let i = 0; i < b[2]; i++) { if (o >= b.length) return null; const slot = b[o]; o = read(d, o + 1, b.length, out); if (o < 0) return null; list.push({ slot, pose: out.pose }); }
  return { round: b[1], list };
}
/** a é mais novo que b? Relógio de 16 bits que dá a volta. */
export const newer = (a, b) => { const d = (a - b) & 0xffff; return d > 0 && d < 0x8000; };
