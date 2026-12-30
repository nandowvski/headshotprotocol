// Battle Royale pela rede. O dono da sala roda servidor.js e os bots; os outros têm um espelho com a mesma cara, alimentado pelos avisos dele.
// Tudo que chega é dado de estranho: o que não confere vira nada, nunca erro.
import { CONFIG } from '../config.js';
import { GUNS, clean, isObject, num, r2, str, weapon } from '../net/wire.js';
import * as R from './regras.js';
import { forecast } from './tempo.js';

export const FL = { crouch: 1, ground: 2, aim: 4, alive: 8, down: 16, sky: 32, chute: 64, hide: 128, scope: 256, left: 512 }; // os dois últimos viajam no byte da arma (menos de 64 armas)
export const RATE = 20, STATE_RATE = 4, NEAR = 140, HOLD = 120; // posições e placar por segundo; m do que vai sempre; s que quem caiu da internet tem para voltar
const STATES = ['air', 'play', 'down', 'wait', 'out'], SPOT = 64, TAU = Math.PI * 2, HEAD = 15, MAX_ACTS = 6, FULL = 1000;
const gunAt = new Map(GUNS.map((id, i) => [id, i])), clamp = (v, a, b) => Math.min(Math.max(v, a), b), far = (v) => clamp(Math.round(v * SPOT), -32768, 32767);

// ---------- Posições: [tipo, partida, quantas, (vaga, pose)...]. Subida leva uma só; descida, as que interessam a cada um ----------
export function packPoses(kind, serial, list) {
  let n = 3; for (const e of list) n += HEAD + Math.min(e.acts?.length ?? 0, MAX_ACTS) * 8;
  const b = new Uint8Array(n), d = new DataView(b.buffer); b[0] = kind; b[1] = serial; b[2] = list.length; let o = 3;
  for (const { slot, pose: p, acts } of list) {
    const k = Math.min(acts?.length ?? 0, MAX_ACTS);
    b[o] = slot; d.setUint16(o + 1, p.time & 0xffff); d.setInt16(o + 3, far(p.x)); d.setInt16(o + 5, far(p.y)); d.setInt16(o + 7, far(p.z)); d.setInt16(o + 9, Math.round((p.yaw - TAU * Math.round(p.yaw / TAU)) / Math.PI * 32767)); d.setInt8(o + 11, clamp(Math.round(p.pitch * 80), -127, 127)); b[o + 12] = p.flags; b[o + 13] = (gunAt.get(p.gun) ?? gunAt.get('none')) | (p.flags >> 2 & 192); b[o + 14] = k; o += HEAD;
    for (let i = 0; i < k; i++, o += 8) { const a = acts[i]; b[o] = a.kind; b[o + 1] = gunAt.get(a.gun) ?? 0; d.setInt16(o + 2, far(a.x)); d.setInt16(o + 4, far(a.y)); d.setInt16(o + 6, far(a.z)); }
  }
  return b;
}
export function readPoses(b, kind, serial) {
  if (!(b instanceof Uint8Array) || b.length < 3 || b.length > 1400 || b[0] !== kind || b[1] !== (serial & 255)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), list = []; let o = 3;
  for (let i = 0; i < b[2]; i++) {
    if (o + HEAD > b.length) return null; const gun = b[o + 13] & 63, n = b[o + 14]; if (gun >= GUNS.length || n > MAX_ACTS || o + HEAD + n * 8 > b.length) return null;
    const e = { slot: b[o], pose: { time: d.getUint16(o + 1), x: d.getInt16(o + 3) / SPOT, y: d.getInt16(o + 5) / SPOT, z: d.getInt16(o + 7) / SPOT, yaw: d.getInt16(o + 9) / 32767 * Math.PI, pitch: d.getInt8(o + 11) / 80, flags: b[o + 12] | (b[o + 13] & 192) << 2, gun: GUNS[gun] }, acts: [] }; o += HEAD;
    for (let k = 0; k < n; k++, o += 8) { if (b[o] > 5 || b[o + 1] >= GUNS.length) return null; e.acts.push({ kind: b[o], gun: GUNS[b[o + 1]], x: d.getInt16(o + 2) / SPOT, y: d.getInt16(o + 4) / SPOT, z: d.getInt16(o + 6) / SPOT }); }
    list.push(e);
  }
  return o === b.length ? list : null;
}

