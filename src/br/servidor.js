// Quem manda na partida do Battle Royale. Roda no navegador do dono da sala (ou aqui mesmo, contra bots) e não desenha nada:
// recebe pedidos por handle(id, msg) e avisa todo mundo por emit(evento). Posição de cada um é lida de actor.pos.
import * as R from './regras.js';
import { forecast, rainAt, rainOn } from './tempo.js';

const REACH = 3.2; // m para pegar coisas (com folga da rede)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * info: o da ilha; mode: 'big' | 'mini'; people: [{ id, name, team, bot, pos }]; ground(x, z): altura do chão.
 * parts: o que está ligado (baús, ficar caído, aparelhos, sala secreta, computador nuclear).
 * warm: s de sala de espera na praia antes de o avião decolar (aviso takeoff).
 * past: a partida anterior neste navegador, { x, z } de onde a zona fechou e bolt se um raio acertou alguém: a zona muda de lugar e o raio não se repete.
 * Estados de cada um: air (avião ou queda), play, down (caído), wait (vai renascer), out (fora da partida).
 */
export function createServer({ info, mode: modeId, people, seed, ground, emit, parts = R.PARTS, warm = 0, past = null }) {
  const mode = R.MODES[modeId], rnd = R.lottery(seed), actors = new Map(), items = new Map();
  let time = 0, next = 1, phase = warm > 0 ? 'warm' : 'play', dropN = 0, placed = people.length, won = null;
  const say = (type, more) => emit({ type, ...more });
  for (const p of people) actors.set(p.id, { ...p, hp: 100, state: 'air', vest: null, helmet: '', device: 0, boost: 0, kills: 0, assists: 0, damage: 0, place: 0, lived: 0, left: 0, tick: 0, hurt: new Map(), helper: null, helped: 0, lastBy: null, shield: 0 });
  const list = [...actors.values()], teams = [...new Set(list.map((a) => a.team))];

  // ---------- Sorteios da partida ----------
  const last = { x: 0, z: 0 }; // onde a zona termina: qualquer lugar em terra firme, longe de onde terminou na partida anterior (Nando, 30/12)
  for (let i = 0; i < 90; i++) { const a = rnd() * 6.283, r = 250 * Math.sqrt(rnd()), x = Math.cos(a) * r, z = Math.sin(a) * r; if ([[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]].some(([p, q]) => ground(x + p, z + q) < 5.4) || (past && Math.hypot(x - past.x, z - past.z) < 150)) continue; last.x = x; last.z = z; break; }
  const zone = { x: 0, z: 0, r: 999 }, code = R.nuclearCode(rnd);
  const panels = info.pits.map(() => null); // só os bunkers sorteados têm sala: { tries, lock, open }; os outros são parede
  if (parts.secret) { const free = info.pits.map((_, i) => i); for (let n = R.vaults(rnd); n > 0; n--) panels[free.splice(Math.floor(rnd() * free.length), 1)[0]] = { tries: 0, lock: 0, open: false }; }
  let computer = null; // surge aos PC_TIME
  const angle = rnd() * 6.283, side = (rnd() - 0.5) * 144, plane = { x: Math.cos(angle) * -468 - Math.sin(angle) * side, z: Math.sin(angle) * -468 + Math.cos(angle) * side, dx: Math.cos(angle), dz: Math.sin(angle), speed: 25, y: 128, long: 936 };

  // ---------- Zona vermelha ----------
  const red = { x: 0, z: 0, r: 0, on: false }, bombs = [], craters = []; let bombIn = 0;
  const inRed = (p) => red.on && Math.hypot(p.x - red.x, p.z - red.z) < red.r + 6;
  function raid(dt) {
    R.redAt(time, mode, seed, last, red);
    if (red.on && (bombIn -= dt) <= 0) { // cai dentro do círculo, já contando com o quanto ele anda
      bombIn += mode.red.every * (0.6 + rnd() * 0.8); const w = R.redAt(time + R.BOMB.fall, mode, seed, last), q = rnd() * 6.283, r = w.r * Math.sqrt(rnd()), x = w.x + Math.cos(q) * r, z = w.z + Math.sin(q) * r, low = ground(x, z), y = Math.max(low, ground.top?.(x, z) ?? low);
      const b = { x, y, z, t: time + R.BOMB.fall, roof: y > low + 0.8 || low < 4.2 }; bombs.push(b); say('bomb', { ...b });
    }
    while (bombs.length && bombs[0].t <= time) { const b = bombs.shift(); if (!b.roof && craters.length < 700) craters.push([b.x, b.z]); burst(b); }
  }
  /** Bomba: perto é queda na hora; mais longe machuca menos. Debaixo de um teto ninguém se machuca. */
  function burst(b) {
    for (const p of list) {
      if (p.state !== 'play' || Math.abs(p.pos.y - b.y) > 6) continue; const d = flat(p.pos, b); if (d > R.BOMB.reach || ground.covered?.(p.pos)) continue;
      hurt(p, null, 'bomba', 'torso', d < R.BOMB.kill ? 999 : R.BOMB.hurt * (1 - (d - R.BOMB.kill) / (R.BOMB.reach - R.BOMB.kill)), { direction: { x: (p.pos.x - b.x) / (d || 1), y: 0.3, z: (p.pos.z - b.z) / (d || 1) } });
    }
  }

  // ---------- Tempestade ----------
  const weather = forecast(seed, mode), rain = [], burnt = [], bolts = { wait: 4, hits: past?.bolt ? 0 : 1 }; // hits: no máximo 1 pessoa atingida a cada 2 partidas
  /** Raios: a maioria só no céu; alguns numa árvore, que pega fogo; muito raro em alguém, e nunca embaixo de um teto. */
  function thunder(dt) {
    rainAt(weather, time, rain); const s = rain.find((c) => c.storm && c.k > 0.55); if (!s || (bolts.wait -= dt) > 0) return; bolts.wait = 3.5 + rnd() * 7; const luck = rnd();
    if (bolts.hits > 0 && luck < 0.16) { // quase sempre gente; bot, só de vez em quando
      const l = list.filter((p) => p.state === 'play' && !(p.shield > 0) && rainOn(rain, p.pos.x, p.pos.z) > 0.4 && !ground.covered?.(p.pos)), who = l.filter((p) => !p.bot), q = who.length ? who : rnd() < 0.15 ? l : [], p = q[Math.floor(rnd() * q.length)];
      if (p) { bolts.hits--; say('bolt', { x: p.pos.x, y: p.pos.y, z: p.pos.z, tree: -1, on: p.id }); hurt(p, null, 'raio', 'torso', R.BOLT, {}); return; }
    }
    if (luck < 0.5 && burnt.length < 9 && info.trees) for (let k = 0; k < 40; k++) { const i = Math.floor(rnd() * info.trees.length), t = info.trees[i]; if (t.kind === 'palm' && k < 30 || rainOn(rain, t.x, t.z) < 0.4 || burnt.some((b) => b[0] === i)) continue; burnt.push([i, time]); say('bolt', { x: t.x, y: t.y + 5 * t.s, z: t.z, tree: i }); return; }
    const q = rnd() * 6.283, d = s.r * Math.sqrt(rnd()); say('bolt', { x: s.x + Math.cos(q) * d, y: 90 + rnd() * 25, z: s.z + Math.sin(q) * d, tree: -1 });
  }

  // ---------- Itens ----------
  function put(it, x, y, z, spread = 0) {
    const id = next++; let dx = 0, dz = 0;
    if (spread) for (let k = 0; k < 6; k++) { const w = spread * 2.1 + k * 1.05, r = 0.55; dx = Math.cos(w) * r; dz = Math.sin(w) * r; if (!ground.free || ground.free(x + dx, y, z + dz)) break; dx = dz = 0; } // não nasce dentro de parede ou móvel
    const o = { ...it, id, x: x + dx, y, z: z + dz, yaw: (id * 2.4) % 6.283, tier: R.itemTier(it) };
    items.set(id, o); return o;
  }
  const spill = (goods, x, y, z, shift = 0, from = null) => { const made = goods.map((it, i) => put(it, x, y, z, i + 1 + shift)); if (time > 0) say('items', { list: made, from }); return made; };
  const tierAt = (region) => info.regions[region]?.tier ?? 0;
  {
    const rooms = new Map(); for (const s of parts.chests ? info.loot : [...info.loot, ...info.chests]) { if (!s.room) { spill(R.openLoot(rnd), s.x, s.y, s.z); continue; } if (!rooms.has(s.room)) rooms.set(s.room, []); rooms.get(s.room).push(s); }
    const piles = R.houseLoot([...rooms.values()].map((l) => ({ region: l[0].region, tier: tierAt(l[0].region), x: l[0].x, z: l[0].z })), rnd); let h = 0;
    for (const spots of rooms.values()) { const at = Math.floor(rnd() * spots.length); piles[h++].forEach((goods, i) => { const s = spots[(at + i) % spots.length], turn = Math.floor(i / spots.length); spill(goods, s.x, s.y, s.z, turn * 2.5); }); }
  }
  const chests = !parts.chests ? [] : info.chests.map((c, i) => ({ ...c, i, tier: R.chestTier(tierAt(c.region), rnd), open: false }));
  if (parts.devices) { // sorteados pela ilha inteira, cada um numa casa diferente e longe do anterior (Nando, 30/12); os dos drops são à parte
    const homes = new Map(); for (const s of info.loot) if (s.room) (homes.get(s.room) ?? homes.set(s.room, []).get(s.room)).push(s); const free = [...homes.values()], used = [];
    while (used.length < R.DEVICES && free.length) { let best = 0, top = -1; for (let k = 0; k < 6; k++) { const i = Math.floor(rnd() * free.length), s = free[i][0], d = used.reduce((m, u) => Math.min(m, dist(u, s)), 999); if (d > top) { top = d; best = i; } } const [l] = free.splice(best, 1), s = l[Math.floor(rnd() * l.length)]; used.push(s); put({ kind: 'device', what: 'device' }, s.x, s.y, s.z, 5); }
  }
  const crates = [];

  // ---------- Vida ----------
  const mates = (p) => list.filter((q) => q !== p && q.team === p.team);
  const free = () => time < R.FREE_TIME;
  const standing = (q) => q.state === 'play' || q.state === 'air';
  function credit(p, by, weapon, extra) {
    const k = by && by !== p && by.team !== p.team ? by : p.lastBy;
    if (k && k !== p) { k.kills++; for (const [q, d] of p.hurt) if (q !== k && d >= 35 && q.team !== p.team) { q.assists++; } }
    p.hurt.clear(); p.lastBy = null;
    say('kill', { killer: k?.id ?? null, victim: p.id, weapon, down: false, ...extra });
  }
  function knock(p, by, weapon, info2) {
    p.state = 'down'; p.hp = R.DOWN_LIFE; p.tick = 0; p.helper = null; p.lastBy = by && by !== p ? by : p.lastBy; p.downWeapon = weapon;
    const team = mates(p).some(standing); p.left = p.full = team ? (free() ? 30 : 15) : 15;
    say('down', { id: p.id, by: by?.id ?? null, weapon, left: p.left, team, ...info2 });
  }
  function fall(p, by, weapon, extra = {}) { // acabou: volta de paraquedas nos primeiros minutos, ou está fora
    credit(p, by, weapon ?? p.downWeapon ?? '', extra);
    if (p.helper) stopHelp(p); if (p.helping) stopHelp(actors.get(p.helping)); const back = free() && !extra.final, loot = []; p.vest?.left > 0 && loot.push({ kind: 'vest', what: p.vest.kind, left: p.vest.left }); p.helmet && loot.push({ kind: 'helmet', what: p.helmet }); for (let i = 0; i < p.device; i++) loot.push({ kind: 'device', what: 'device' });
    if (p.bot && p.gun) { const c = R.caliber(p.gun); loot.push({ kind: 'gun', what: p.gun, mag: 20 }, { kind: 'ammo', what: c, n: R.AMMO_PACK[c] }, { kind: 'med', what: 'bandagem' }); }
    if (loot.length) spill(loot, p.pos.x, ground.under?.(p.pos) ?? p.pos.y, p.pos.z);
    p.vest = null; p.helmet = ''; p.device = 0; p.boost = 0; p.gun = ''; p.hp = 0;
    if (back) { p.state = 'wait'; p.left = 4; } else { p.state = 'out'; p.lived = time; }
    say('dead', { id: p.id, back, by: by?.id ?? p.lastBy?.id ?? null, weapon });
    if (!back) judge();
  }
  /** Uma equipe caiu inteira? Quem está só caído, sem ninguém de pé, não espera. */
  function judge() {
    if (phase !== 'play') return;
    for (const t of teams) { const all = list.filter((p) => p.team === t); if (all.some((p) => p.state === 'down') && !all.some((p) => standing(p) || p.state === 'wait') && !free()) for (const p of all) if (p.state === 'down' && !p.device) { p.left = Math.min(p.left, 0.01); } }
    const up = teams.filter((t) => list.some((p) => p.team === t && p.state !== 'out'));
    for (const t of teams) if (!up.includes(t)) { const all = list.filter((p) => p.team === t); if (!all[0].place) for (const p of all) p.place = up.length + 1; }
    if (up.length <= 1) finish(up[0] ?? list.reduce((x, y) => (y.lived > x.lived ? y : x)).team, 'last');
  }
  function finish(team, why, who = null) {
    if (phase !== 'play') return; phase = 'end'; won = team;
    const rest = teams.filter((t) => t !== team && !list.find((p) => p.team === t).place).sort((x, y) => sum(y) - sum(x));
    rest.forEach((t, i) => { for (const p of list) if (p.team === t) p.place = i + 2; });
    for (const p of list) { if (p.team === team) p.place = 1; if (p.state !== 'out') p.lived = time; }
    say('end', { team, why, who, table: list.map((p) => ({ id: p.id, name: p.name, team: p.team, bot: !!p.bot, place: p.place, kills: p.kills, assists: p.assists, damage: Math.round(p.damage), lived: Math.round(p.lived), points: R.pointsFor(p.place) + p.kills })) });
  }
  const sum = (t) => list.reduce((s, p) => s + (p.team === t ? p.kills : 0), 0);

  /** amount: antes do colete. Devolve o que tirou de verdade. */
  function hurt(p, by, weapon, part, amount, extra = {}) {
    if (phase !== 'play' || (p.state !== 'play' && p.state !== 'down') || p.shield > 0 || (by && by !== p && by.team === p.team)) return 0;
    let d = R.settle(weapon, part, amount, p.state === 'down' ? { vest: null, helmet: p.helmet } : p); d = Math.min(d, weapon === 'queda' ? Math.max(0, p.hp - 1) : p.hp);
    p.hp -= d; if (p.hp < 0.5) p.hp = 0;
    if (by && by !== p) { by.damage += d; p.hurt.set(by, (p.hurt.get(by) ?? 0) + d); p.lastBy = by; }
    const team = p.state === 'play' && parts.down && mates(p).some(standing), falls = p.hp <= 0 && (team || (p.state === 'play' && parts.down && p.device > 0)); // sozinho e sem aparelho não há por que esperar no chão
    if (p.helper && !p.tool) stopHelp(p); // levantar com a mão para quando alguém leva dano; o aparelho continua
    if (p.helping) { const q = actors.get(p.helping); if (q && !q.tool) stopHelp(q); }
    say('hurt', { id: p.id, by: by?.id ?? null, weapon, part, amount: d, hp: falls ? 1 : p.hp, vest: p.vest ? { ...p.vest } : null, state: p.state, ...extra });
    if (p.hp <= 0) { if (falls) knock(p, by, weapon, { part }); else fall(p, by, weapon, { part, ...extra }); }
    return d;
  }
  function stopHelp(p) { const q = p.helper; p.helper = null; p.helped = 0; p.tool = false; if (q) q.helping = null; say('help', { id: p.id, by: q?.id ?? null, on: false }); }
  function raise(p, hp, by, how) { p.state = 'play'; p.hp = hp; p.left = 0; p.helped = 0; p.tool = false; if (p.helper) p.helper.helping = null; p.helper = null; p.hurt.clear(); say('up', { id: p.id, hp, by: by?.id ?? null, how }); }

  // ---------- Pedidos ----------
  const near = (p, o, r = REACH) => dist(p.pos, o) < r;
  const actions = {
    ground(p) { if (p.state === 'air') { p.state = 'play'; p.shield = 0; say('land', { id: p.id }); } },
    hit(p, m) { const q = actors.get(m.to); if (q && p.state === 'play') return hurt(q, p, m.weapon, m.part, Math.min(m.amount, 200), { how: m.how, distance: m.distance, point: m.point, direction: m.direction, walls: m.walls, n: m.n }); },
    take(p, m) {
      const it = items.get(m.item); if (!it || p.state !== 'play' || !(p.bot || near(p, it))) return;
      if (it.kind === 'vest') { const old = p.vest; if (old && !m.swap && R.VESTS[old.kind].tier >= it.tier && old.left > (it.left ?? R.VESTS[it.what].wear)) return; p.vest = { kind: it.what, left: it.left ?? R.VESTS[it.what].wear }; if (old) spill([{ kind: 'vest', what: old.kind, left: old.left }], p.pos.x, it.y, p.pos.z); }
      if (it.kind === 'helmet') { const old = p.helmet; if (old === it.what) return; p.helmet = it.what; if (old) spill([{ kind: 'helmet', what: old }], p.pos.x, it.y, p.pos.z); }
      if (it.kind === 'ammo' && m.n > 0 && m.n < it.n) { it.n -= m.n; say('taken', { item: it.id, by: p.id, it: { ...it, n: m.n }, part: true, vest: p.vest, helmet: p.helmet, device: p.device }); return; } // só o que cabe no peso
      if (it.kind === 'device') p.device++;
      items.delete(it.id); say('taken', { item: it.id, by: p.id, it, vest: p.vest ? { ...p.vest } : null, helmet: p.helmet, device: p.device });
    },
    drop(p, m) { if (p.state === 'out' && !m.last) return; spill(m.goods.slice(0, 24).map((g) => ({ kind: g.kind, what: g.what, n: g.n, mag: g.mag, left: g.left })), m.x ?? p.pos.x, m.y ?? p.pos.y, m.z ?? p.pos.z, 0, p.id); },
    strip(p, m) { const k = m.what; if (p.state !== 'play' || (k !== 'vest' && k !== 'helmet') || !p[k]) return; spill([k === 'vest' ? { kind: k, what: p.vest.kind, left: p.vest.left } : { kind: k, what: p.helmet }], m.x, m.y, m.z, 0, p.id); p[k] = k === 'vest' ? null : ''; },
    chest(p, m) { const c = chests[m.i]; if (!c || c.open || p.state !== 'play' || !near(p, c)) return; c.open = true; say('chest', { i: c.i, by: p.id }); spill(R.chestLoot(c.tier, rnd), c.x + Math.sin(c.yaw) * -0.9, c.y, c.z - Math.cos(c.yaw) * 0.9); },
    crate(p, m) { const c = crates[m.i]; if (!c || c.open || c.land > time || p.state !== 'play' || !near(p, c, 4)) return; c.open = true; say('crate', { i: m.i, by: p.id }); R.dropLoot(parts).forEach((it, i, l) => { const a = i / l.length * 6.283, x = c.x + Math.cos(a) * 1.7, z = c.z + Math.sin(a) * 1.7; spill([it], x, ground(x, z) + 0.02, z); }); },
    heal(p, m) { const s = R.SUPPLIES[m.what]; if (!s || p.state !== 'play') return; if (s.heal) p.hp = Math.min(100, p.hp + s.heal); else p.boost = R.BOOST.time; say('heal', { id: p.id, hp: p.hp, what: m.what, boost: p.boost }); },
    help(p, m) { // começou ou largou de levantar alguém
      const q = actors.get(m.to); if (!q) return;
      if (!m.on) { if (q.helper === p) stopHelp(q); return; }
      if (q.state !== 'down' || q.team !== p.team || p.state !== 'play' || q.helper || !near(p, q.pos) || inRed(q.pos)) return; // na zona vermelha não dá: só depois que ela passa
      q.helper = p; q.helped = 0; q.tool = false; p.helping = q.id; say('help', { id: q.id, by: p.id, on: true });
    },
    tumble(p, m) { const d = R.fallDamage(m.h); if (d && p.state === 'play') hurt(p, null, 'queda', 'torso', d); }, // caiu de bem alto
    device(p, m) { // em si mesmo caído, ou num amigo caído ao lado: segura a tecla por 8 s e o aparelho só é gasto no fim
      const q = actors.get(m.to ?? p.id); if (q && m.on === false) { if (q.helper === p && q.tool) stopHelp(q); return; } if (!q || q.helper || p.helping || !p.device || q.state !== 'down' || q.team !== p.team || (q !== p && (p.state !== 'play' || !near(p, q.pos)))) return;
      q.helper = p; q.helped = 0; q.tool = true; p.helping = q.id; say('help', { id: q.id, by: p.id, on: true, tool: true });
    },
    ping(p, m) { say('ping', { id: p.id, team: p.team, kind: m.kind, x: m.x, y: m.y, z: m.z, name: m.name }); },
    panel(p, m) {
      const at = info.pits[m.pit], panel = panels[m.pit]; if (!panel || panel.open || time < panel.lock || p.bot || p.pos.y > at.y - 2 || flat(p.pos, at.door) > 5) return;
      if (String(m.code) !== '420') { if (++panel.tries % 3 === 0) { panel.lock = time + 8; } say('panel', { ok: false, by: p.id, pit: m.pit, lock: Math.max(0, panel.lock - time) }); return; }
      panel.open = true; say('panel', { ok: true, by: p.id, pit: m.pit }); const { wear, guns } = R.vaultLoot(Math.max(1, list.length ? Math.max(...teams.map((t) => list.filter((q) => q.team === t).length)) : 1), rnd), o = at.room, list2 = [];
      wear.forEach((it, i) => { const side = i % 2 ? 1 : -1, k = i >> 1, n = wear.length / 2; list2.push(put(it, o.x + (k - (n - 1) / 2) * 0.95, o.y + 0.78, o.z + side * 2.85)); }); // coletes numa bancada, capacetes na outra
      guns.forEach((l, i) => { const z = o.z + (i ? 0.95 : -0.95); l.forEach((it, k) => { list2.push(put(it, o.x - 2.95 + (k ? 0.75 : 0), o.y + (k ? 0 : 0.78), z + (k ? (k - 1.5) * 0.4 : 0))); }); }); say('items', { list: list2 });
    },
    nuke(p, m) {
      if (!computer || p.bot || phase !== 'play' || p.state !== 'play' || !near(p, computer, 4)) return;
      if (String(m.code).toUpperCase() !== code) { say('nuke', { ok: false, by: p.id }); return; }
      say('nuke', { ok: true, by: p.id }); for (const q of list) if (q.team !== p.team && q.state !== 'out') { q.state = 'out'; q.hp = 0; q.lived = time; say('dead', { id: q.id, back: false, by: null, weapon: 'nuke' }); }
      finish(p.team, 'nuke', p.id);
    },
  };

  // ---------- Relógio ----------
  function update(dt) {
    if (phase === 'warm') { if ((warm -= dt) <= 0) { warm = 0; phase = 'play'; say('takeoff'); } return; }
    if (phase !== 'play') return; time += dt; R.zoneAt(time, mode, last, zone);
    if (!computer && parts.nuke && time >= R.PC_TIME && info.nooks.length) { // uma casa em que a zona só chega daqui a pelo menos um minuto
      const z = R.zoneAt(time + 60, mode, last), room = info.nooks.filter((n) => Math.hypot(n.x - z.x, n.z - z.z) < z.r - 6), l = room.length ? room : [info.nooks.reduce((m, n) => (Math.hypot(n.x - z.x, n.z - z.z) < Math.hypot(m.x - z.x, m.z - z.z) ? n : m))];
      const n = l[Math.floor(rnd() * l.length)]; computer = { x: n.x, y: n.y, z: n.z }; say('computer', { ...computer });
    }
    raid(dt); thunder(dt); if (phase !== 'play') return;
    const burn = R.zoneDamage(time, mode);
    for (const p of list) {
      if (p.shield > 0) p.shield -= dt; if (p.boost > 0) p.boost = Math.max(0, p.boost - dt);
      if (p.state === 'wait' && (p.left -= dt) <= 0) { p.state = 'air'; p.hp = 100; p.shield = 60; p.hurt.clear(); const q = rnd() * 6.283, r = Math.min(zone.r * 0.6, 180) * Math.sqrt(rnd()), mate = mates(p).find((o) => o.state === 'play'), at = mate ? mate.pos : { x: zone.x + Math.cos(q) * r, z: zone.z + Math.sin(q) * r }; say('back', { id: p.id, x: at.x + (mate ? rnd() * 20 - 10 : 0), z: at.z + (mate ? rnd() * 20 - 10 : 0) }); continue; }
      if (p.state === 'down') {
        if (p.helper && p.tool) {
          const h = p.helper; if (!h.device || (h !== p && (h.state !== 'play' || !near(h, p.pos)))) stopHelp(p);
          else if ((p.helped += dt) >= R.DEVICE.time) { h.device--; if (h !== p) h.assists++; raise(p, R.DEVICE.hp, h, 'device'); say('gear', { id: h.id, device: h.device }); continue; }
          else if (h === p) p.left = Math.max(0.05, p.left - dt); // sozinho, o tempo continua correndo, mas o aparelho segura até o fim
        } else if (p.helper) { if (p.helper.state !== 'play' || !near(p.helper, p.pos)) stopHelp(p); else if ((p.helped += dt) >= R.RAISE) { p.helper.assists++; raise(p, 50, p.helper, 'friend'); continue; } } // o relógio para enquanto alguém ajuda
        else if (!inRed(p.pos) && (p.left -= dt) <= 0) { fall(p, null, p.downWeapon); continue; }
      }
      if (p.state !== 'play' && p.state !== 'down') continue;
      if (Math.hypot(p.pos.x - zone.x, p.pos.z - zone.z) > zone.r) { if ((p.tick += dt) >= 1) { p.tick -= 1; hurt(p, null, 'zona', 'torso', burn * (p.boost > 0 ? R.BOOST.zone : 1)); } } else p.tick = 0;
    }
    if (dropN < mode.drops.length && time >= mode.drops[dropN]) {
      let x = 0, z = 0; for (let i = 0; i < 60; i++) { const q = rnd() * 6.283, r = zone.r * 0.8 * Math.sqrt(rnd()); x = zone.x + Math.cos(q) * Math.min(r, 252); z = zone.z + Math.sin(q) * Math.min(r, 252); if (ground(x, z) > 5.2 && (!ground.clear || ground.clear(x, z))) break; }
      const c = { i: dropN++, x, z, y: ground(x, z), land: time + 18, open: false }; crates.push(c); say('airdrop', { ...c });
    }
    if (time > mode.zone.close + 40) { for (const p of list) if (p.state === 'play') hurt(p, null, 'zona', 'torso', 40 * dt); } // ninguém segura a partida para sempre
  }

  return {
    actors, list, items, chests, crates, panels, zone, red, bombs, craters, inRed, weather, burnt, last, plane, code, get computer() { return computer; }, mode, modeId, seed, update, hurt,
    get warm() { return warm; }, set warm(v) { if (phase === 'warm') warm = v; },
    /** Foi embora de vez. */
    quit(id) { const p = actors.get(id); if (p && p.state !== 'out' && phase !== 'end') { p.hp = 0; fall(p, null, '', { final: true }); } },
    get time() { return time; }, get phase() { return phase; }, get free() { return free(); }, set time(v) { time = v; },
    handle(id, m) { const p = actors.get(id); return p && phase === 'play' && Object.hasOwn(actions, m.type) ? actions[m.type](p, m) : undefined; },
    get alive() { let n = 0; for (const p of list) if (p.state !== 'out') n++; return n; },
    get teamsAlive() { let n = 0; for (const t of teams) if (list.some((p) => p.team === t && p.state !== 'out')) n++; return n; },
  };
}