// ---------- Itens em poucas letras ----------
const KINDS = ['gun', 'knife', 'ammo', 'med', 'vest', 'helmet', 'device', 'nade'];
const short = (it) => [it.id, KINDS.indexOf(it.kind), it.what, it.n ?? it.mag ?? (it.left === undefined ? 0 : r2(it.left)), r2(it.x), r2(it.y), r2(it.z), r2(it.yaw)];
function long([id, k, what, v, x, y, z, yaw]) { const kind = KINDS[k], it = { id, kind, what, x, y, z, yaw }; if (kind === 'ammo') it.n = v; if (kind === 'gun' || kind === 'knife') it.mag = v; if (kind === 'vest' && v) it.left = v; it.tier = R.itemTier(it); return it; }

// ---------- Pedidos de quem joga, conferidos pelo dono ----------
const xyz = (v) => (isObject(v) && [v.x, v.y, v.z].every((q) => num(q, -1000, 1000) !== null) ? { x: v.x, y: v.y, z: v.z } : undefined), int = (v, hi = 1e9) => (Number.isInteger(v) && v >= 0 && v <= hi ? v : null), hasOwn = Object.hasOwn;
function spot(m, p, reach = 7) { const q = xyz(m); return q && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < reach && Math.abs(q.y - p.pos.y) < 30 ? q : { x: p.pos.x, y: p.pos.y, z: p.pos.z }; }
export function cleanGoods(list) {
  const out = []; for (const g of Array.isArray(list) ? list.slice(0, 40) : []) {
    if (!isObject(g) || typeof g.what !== 'string') continue; const w = weapon(g.what);
    if (g.kind === 'gun' && w?.kind === 'gun') out.push({ kind: 'gun', what: g.what, mag: clamp(num(g.mag) ?? 0, 0, w.mag) }); else if (g.kind === 'knife' && CONFIG.slots.knife.includes(g.what)) out.push({ kind: 'knife', what: g.what, mag: 1 });
    else if (g.kind === 'ammo' && hasOwn(R.CALIBERS, g.what) && int(g.n, 2000)) out.push({ kind: 'ammo', what: g.what, n: g.n }); else if (g.kind === 'med' && hasOwn(R.SUPPLIES, g.what)) out.push({ kind: 'med', what: g.what }); else if (g.kind === 'nade' && hasOwn(R.NADES, g.what)) out.push({ kind: 'nade', what: g.what });
  }
  return out;
}
const PARTS_OF = ['head', 'torso', 'arm', 'thigh', 'leg'], ASK = {
  ground: () => ({}), skip: () => null,
  hit(m) { const w = weapon(m.weapon); if (!w || !str(m.to, 80) || !PARTS_OF.includes(m.part)) return null; const most = w.kind === 'gun' ? (m.part === 'head' ? 200 : R.bodyDamage(m.weapon, m.part, 0)) : 200; return { to: m.to, weapon: m.weapon, part: m.part, amount: clamp(num(m.amount) ?? 0, 0, most), distance: num(m.distance, 0, 1000) ?? 0, how: num(m.how, 0, 9) ?? 0, walls: num(m.walls, 0, 9) ?? 0, point: xyz(m.point), direction: xyz(m.direction), n: int(m.n) ?? 0 }; },
  take: (m) => (int(m.item) === null ? null : { item: m.item, swap: m.swap === true, n: int(m.n) ?? undefined }),
  drop: (m, p) => ({ goods: cleanGoods(m.goods), last: m.last === true, ...spot(m, p, m.last ? 60 : 7) }),
  strip: (m, p) => ({ what: m.what, ...spot(m, p) }),
  chest: (m) => (int(m.i, 200) === null ? null : { i: m.i }), crate: (m) => (int(m.i, 20) === null ? null : { i: m.i }),
  heal: (m) => (typeof m.what === 'string' && hasOwn(R.SUPPLIES, m.what) ? { what: m.what } : null),
  help: (m) => (str(m.to, 80) ? { to: m.to, on: m.on === true } : null), device: (m) => ({ to: str(m.to, 80) ?? undefined, on: m.on !== false }), tumble: (m) => (num(m.h, 0, 400) === null ? null : { h: m.h }),
  ping(m) { const q = xyz(m); return q && { ...q, kind: ['lugar', 'inimigo', 'item'].includes(m.kind) ? m.kind : 'lugar', name: clean(m.name, 40) }; },
  panel: (m) => ({ pit: int(m.pit, 40) ?? -1, code: str(m.code, 4) ?? '' }), nuke: (m) => ({ code: str(m.code, 4) ?? '' }),
};
/** Pedido limpo, ou null. */
export function cleanAsk(m, p) { if (!isObject(m) || typeof m.type !== 'string' || !hasOwn(ASK, m.type)) return null; const a = ASK[m.type](m, p); return a && { ...a, type: m.type }; }
/** O que a pessoa carrega, guardado pelo dono para ela voltar sem perder nada. */
export function cleanSave(d) {
  if (!isObject(d)) return null; const gun = (g) => (Array.isArray(g) && weapon(g[0])?.kind === 'gun' ? [g[0], clamp(num(g[1]) ?? 0, 0, weapon(g[0]).mag)] : null), out = { one: gun(d.one), two: gun(d.two), knife: CONFIG.slots.knife.includes(d.knife) ? d.knife : null, pool: {}, bag: {}, nades: {} };
  for (const k in R.CALIBERS) out.pool[k] = int(d.pool?.[k], 5000) ?? 0; for (const k in R.SUPPLIES) out.bag[k] = Math.min(int(d.bag?.[k], 50) ?? 0, R.SUPPLIES[k].max); for (const k in R.NADES) out.nades[k] = Math.min(int(d.nades?.[k], 50) ?? 0, R.NADES[k].max); return out;
}
export function goodsOf(s) { const l = []; if (!s) return l; for (const g of [s.one, s.two]) if (g) l.push({ kind: 'gun', what: g[0], mag: g[1] }); if (s.knife) l.push({ kind: 'knife', what: s.knife }); for (const k in s.pool) if (s.pool[k]) l.push({ kind: 'ammo', what: k, n: s.pool[k] }); for (const k in s.bag) for (let i = 0; i < s.bag[k]; i++) l.push({ kind: 'med', what: k }); for (const k in s.nades) for (let i = 0; i < s.nades[k]; i++) l.push({ kind: 'nade', what: k }); return l; }
/** Granada jogada por outra pessoa: números conferidos, ou null. p: onde ela está. */
export function cleanThrow(m, p) {
  const v = (l, hi) => (Array.isArray(l) && l.length === 3 && l.every((q) => num(q, -hi, hi) !== null) ? { x: l[0], y: l[1], z: l[2] } : null), o = v(m.o, 1000), d = v(m.d, 1.01), w = v(m.v, 40); if (!o || !d || !w || !hasOwn(R.NADES, m.id) || (m.s !== 'long' && m.s !== 'short')) return null;
  const l = Math.hypot(d.x, d.y, d.z); return Math.abs(l - 1) > 0.05 || (p && Math.hypot(o.x - p.x, o.y - p.y - 1.4, o.z - p.z) > 6) ? null : { id: m.id, s: m.s, o, d, v: w };
}

// ---------- Dono ----------
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), vests = (v) => (v ? { kind: v.kind, left: r2(v.left) } : null);
/** slots: ids na ordem das vagas; poseOf(id): a posição de agora, ou null. */
export function createHost({ transport, self, server, slots, serial, meta, poseOf }) {
  const guests = new Map(), told = new Map(); let poseIn = 0, stateIn = 0, beat = 0, pingIn = 0;
  for (const id of slots) if (id !== self && !server.actors.get(id).bot) guests.set(id, { id, live: false, off: 0, gone: false, acts: new Map(), last: null, seen: 0, sent: new Map(), save: null, slot: slots.indexOf(id) });
  const each = (fn) => { for (const g of guests.values()) if (g.live) fn(g); };
  function wants(e, g) {
    const p = server.actors.get(g.id), mate = (id) => server.actors.get(id)?.team === p.team;
    if (e.type === 'hurt') { const v = server.actors.get(e.id); return e.by === g.id || mate(e.id) || flat(v.pos, (p.state === 'out' && server.actors.get(g.eye)?.pos) || p.pos) < 120; } if (e.type === 'ping') return e.team === p.team; if (e.type === 'heal' || e.type === 'gear') return mate(e.id); return e.type !== 'land';
  }
  const word = (e) => (e.type === 'items' ? { type: 'items', from: e.from, list: e.list.map(short) } : e.type === 'taken' ? { type: 'taken', item: e.item, by: e.by, part: e.part, n: e.it.n, vest: vests(e.vest), helmet: e.helmet, device: e.device } : e.type === 'hurt' ? { ...e, amount: r2(e.amount), vest: vests(e.vest) } : e);
  function start(g) {
    const p = server.actors.get(g.id), f = server.plane;
    const burnt = server.burnt.map(([i, t]) => [i, r2(t)]); transport.send(g.id, { k: 'go', burnt, n: serial, ...meta, size: server.modeId, people: server.list.map((q) => [q.id, q.name, q.team, q.bot ? 1 : 0, STATES.indexOf(q.state), Math.round(q.hp), q.kills, q.assists, Math.round(q.damage), q.place, vests(q.vest), q.helmet, r2(q.pos.x), r2(q.pos.y), r2(q.pos.z)]),
      time: r2(server.time), warm: r2(server.warm), phase: server.phase, seed: server.seed, craters: [...server.craters, ...server.bombs.filter((b) => !b.roof).map((b) => [b.x, b.z])].map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]), last: server.last, plane: { x: f.x, z: f.z, dx: f.dx, dz: f.dz, speed: f.speed, y: f.y, long: f.long }, vaults: server.panels.map((v) => (v ? (v.open ? 2 : 1) : 0)), computer: server.computer, code: server.code, chests: server.chests.map((c) => [c.tier, c.open ? 1 : 0]), crates: server.crates,
      me: { ...mine(p), state: p.state, sky: !!(g.last && g.last.flags & FL.sky), pos: g.last ? { x: g.last.x, y: g.last.y, z: g.last.z, yaw: g.last.yaw } : null, save: g.save } }, false);
    const all = [...server.items.values()]; for (let i = 0; i < all.length; i += 150) transport.send(g.id, { k: 'it', n: serial, l: all.slice(i, i + 150).map(short), end: i + 150 >= all.length }, false);
    g.live = true; g.off = 0; g.sent.clear(); g.acts.clear(); told.delete(g.id);
  }
  const mine = (p) => ({ hp: Math.round(p.hp), boost: r2(p.boost), left: r2(p.left), full: p.full ?? 0, vest: vests(p.vest), helmet: p.helmet, device: p.device, helped: r2(p.helped) });
  function poses() {
    beat++; const now = performance.now(), all = slots.map((id, slot) => ({ slot, id, pose: poseOf(id, now), p: server.actors.get(id) }));
    each((g) => {
      const p = server.actors.get(g.id), eye = p.state === 'out' ? server.actors.get(g.eye) : null, eyes = p.state === 'out' ? [...server.list.filter((q) => q.team === p.team && q.state !== 'out').map((q) => q.pos), ...(eye ? [eye.pos] : [])] : [p.pos]; let list = [], size = 3;
      for (const e of all) {
        if (e.id === g.id || !e.pose || e.p.state === 'out' || e.p.state === 'wait') continue; const o = guests.get(e.id); if (o && g.sent.get(e.id) === o.seen) continue; // posição de gente: só quando chegou uma nova
        const close = eyes.some((q) => flat(q, e.pose) < NEAR); if (!close && (beat + e.slot) % 5) continue; if (o) g.sent.set(e.id, o.seen);
        const acts = close ? g.acts.get(e.slot) : null; g.acts.delete(e.slot); size += HEAD + (acts?.length ?? 0) * 8; if (size > FULL) { transport.send(g.id, packPoses(4, serial, list), true); list = []; size = 3 + HEAD + (acts?.length ?? 0) * 8; } list.push({ slot: e.slot, pose: e.pose, acts });
      }
      if (list.length) transport.send(g.id, packPoses(4, serial, list), true);
    });
  }
  function states() {
    const rows = server.list.map((q, i) => [i, STATES.indexOf(q.state), Math.round(q.hp), q.kills, q.assists, Math.round(q.damage), q.place, q.ping ?? -1, q.helmet ? 1 : 0]);
    each((g) => { let old = told.get(g.id); if (!old) told.set(g.id, old = []); const l = rows.filter((r, i) => { const t = r.join(); if (old[i] === t) return false; old[i] = t; return true; }); transport.send(g.id, { k: 's', n: serial, t: r2(server.time), w: r2(server.warm), l, me: mine(server.actors.get(g.id)) }, false); });
  }
  return {
    guests, start,
    tell(e) { if (!guests.size) return; let w = null; each((g) => { if (wants(e, g)) transport.send(g.id, { k: 'e', n: serial, e: w ??= word(e) }, false); }); },
    all(m) { each((g) => transport.send(g.id, m, false)); },
    /** Tiro, recarga ou golpe de alguém: vai junto da próxima posição dele. */
    act(id, a) { const slot = slots.indexOf(id); each((g) => { if (g.id === id) return; let l = g.acts.get(slot); if (!l) g.acts.set(slot, l = []); if (l.length < MAX_ACTS) l.push(a); }); },
    pose(id, b) { const g = guests.get(id), l = g && readPoses(b, 3, serial); if (!l || l.length !== 1) return null; const { pose, acts } = l[0]; if (g.last) { const d = (pose.time - g.last.time) & 0xffff; if (!d || d >= 0x8000) return null; } g.last = pose; g.seen++; return { pose, acts }; },
    lost(id) { const g = guests.get(id); if (g) { g.live = false; } },
    update(dt) {
      if ((poseIn -= dt) <= 0) { poseIn = Math.max(poseIn + 1 / Math.min(RATE, transport.rate), 0); poses(); } if ((stateIn -= dt) <= 0) { stateIn = 1 / STATE_RATE; states(); }
      if ((pingIn -= dt) <= 0) { pingIn = 1.5; for (const g of guests.values()) { const ms = transport.rtt(g.id); server.actors.get(g.id).ping = ms === null ? null : Math.round(ms); } server.actors.get(self).ping = 0; }
      for (const g of guests.values()) if (!g.live && !g.gone && (g.off += dt) > HOLD) { g.gone = true; const p = server.actors.get(g.id), goods = goodsOf(g.save); if (goods.length && p.state !== 'out') server.handle(g.id, { type: 'drop', last: true, goods, x: p.pos.x, y: p.pos.y, z: p.pos.z }); server.quit(g.id); }
    },
    /** Saiu da sala por vontade própria: não espera os dois minutos. */
    leave(id) { const g = guests.get(id); if (g && !g.gone) { g.live = false; g.off = HOLD; } },
    get waiting() { let n = 0; for (const g of guests.values()) if (!g.live && !g.gone) n++; return n; },
  };
}

// ---------- Espelho: a mesma cara de servidor.js para quem não é o dono ----------
/** m: a mensagem 'go' do dono; place(id): Vector3 de cada um; send(m): pedido ao dono; emit: avisos para a tela. */
export function createMirror({ m, info, me, place, send, emit }) {
  const mode = R.MODES[m.size] ?? R.MODES.big, actors = new Map(), items = new Map(), zone = { x: 0, z: 0, r: 999 }, last = { x: num(m.last?.x) ?? 0, z: num(m.last?.z) ?? 0 };
  let time = num(m.time, 0, 1e5) ?? 0, warm = num(m.warm, 0, 200) ?? 0, phase = ['warm', 'play', 'end'].includes(m.phase) ? m.phase : 'play'; const asked = new Map();
  for (const r of m.people.slice(0, 40)) { const [id, name, team, bot, st, hp, kills, assists, damage, at, vest, helmet, x, y, z] = r; const pos = place(id); pos.set(num(x) ?? 0, num(y) ?? 0, num(z) ?? 0); actors.set(id, { id, name: clean(name, 24) || 'Jogador', team, bot: !!bot, pos, state: STATES[st] ?? 'air', hp: num(hp, 0, 100) ?? 100, kills, assists, damage, place: at, vest: gear(vest), helmet: helm(helmet), device: 0, boost: 0, lived: 0, left: 0, full: 0, helper: null, helped: 0, shield: 0, ping: null }); }
  function gear(v) { return isObject(v) && hasOwn(R.VESTS, v.kind) ? { kind: v.kind, left: num(v.left, 0, 999) ?? 0 } : null; } function helm(h) { return typeof h === 'string' && hasOwn(R.HELMETS, h) ? h : ''; }
  let computer = xyz(m.computer); const seed = int(m.seed, 2 ** 32) ?? 1, weather = forecast(seed, mode), burnt = (Array.isArray(m.burnt) ? m.burnt.slice(0, 30) : []).filter((b) => Array.isArray(b) && info.trees?.[b[0]] && num(b[1], 0, 1e5) !== null), red = { x: 0, z: 0, r: 0, on: false }, craters = (Array.isArray(m.craters) ? m.craters.slice(0, 700) : []).filter((c) => Array.isArray(c) && num(c[0], -4000, 4000) !== null && num(c[1], -4000, 4000) !== null).map(([x, z]) => [x / 10, z / 10]);
  const list = [...actors.values()], own = actors.get(me), chests = info.chests.map((c, i) => ({ ...c, i, tier: clamp(m.chests?.[i]?.[0] ?? 0, 0, 2), open: !!m.chests?.[i]?.[1] })).slice(0, m.chests?.length ?? 0), crates = (m.crates ?? []).map((c) => ({ ...c })), panels = info.pits.map((_, i) => (m.vaults?.[i] ? { open: m.vaults[i] === 2 } : null));
  function private_(q) { own.hp = num(q.hp, 0, 100) ?? own.hp; own.boost = num(q.boost, 0, 999) ?? 0; own.left = num(q.left, 0, 999) ?? 0; own.full = num(q.full, 0, 99) ?? 0; own.vest = gear(q.vest); own.helmet = helm(q.helmet); own.device = int(q.device, 20) ?? 0; }
  private_(m.me ?? {}); own.state = STATES.includes(m.me?.state) ? m.me.state : own.state;
  const add = (l) => l.map(long).filter((it) => it.kind && typeof it.what === 'string').map((it) => { items.set(it.id, it); return it; });
  const ON = { // muda o espelho antes de a tela saber
    items(e) { e.list = add(e.list); },
    taken(e) { const it = items.get(e.item); if (!it) return false; e.it = { ...it }; if (e.part) { it.n -= e.n; e.it.n = e.n; } else items.delete(e.item); const p = actors.get(e.by); if (p) { p.vest = gear(e.vest); p.helmet = helm(e.helmet); p.device = e.device; } },
    airdrop(e) { crates.push({ i: e.i, x: e.x, y: e.y, z: e.z, land: e.land, open: false }); }, crate(e) { if (crates[e.i]) crates[e.i].open = true; }, chest(e) { if (!chests[e.i]) return false; chests[e.i].open = true; },
    hurt(e) { const p = actors.get(e.id); if (!p) return false; p.hp = e.hp; p.vest = gear(e.vest); },
    down(e) { const p = actors.get(e.id); if (!p) return false; p.state = 'down'; p.hp = R.DOWN_LIFE; p.left = p.full = e.left; p.helper = null; p.helped = 0; },
    up(e) { const p = actors.get(e.id); if (!p) return false; p.state = 'play'; p.hp = e.hp; p.left = 0; if (p.helper) p.helper.helping = null; p.helper = null; p.helped = 0; },
    help(e) { const p = actors.get(e.id), q = actors.get(e.by); if (!p) return false; if (p.helper) p.helper.helping = null; p.helper = e.on ? q ?? null : null; p.helped = 0; p.tool = !!(e.on && e.tool); if (q) q.helping = e.on ? p.id : null; },
    kill(e) { const k = actors.get(e.killer); if (k) k.kills++; return actors.has(e.victim); },
    dead(e) { const p = actors.get(e.id); if (!p) return false; p.state = e.back ? 'wait' : 'out'; p.left = 4; p.hp = 0; p.vest = null; p.helmet = ''; p.device = 0; p.boost = 0; p.helper = null; if (!e.back) p.lived = time; },
    back(e) { const p = actors.get(e.id); if (!p) return false; p.state = 'air'; p.hp = 100; },
    panel(e) { const v = panels[e.pit]; if (!v) return false; if (e.ok) v.open = true; }, heal(e) { const p = actors.get(e.id); if (!p) return false; p.hp = e.hp; p.boost = e.boost; }, gear(e) { const p = actors.get(e.id); if (p) p.device = e.device; },
    takeoff() { phase = 'play'; warm = 0; }, bolt(e) { const q = [e.x, e.y, e.z].every((v) => num(v, -1000, 1000) !== null); if (!q) return false; e.tree = info.trees?.[e.tree] ? e.tree : -1; if (e.tree >= 0) burnt.push([e.tree, time]); }, nuke() {}, ping() {}, bomb(e) { const q = xyz(e); if (!q || num(e.t, 0, 1e5) === null) return false; if (!e.roof && craters.length < 700) craters.push([q.x, q.z]); }, computer(e) { computer = xyz(e); if (!computer) return false; },
    end(e) { phase = 'end'; for (const r of e.table) { const p = actors.get(r.id); if (p) { p.place = r.place; p.kills = r.kills; p.assists = r.assists; p.damage = r.damage; p.lived = r.lived; } } },
  };
  return {
    actors, list, items, chests, crates, panels, zone, red, craters, weather, burnt, seed, inRed: (p) => red.on && Math.hypot(p.x - red.x, p.z - red.z) < red.r + 6, last, plane: { ...m.plane, t: time }, code: String(m.code ?? '').slice(0, 4), get computer() { return computer; }, mode, mirror: true, add,
    get time() { return time; }, get phase() { return phase; }, get warm() { return warm; }, get free() { return time < R.FREE_TIME; },
    get alive() { let n = 0; for (const p of list) if (p.state !== 'out') n++; return n; }, get teamsAlive() { return new Set(list.filter((p) => p.state !== 'out').map((p) => p.team)).size; },
    handle(id, q) {
      if (id !== me || phase !== 'play') return; if (q.type === 'ground') own.state = 'play';
      if (q.type === 'help' || q.type === 'device') { const key = `${q.type}${q.to}${q.on}`; if (time - (asked.get(key) ?? -9) < 0.4) return; asked.set(key, time); } send(q);
    },
    event(e) { if (!isObject(e) || typeof e.type !== 'string' || !hasOwn(ON, e.type)) return; if (ON[e.type](e) !== false) emit(e); },
    state(s) {
      const t = num(s.t, 0, 1e5); if (t !== null) time = Math.abs(t - time) > 0.6 ? t : time + (t - time) * 0.15; if (phase === 'warm') warm = num(s.w, 0, 200) ?? warm;
      for (const r of Array.isArray(s.l) ? s.l : []) { const p = list[r[0]]; if (!p) continue; if (p !== own) { p.state = STATES[r[1]] ?? p.state; p.hp = r[2]; p.helmet ||= r[8] ? 'epico' : ''; if (!r[8]) p.helmet = ''; } p.kills = r[3]; p.assists = r[4]; p.damage = r[5]; p.place = r[6]; p.ping = r[7] < 0 ? null : r[7]; }
      if (isObject(s.me)) { const hp = own.hp; private_(s.me); if (own.state === 'wait' || own.state === 'out') own.hp = hp; const q = own.state === 'down' ? own : own.helping && actors.get(own.helping); if (q === own && q.helper) q.helped = num(s.me.helped, 0, 99) ?? q.helped; }
    },
    update(dt) {
      if (phase === 'warm') { warm = Math.max(0, warm - dt); return; } if (phase !== 'play') return; time += dt; R.zoneAt(time, mode, last, zone); R.redAt(time, mode, seed, last, red); if (own.boost > 0) own.boost = Math.max(0, own.boost - dt);
      for (const p of list) if (p.state === 'down') { if (p.helper) p.helped = Math.min(p.tool ? R.DEVICE.time : R.RAISE, p.helped + dt); else if (!(red.on && Math.hypot(p.pos.x - red.x, p.pos.z - red.z) < red.r + 6)) p.left = Math.max(0, p.left - dt); }
    },
  };
}
