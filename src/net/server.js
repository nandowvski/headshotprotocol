// Regras da partida online. Roda no navegador do dono da sala; todos, inclusive ele, falam com isto por mensagens.
// Puro: sem DOM, sem câmera, relógio só por update(dt). Precisa de world = { info, raycast, siteAt } e de send(para|null, mensagem, rápido).
// Quem atira decide se acertou; aqui se confere de leve e se aplica colete, vida, morte, dinheiro, C4, itens, tempo e placar.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { armored, botShop, carryMax, charge, clampMoney, freezeTime, killReward, refund, refusal, roundPay } from '../economy.js';
import { blastDamage } from '../ballistics.js';
import { F, clean, isObject, newer, num, own, packDown, r2, r3, readUp, str, vec, weapon } from './wire.js';

const M = CONFIG.modes.destruicao;
export const SLOTS = Object.keys(CONFIG.slots);
const PARTS = new Set(['head', 'torso', 'thigh', 'arm', 'leg']);
const HEIGHTS = [1.05, 1.6, 0.4]; // pontos do corpo que a explosão precisa enxergar
const SITE_HIGH = 1.7, EPS = 1e-9;
const GRACE = 0.35; // s: granada que saiu da mão antes de saber que morreu ainda voa e estoura, mas não machuca. Morto não mata: nem tiro, nem facada, nem granada (Nando, 30/12)
const LATE_BUY = 0.4; // s: compra que saiu a tempo e chegou atrasada
const EMPTY = 30, FIRST = 60; // s esperando um lado vazio; FIRST: ninguém desse lado chegou a entrar
const TEAM = 5, HOLD = 60; // completar com bots: vagas por lado; s que a vaga de quem ainda não entrou, ou caiu, espera por ele
const BOTS = ['Carcará', 'Jaguar', 'Sabiá', 'Tatu', 'Guará', 'Lobo', 'Víbora', 'Falcão', 'Urso', 'Escorpião'];
const MAX_ITEMS = 26, STATS = 0.25, SYNC = 5; // s entre um aviso do que mudou e outro; s entre um estado inteiro e outro
const other = (side) => (side === 'tr' ? 'ct' : 'tr');
const slotOf = (id) => (id === 'c4' ? 'bomb' : SLOTS.find((s) => CONFIG.slots[s].includes(id)));
const emptyBag = () => ({ primary: null, pistol: null, knife: null, he: null, flash: null, smoke: null, bomb: null });

/** bots: completa cada lado até TEAM. Bot é uma pessoa daqui que nunca recebe mensagem: quem anda e atira por ele é o jogo do dono, com receive(id do bot, ...). */
export function createServer({ world, send, random = Math.random, bots = false }) {
  const people = new Map();
  const items = new Map(); // itens no chão: número → { u, id, m, r, p, v, age }
  const score = { tr: 0, ct: 0 }, losses = { tr: 0, ct: 0 };
  const bomb = { state: 'carried', carrier: null, pos: new THREE.Vector3(), yaw: 0, site: null, left: 0, item: 0 };
  let phase = 'end', time = 0, round = 0, need = M.need, overtime = false, pistol = false, flipped = false, winner = null, reason = null;
  let buyLeft = 0, tail = 0, clock = 0, vacant = 0, vacantSide = null, lastUid = 0, planter = null;
  const glass = new Set(); // vidros quebrados nesta rodada
  let action = null; // { p, kind, spent, time, from }
  let dirty = false, statsIn = 0, syncIn = SYNC, started = false, saved = null;
  const eye = new THREE.Vector3(), dir = new THREE.Vector3(), spot = new THREE.Vector3(), ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };

  // ---------- Pessoas ----------
  const all = () => [...people.values()];
  const fighting = () => phase === 'live' || phase === 'planted';
  const living = (side) => { let n = 0; for (const p of people.values()) if (p.in && p.alive && p.side === side) n++; return n; };
  const present = (side) => { let n = 0; for (const p of people.values()) if (p.on && !p.kicked && p.side === side) n++; return n; };
  const touch = () => { dirty = true; };
  const tell = (p, m) => { if (p.on && !p.bot) send(p.id, m, false); };
  const shout = (m) => send(null, m, false);

  function add(m) {
    const used = new Set(all().map((p) => p.slot)); let slot = 0; while (used.has(slot)) slot++;
    const p = {
      id: m.id, name: clean(m.name, 24) || 'Jogador', slot, side: flipped ? other(m.side) : m.side, member: true, on: !!m.bot, seen: !!m.bot, session: '', bot: !!m.bot, since: clock,
      in: false, alive: false, hp: 0, pos: new THREE.Vector3(), yaw: 0, ground: true, spot: 0, deadAt: -9, goneIn: 0,
      money: M.money.start, vest: 0, helmet: false, kit: false, given: { he: 0, flash: 0, smoke: 0 }, inv: emptyBag(), left: { he: 0, flash: 0, smoke: 0 }, knife: CONFIG.slots.knife[0], loose: new Map(),
      kills: 0, deaths: 0, assists: 0, teamKills: 0, owed: 0, kicked: false, ping: null, want: '', from: new Map(), guns: new Map(), shot: -1, struck: new Set(), nades: new Map(), chatAt: -9, bought: {}, gifts: [], shed: false, pose: null, poseAt: -1, fresh: false,
    };
    people.set(p.id, p);
    return p;
  }
  /** Quem está na sala agora. Entra quem é novo; quem saiu da sala larga o que tinha. O lado de quem já joga não muda. */
  function room(members) {
    const now = new Set();
    for (const m of Array.isArray(members) ? members : []) {
      if (!isObject(m) || !str(m.id, 80) || (m.side !== 'tr' && m.side !== 'ct')) continue;
      now.add(m.id);
      const p = people.get(m.id); if (p) p.member = true; else add(m);
    }
    for (const p of all()) if (!now.has(p.id) && p.member && !p.bot) { p.member = false; lost(p.id); p.since = -HOLD; }
    touch();
  }
  /** Caiu ou saiu. O corpo sai da rodada sem contar morte; dinheiro e placar esperam a volta. */
  function lost(id) {
    const p = people.get(id); if (!p?.on) return;
    p.on = false; p.want = ''; p.ping = null; p.since = clock;
    if (p.in && p.alive) { p.alive = false; if (action?.p === p) cancel(); shout({ k: 'left', id }); scatter(p); strip(p); count(); }
    p.in = false; touch();
  }
  // ---------- Bots ----------
  function addBot(side) {
    let n = 1; while (people.has(`bot:${n}`)) n++;
    const used = new Set(all().map((p) => p.name)), mates = all().filter((p) => p.side === side && !p.kicked);
    const p = add({ id: `bot:${n}`, name: BOTS.find((x) => !used.has(x)) ?? `Bot ${n}`, side, bot: true }); p.side = side;
    if (mates.length) p.money = clampMoney(mates.reduce((s, q) => s + q.money, 0) / mates.length); // entrou no meio: dinheiro parecido com o do time
  }
  function dropBot(p) {
    if (bomb.carrier === p) bomb.carrier = null;
    if (action?.p === p) cancel();
    people.delete(p.id); told.delete(p.id); shout({ k: 'left', id: p.id }); syncIn = 0; touch();
  }
  /** Começo de rodada: bot sai para dar lugar a gente e entra na vaga que sobrou. */
  function fill() {
    if (!bots) return;
    for (const side of ['tr', 'ct']) {
      let humans = 0; const mine = [];
      for (const p of people.values()) if (p.side === side) { if (p.bot) mine.push(p); else if (!p.kicked && (p.on || clock - p.since < HOLD)) humans++; }
      while (mine.length && mine.length + humans > TEAM) dropBot(mine.pop());
      for (let n = mine.length + humans; n < TEAM; n++) addBot(side);
    }
  }
  /** Chegou gente na preparação e o lado já tem 5: um bot sai. */
  function yieldTo(p) {
    const mates = all().filter((q) => q !== p && q.in && q.side === p.side), b = mates.findLast((q) => q.bot);
    if (b && mates.length >= TEAM) dropBot(b);
  }
  /** Compras dos bots, com as mesmas contas da partida sem internet. */
  function supply() {
    for (const side of ['tr', 'ct']) {
      const team = all().filter((p) => p.bot && p.in && p.side === side).map((p) => Object.create(p, { guns: { value: p.inv }, self: { value: p } }));
      botShop(team, { pistol, all: overtime || round === M.swapAfter || score[other(side)] === need - 1, random }, ({ self: p }, id) => {
        const slot = slotOf(id);
        if ((slot && p.inv[slot] === id) || refusal(id, p, pistol)) return false;
        charge(p, id); if (slot) p.inv[slot] = id;
        return true;
      });
    }
  }

  function hello(id, m) {
    const p = people.get(id); if (!p?.member) return;
    const session = str(m.s, 40) ?? '', same = p.on && p.session === session && p.in;
    if (CONFIG.slots.knife.includes(m.knife)) p.knife = m.knife;
    if (p.kicked) { p.on = true; welcome(p); tell(p, { k: 'kick' }); return; }
    if (!same) { lost(id); p.poseAt = -1; }
    p.on = p.seen = true; p.session = session;
    if (!p.in && phase === 'freeze') { yieldTo(p); place(p, freeSpot(p.side)); if (!bomb.carrier && !bomb.item && p.side === 'tr') carry(p); welcome(p); shout({ k: 'join', ...where(p) }); } else welcome(p);
    touch();
  }
  function welcome(p) {
    if (saved) tell(p, { k: 'save', d: saved }); // quem chega no meio também pode virar dono
    tell(p, { k: 'hi', ...full(), items: [...items.values()].map(flat), where: all().filter((q) => q.in).map(where) });
    tell(p, bag(p));
  }
  const where = (p) => ({ id: p.id, at: p.spot, side: p.side, alive: p.alive, p: [r3(p.pos.x), r3(p.pos.y), r3(p.pos.z)], yaw: r3(p.yaw) });
  function freeSpot(side) { const used = new Set(all().filter((p) => p.in && p.side === side).map((p) => p.spot)); for (let i = 0; i < 5; i++) { const s = (round - 1 + i) % 5; if (!used.has(s)) return s; } return 0; }
  function place(p, at) {
    const s = world.info.spawns[p.side][at];
    p.in = p.alive = true; p.hp = CONFIG.player.health; p.spot = at; p.pos.set(s.x, s.y ?? 0, s.z); p.yaw = s.yaw; p.ground = true;
    p.poseAt = -1; // quem passou mais de 32 s morto teria o relógio de 16 bits tomado por velho
    p.want = ''; p.from.clear(); p.nades.clear(); p.loose.clear(); p.fresh = false; p.pose = null; p.goneIn = 0; p.bought = {}; p.gifts.length = 0;
    p.inv.pistol ??= M.start[p.side];
    p.inv.knife = p.knife; p.inv.bomb = null;
    for (const id in p.left) p.given[id] = p.left[id] = p.inv[id] ? Math.max(p.left[id], 1) : 0;
  }
  /** Fica sem nada, como quem morreu. */
  function strip(p) { p.vest = 0; p.helmet = p.kit = false; p.inv = emptyBag(); for (const id in p.left) p.left[id] = 0; }
  /** Granadas na mão: soma ou tira, e o slot acompanha. */
  function hand(p, id, by) { p.left[id] = Math.min(Math.max(p.left[id] + by, 0), 9); p.inv[id] = p.left[id] ? id : null; }

  // ---------- O que cada um precisa saber ----------
  const row = (p) => ({ id: p.id, n: p.slot, nm: p.name, s: p.side, on: p.on, in: p.in, al: p.alive, hp: Math.ceil(p.hp), m: p.money, v: p.vest, h: p.helmet, kt: p.kit, K: p.kills, D: p.deaths, A: p.assists, T: p.teamKills, pg: p.ping, ...(p.bot ? { bt: 1 } : {}) });
  /** Só as linhas que mudaram desde o último aviso: com 10 pessoas, o placar inteiro toda hora pesaria mais que as posições. */
  const told = new Map();
  function news() { const out = []; for (const p of people.values()) { const r = row(p), text = JSON.stringify(r); if (told.get(p.id) !== text) { told.set(p.id, text); out.push(r); } } return out; }
  const full = (list = null) => ({
    ph: phase, tm: r3(time), bl: r3(buyLeft), rd: round, sc: { ...score }, nd: need, ot: overtime, ps: pistol, w: winner, r: reason, wait: vacantSide && phase !== 'end' ? Math.ceil(limit() - vacant) : 0,
    b: { st: bomb.state, c: bomb.carrier?.id ?? null, s: bomb.site, l: r3(bomb.left), p: [r3(bomb.pos.x), r3(bomb.pos.y), r3(bomb.pos.z)], y: r3(bomb.yaw), u: bomb.item, by: planter },
    gl: [...glass], all: !list, a: action ? { id: action.p.id, a: action.kind, t: action.time, s: r3(action.spent) } : null, pl: list ?? all().map(row),
  });
  const bag = (p) => ({ k: 'bag', inv: { ...p.inv }, n: { ...p.left }, given: { ...p.given }, m: p.money, v: p.vest, h: p.helmet, kt: p.kit });
  const sync = () => { dirty = false; statsIn = STATS; if (syncIn <= 0) { syncIn = SYNC; told.clear(); } const whole = !told.size, list = news(); shout({ k: 's', ...full(whole ? null : list) }); };

  // ---------- Rodadas ----------
  function start() { if (started) return; started = true; round = 0; nextOpen(); }
  /** Contas do começo da rodada e, depois, a rodada em si. */
  function nextOpen() {
    round++;
    pistol = M.pistolRounds.includes(round);
    const swap = round === M.swapAfter + 1 || overtime;
    if (swap) {
      const t = score.tr; score.tr = score.ct; score.ct = t; // o placar acompanha o time
      flipped = !flipped; losses.tr = losses.ct = 0;
    }
    for (const p of people.values()) {
      if (swap) { p.side = other(p.side); p.money = overtime ? M.money.overtime : M.money.start; }
      if (swap || !(p.in && p.alive)) strip(p); // quem sobrevive guarda tudo
    }
    open(swap);
  }
  function open(swap) {
    fill();
    glass.clear(); action = null; planter = null; items.clear(); tail = 0; winner = reason = null;
    bomb.state = 'carried'; bomb.carrier = null; bomb.site = null; bomb.left = 0; bomb.item = 0;
    phase = 'freeze'; time = freezeTime(round, score, need); buyLeft = M.buy;
    const at = { tr: round - 1, ct: round - 1 };
    for (const p of people.values()) { p.in = p.alive = false; if (p.on && !p.kicked) place(p, at[p.side]++ % 5); }
    supply();
    const tr = all().filter((p) => p.in && p.side === 'tr');
    if (tr.length) carry(tr[Math.min(Math.floor(random() * tr.length), tr.length - 1)]);
    saved = snapshot();
    shout({ k: 'round', swap: !!swap, ...full(), where: all().filter((p) => p.in).map(where) });
    for (const p of people.values()) if (p.in) tell(p, bag(p));
    shout({ k: 'save', d: saved });
    dirty = false; syncIn = SYNC;
  }
  function carry(p) { bomb.state = 'carried'; bomb.carrier = p; bomb.item = 0; p.inv.bomb = 'c4'; bomb.pos.copy(p.pos); }
  function goLive() {
    if (!bomb.carrier && !bomb.item) { const p = all().find((q) => q.in && q.alive && q.side === 'tr'); if (p) { carry(p); tell(p, bag(p)); } }
    phase = 'live'; time = M.round;
    const pen = {}; for (const p of people.values()) { if (p.in && p.owed) pen[p.id] = p.owed; p.owed = 0; }
    shout({ k: 'live', pen, ...full() }); dirty = false;
    count(); // alguém pode ter caído na preparação
  }
  function endRound(who, why) {
    if (!fighting()) return;
    cancel();
    tail = bomb.state === 'planted' ? bomb.left : 0;
    phase = 'over'; time = M.pause; winner = who; reason = why; buyLeft = 0;
    score[who]++;
    const pay = roundPay(who, why, losses);
    for (const p of people.values()) if (p.in && !p.kicked) p.money = clampMoney(p.money + pay[p.side]);
    shout({ k: 'over', ...full() }); dirty = false;
    saved = snapshot(); shout({ k: 'save', d: saved }); // se o dono sair agora, o ponto não se perde
  }
  function nextRound() {
    if (score.tr >= need || score.ct >= need) { finish(score.tr >= need ? 'tr' : 'ct', 'score'); return; }
    if (!overtime && score.tr === M.need - 1 && score.ct === M.need - 1) { overtime = true; need = M.need - 1 + M.overtime; shout({ k: 'ot' }); }
    nextOpen();
  }
  function finish(who, why) {
    if (phase === 'end') return;
    cancel(); phase = 'end'; time = 0; winner = who; reason = why; buyLeft = 0; vacantSide = null;
    shout({ k: 'end', ...full() }); dirty = false;
  }
  function count() {
    if (!fighting()) return;
    if (!living('ct')) endRound('tr', 'kills');
    else if (!living('tr') && phase !== 'planted') endRound('ct', 'kills');
  }
  const limit = () => (all().some((p) => p.side === vacantSide && p.seen) ? EMPTY : FIRST);
  /** Lado vazio: espera um pouco e dá a vitória ao outro. */
  function watchEmpty(dt) {
    const side = !present('tr') ? 'tr' : !present('ct') ? 'ct' : null;
    if (side !== vacantSide) { vacantSide = side; vacant = 0; touch(); }
    if (!side || !present(other(side))) return;
    const before = Math.ceil(vacant); vacant += dt; if (Math.ceil(vacant) !== before) touch();
    if (vacant >= limit()) finish(other(side), 'left');
  }

  // ---------- Dano ----------
  function hurt(v, by, amount, part, gun, info = {}) {
    const a = armored(gun, part, amount, v), taken = Math.min(a.damage, v.hp);
    v.vest = a.vest; v.hp = Math.max(0, v.hp - a.damage);
    if (v.hp < 1e-6) v.hp = 0;
    if (by && by !== v) v.from.set(by.id, (v.from.get(by.id) ?? 0) + taken);
    const o = info.from ?? by?.pos;
    if (o) { dir.copy(v.pos).sub(o); if (!info.from) dir.y = 0; if (dir.lengthSq() > 1e-6) dir.normalize(); else dir.set(0, 0, 0); } else dir.set(0, 0, 0);
    const m = { k: 'hurt', v: v.id, by: by?.id ?? null, d: a.damage, hp: r2(v.hp), vs: v.vest, w: gun, p: part, dir: [r2(dir.x), r2(dir.y), r2(dir.z)] };
    if (info.n) m.n = info.n;
    if (info.how) m.h = info.how | 0;
    if (info.blast) m.bl = r2(info.blast);
    if (v.hp === 0) { m.x = 1; const q = die(v, by, gun); if (q) m.as = q.id; }
    shout(m); touch();
    if (v.hp === 0) { if (by && by !== v && by.side === v.side && !by.bot) betray(by); count(); }
  }
  function die(v, by, gun) {
    v.alive = false; v.deaths++; v.deadAt = clock; v.nades.clear(); v.want = ''; v.goneIn = v.bot ? 0.05 : 1.5; v.shed = false; // o jogo dele larga as armas; se não largar, sai daqui
    v.vest = 0; v.helmet = v.kit = false;
    if (action?.p === v) cancel();
    if (!by || by === v) return null;
    if (by.side === v.side) { by.money = clampMoney(by.money + M.money.teamKill); return null; }
    by.kills++; by.money = clampMoney(by.money + killReward(gun));
    let best = null, most = M.assist - EPS;
    for (const [id, n] of v.from) { const q = people.get(id); if (q && q !== by && q.side === by.side && n > most) { best = q; most = n; } }
    if (best) best.assists++;
    return best;
  }
  function betray(p) {
    const n = ++p.teamKills, t = M.teamKill[n - 1];
    if (t) { p.owed = t; tell(p, { k: 'tk', n, t }); return; }
    p.kicked = true; p.owed = 0;
    if (p.alive) { p.alive = false; if (action?.p === p) cancel(); shout({ k: 'left', id: p.id }); scatter(p); strip(p); }
    p.in = false; tell(p, { k: 'kick' }); touch();
  }

  /** Acerto que a pessoa viu na tela dela. */
  function onHit(p, m) {
    const no = () => { if (num(m.n, 1, 1e9)) tell(p, { k: 'no', n: m.n }); };
    const v = str(m.v, 80) && people.get(m.v), cfg = weapon(m.w), n = num(m.n, 1, 1e9), s = num(m.s, 0, 1e9), part = PARTS.has(m.p) ? m.p : null;
    if (!v || v === p || !cfg || n === null || s === null || !part || (phase === 'freeze' || phase === 'end')) return no();
    if (!p.in || !p.alive || !v.in || !v.alive) return no(); // quem morreu primeiro não acerta mais ninguém
    if (!Object.values(p.inv).includes(m.w) && !p.loose.has(m.w) && !p.loose.has(`shot:${m.w}`)) return no();
    const knife = cfg.kind === 'knife'; if (!knife && cfg.kind !== 'gun') return no();
    const gap = p.pos.distanceTo(v.pos), d = num(m.d, 0, 220);
    if (d === null || Math.abs(gap - d) > 12 || (knife && gap > 6)) return no();
    if (s !== p.shot) { // uma bala nova gasta a cadência; a mesma bala pode varar mais de um
      const rate = knife ? 1 / cfg.quick.time : 1 / Math.max(60 / cfg.rpm, cfg.boltTime || 0), g = p.guns.get(m.w) ?? { left: 1 + rate * 0.6, at: clock };
      g.left = Math.min(1 + rate * 0.6, g.left + (clock - g.at) * rate * 1.1); g.at = clock; p.guns.set(m.w, g);
      if (g.left < 1) return no();
      g.left--; p.shot = s; p.struck.clear();
    }
    if (p.struck.has(v.id)) return no();
    p.struck.add(v.id);
    const top = knife ? cfg.heavy.damage * cfg.backMultiplier : part === 'head' ? Math.max(cfg.head, cfg.torso) : part === 'arm' || part === 'leg' ? cfg.limb : cfg.torso;
    let a = num(m.a, 0, 1000); if (!a) return no();
    a = Math.min(Math.round(a), v.side === p.side ? Math.min(Math.round(top * CONFIG.ally.factor), CONFIG.ally.max) : top);
    if (a < 1) return no();
    hurt(v, p, a, part, m.w, { n, how: num(m.h, 0, 7) });
  }

  const sees = (x, y, z) => { dir.set(x - eye.x, y - eye.y, z - eye.z); const l = dir.length(); return l < 0.05 || !world.raycast(eye, dir.multiplyScalar(1 / l), l - 0.05, ray, true); };
  /** Explosão em `eye`: at(distância) diz o dano. */
  function blast(gun, by, radius, at) {
    const from = eye.clone();
    for (const v of all()) {
      if (!v.in || !v.alive) continue;
      const p = v.pos, d = Math.hypot(p.x - from.x, p.y + 1 - from.y, p.z - from.z);
      if (d >= radius) continue;
      let seen = 0; eye.copy(from); for (const h of HEIGHTS) if (sees(p.x, p.y + h, p.z)) seen++;
      if (!seen) continue;
      let a = Math.round(at(d) * (seen === HEIGHTS.length ? 1 : 0.7));
      if (by && by !== v && by.side === v.side) a = Math.min(Math.round(a * CONFIG.ally.factor), CONFIG.ally.max);
      if (a >= 1) hurt(v, by, a, 'torso', gun, { from: from.clone().setY(from.y - 1.1), blast: Math.max(d, 0.01) });
    }
  }

  // ---------- Compra ----------
  function onBuy(p, m) {
    const id = str(m.id, 20), extra = id === 'vest' || id === 'helmet' || id === 'kit', slot = id && !extra ? slotOf(id) : null;
    if (!id || (!extra && (!slot || slot === 'bomb' || slot === 'knife'))) return;
    const late = phase === 'freeze' || (fighting() && buyLeft > -LATE_BUY);
    const why = !p.in || !p.alive || !late ? 'time' : refusal(id, p, pistol);
    const gift = m.x === 1 && !extra;
    if (!why) {
      charge(p, id, gift);
      if (gift) { p.gifts.push(id); if (p.gifts.length > 20) p.gifts.shift(); } else if (!extra) {
        if (p.inv[slot] && p.inv[slot] !== id) p.loose.set(p.inv[slot], clock + 2); // a arma antiga pode cair no chão agora
        if (id in p.given) hand(p, id, 1); else p.inv[slot] = id;
      }
      touch();
    }
    tell(p, { k: 'buy', id, why, ...(why ? { bag: bag(p) } : { m: p.money, v: p.vest, h: p.helmet, kt: p.kit }) });
  }

  /** Devolve uma compra desta rodada. */
  function onSell(p, m) {
    const id = str(m.id, 20), extra = id === 'vest' || id === 'helmet' || id === 'kit', slot = id && !extra ? slotOf(id) : null;
    if (!id || (!extra && !slot)) return;
    const late = phase === 'freeze' || (fighting() && buyLeft > -LATE_BUY);
    const why = !p.in || !p.alive || !late ? 'time' : slot && p.inv[slot] !== id ? 'sell' : refund(p, id);
    if (!why) { if (slot) { if (id in p.left) hand(p, id, -1); else p.inv[slot] = null; } touch(); }
    tell(p, { k: 'buy', id, why, sold: 1, ...(why ? { bag: bag(p) } : { m: p.money, v: p.vest, h: p.helmet, kt: p.kit }) });
  }

  // ---------- Itens no chão ----------
  const flat = (it) => ({ u: it.u, id: it.id, m: it.m, r: it.r, p: it.p, v: it.v });
  function lay(p, id, load, at, vel, tag) {
    const cfg = CONFIG.weapons[id], fit = (v, top) => (Number.isFinite(top) ? Math.min(Math.max(Math.round(num(v, 0, 1e4) ?? top), 0), top) : 1);
    const it = { u: ++lastUid, id, m: fit(load?.m, cfg.mag ?? 1), r: fit(load?.r, cfg.reserve ?? 0), p: at, v: vel, age: 0 };
    items.set(it.u, it);
    if (items.size > MAX_ITEMS) for (const o of items.values()) if (o.id !== 'c4') { items.delete(o.u); shout({ k: 'gone', u: o.u }); break; }
    if (id === 'c4') { if (action?.kind === 'plant') cancel(); bomb.state = 'dropped'; bomb.carrier = null; bomb.item = it.u; bomb.pos.set(...at); }
    shout({ k: 'item', ...flat(it), by: p.id, ...(tag ? { t: tag } : {}) });
  }
  function onDrop(p, m) {
    const id = str(m.id, 20), slot = id && slotOf(id), at = vec(m.p), v = vec(m.v, 20);
    if (!slot || !at || !v || !p.in || (phase === 'end')) return;
    if (m.x === 1) { const i = p.gifts.indexOf(id); if (i < 0) { tell(p, { k: 'gone', t: m.t }); return; } p.gifts.splice(i, 1); } else if (p.inv[slot] === id) { if (id in p.left) hand(p, id, -1); else p.inv[slot] = null; } else if (p.loose.has(id)) p.loose.delete(id); else { tell(p, { k: 'gone', t: m.t }); return; }
    if (id === 'c4' && bomb.carrier !== p) return;
    if (Math.hypot(at[0] - p.pos.x, at[2] - p.pos.z) > 6) at.splice(0, 3, r3(p.pos.x), r3(p.pos.y + 1), r3(p.pos.z));
    if (!p.alive && id !== 'c4') p.shed = true; // morto larga uma arma só
    p.loose.set(`shot:${id}`, clock + 1);
    lay(p, id, m, at, v, num(m.t, 1, 1e9));
  }
  /** Larga principal e C4 de quem não pode mais largar sozinho. */
  function scatter(p) {
    for (const slot of [p.inv.primary ? 'primary' : 'pistol', 'bomb']) {
      const id = p.inv[slot]; if (!id || (p.shed && id !== 'c4')) continue;
      p.inv[slot] = null;
      if (id === 'c4' && bomb.carrier !== p) continue;
      lay(p, id, null, [r3(p.pos.x), r3(p.pos.y + 1), r3(p.pos.z)], [r2((random() - 0.5) * 2), 1.4, r2((random() - 0.5) * 2)]);
    }
  }
  function onPick(p, m) {
    const it = items.get(m.u), no = () => tell(p, { k: 'nopick', u: num(m.u) ?? 0, id: it?.id ?? null, bag: bag(p) });
    const slot = it && slotOf(it.id);
    if (!it || !p.in || !p.alive || (it.id in p.left ? p.left[it.id] >= carryMax(it.id) : p.inv[slot]) || (it.id === 'c4' && p.side !== 'tr') || Math.hypot(it.p[0] - p.pos.x, it.p[2] - p.pos.z) > 16) return no();
    items.delete(it.u); if (it.id in p.left) hand(p, it.id, 1); else p.inv[slot] = it.id;
    if (it.id === 'c4') carry(p);
    shout({ k: 'pick', u: it.u, by: p.id, id: it.id });
  }

  // ---------- Granadas ----------
  function onNade(p, m) {
    const id = carryMax(m.id) ? m.id : null, o = vec(m.o), d = vec(m.d, 1.01), v = vec(m.v, 25), g = num(m.g, 1, 1e9);
    if (!id || !o || !d || !v || !g || !p.in || (!p.alive && clock - p.deadAt > GRACE) || phase === 'end' || phase === 'freeze' || p.inv[id] !== id) return;
    if (Math.hypot(o[0] - p.pos.x, o[2] - p.pos.z) > 5) return;
    hand(p, id, -1); if (id === 'he' && p.alive) p.nades.set(g, { at: clock, o });
    shout({ k: 'nade', by: p.id, g, id, o, d, v, l: m.l === 1 ? 1 : 0 });
  }
  function onBoom(p, m) {
    const n = p.nades.get(m.g), at = vec(m.p); if (!n || !at) return;
    p.nades.delete(m.g);
    const age = clock - n.at; if (phase === 'end' || phase === 'freeze' || Math.hypot(at[0] - n.o[0], at[2] - n.o[2]) > 40 * (age + 0.6)) return;
    const cfg = CONFIG.weapons.he; eye.set(at[0], at[1] + 0.12, at[2]);
    blast('he', p, cfg.radius, (d) => blastDamage(cfg, d));
  }

  // ---------- C4 ----------
  function siteFor(p) { const s = world.siteAt?.(p.x, p.z) ?? null; return s && Math.abs(p.y - (world.info?.sites?.[s]?.y ?? 0)) < SITE_HIGH ? s : null; }
  function can(p, kind, moving) {
    if (!p.in || !p.alive || !p.ground) return false;
    if (kind === 'plant') {
      if (phase !== 'live' || bomb.state !== 'carried' || bomb.carrier !== p) return false;
      if (moving && Math.hypot(p.pos.x - action.from.x, p.pos.z - action.from.z) > M.slip) return false;
      return !!siteFor(p.pos);
    }
    if (kind !== 'defuse' || phase !== 'planted' || p.side !== 'ct') return false;
    const b = bomb.pos, d = Math.hypot(p.pos.x - b.x, p.pos.z - b.z);
    if (d > M.defuseReach || Math.abs(p.pos.y - b.y) > 1.4) return false;
    if (d < 0.5) return true;
    eye.set(p.pos.x, p.pos.y + 1.1, p.pos.z); dir.set(b.x, b.y + 0.12, b.z).sub(eye); const l = dir.length();
    return !world.raycast(eye, dir.multiplyScalar(1 / l), l - 0.12, ray, true);
  }
  function cancel(done = false) {
    if (!action) return;
    const a = action; action = null; a.p.want = '';
    if (!done) shout({ k: 'stop', id: a.p.id, a: a.kind });
  }
  /** Ação deste passo. Devolve em quantos segundos ela termina, ou Infinity se não termina agora. */
  function work(dt) {
    if (action && (action.p.want !== action.kind || !can(action.p, action.kind, true))) cancel();
    if (!action) for (const p of people.values()) if (p.want && can(p, p.want, false)) {
      action = { p, kind: p.want, spent: 0, time: p.want === 'plant' ? M.plant : p.kit ? M.defuseKit : M.defuse, from: p.pos.clone() };
      shout({ k: 'act', id: p.id, a: p.want, t: action.time }); break;
    }
    if (!action) return Infinity;
    const rest = action.time - action.spent; action.spent += dt;
    return rest <= dt + EPS ? rest : Infinity;
  }
  function planted(p) {
    bomb.site = siteFor(p.pos); bomb.yaw = p.yaw;
    const sin = -Math.sin(p.yaw), cos = -Math.cos(p.yaw); // um passo à frente, se couber; senão, nos pés
    spot.set(p.pos.x + sin * 0.45, p.pos.y, p.pos.z + cos * 0.45);
    eye.set(p.pos.x, p.pos.y + 0.5, p.pos.z);
    if (!world.siteAt(spot.x, spot.z) || world.raycast(eye, dir.set(sin, 0, cos), 0.65, ray, true)) spot.copy(p.pos);
    eye.copy(spot).setY(p.pos.y + 0.5);
    if (world.raycast(eye, dir.set(0, -1, 0), 1.2, ray) && ray.normal.y > 0.7 && Math.abs(ray.point.y - p.pos.y) < 0.45) spot.y = ray.point.y; else spot.copy(p.pos);
    bomb.pos.copy(spot); bomb.state = 'planted'; bomb.carrier = null; bomb.left = M.bomb; bomb.item = 0; p.inv.bomb = null; planter = p.id;
    p.money = clampMoney(p.money + M.money.plant);
    cancel(true); phase = 'planted';
    shout({ k: 'planted', id: p.id, ...full() }); dirty = false;
  }
  function defused(p) {
    cancel(true); bomb.state = 'defused'; p.money = clampMoney(p.money + M.money.defuse);
    shout({ k: 'defused', id: p.id }); endRound('ct', 'defuse');
  }
  function explode() {
    cancel(); bomb.state = 'exploded'; bomb.left = 0;
    shout({ k: 'boom', p: [r3(bomb.pos.x), r3(bomb.pos.y), r3(bomb.pos.z)] });
    if (phase === 'planted') endRound('tr', 'bomb'); // o resultado vem antes das mortes da explosão
    const b = M.blast; eye.copy(bomb.pos); eye.y += 0.35;
    blast('c4', null, b.radius, (d) => b.damage * (d <= b.full ? 1 : 1 - (d - b.full) / (b.radius - b.full)));
  }

  // ---------- Relógio ----------
  function update(dt) {
    dt = Math.min(Math.max(dt, 0), 2);
    while (dt > EPS) { const h = Math.min(dt, 0.05); step(h); dt -= h; }
    if (dirty && statsIn <= 0) sync();
  }
  function step(dt) {
    clock += dt; statsIn -= dt;
    if (!started) return;
    if ((syncIn -= dt) <= 0) touch();
    if (phase === 'end') return;
    watchEmpty(dt);
    if (phase === 'end') return;
    for (const p of people.values()) {
      if (p.goneIn > 0 && (p.goneIn -= dt) <= 0) { scatter(p); strip(p); }
      for (const [id, until] of p.loose) if (until < clock) p.loose.delete(id);
      for (const [g, n] of p.nades) if (clock - n.at > 15) p.nades.delete(g);
    }
    if (bomb.carrier) bomb.pos.copy(bomb.carrier.pos);
    if (phase === 'freeze') {
      if (vacantSide) return; // sem adversário o relógio espera
      time -= dt; if (time > 0) return;
      dt = -time; goLive();
      if (phase === 'over') return;
    }
    if (phase === 'over') {
      if (tail > 0 && bomb.state === 'planted') { tail -= dt; bomb.left = Math.max(tail, 0); if (tail <= 0) explode(); }
      time -= dt; if (time <= 0) nextRound();
      return;
    }
    buyLeft -= dt;
    const done = work(dt);
    if (phase === 'live') {
      if (done <= time + EPS) { planted(action.p); fuse(dt - done); return; }
      time -= dt; if (time <= 0) { time = 0; endRound('ct', 'time'); }
      return;
    }
    if (done <= bomb.left + EPS) { defused(action.p); return; }
    fuse(dt);
  }
  function fuse(dt) { bomb.left -= dt; if (bomb.left <= EPS) explode(); }

  // ---------- Entrada de mensagens ----------
  function pose(p, b) {
    const m = readUp(b); if (!m || !p.in || !p.alive || m.round !== (round & 255)) return;
    const q = m.pose; if (p.poseAt >= 0 && !newer(q.time, p.poseAt)) return;
    p.poseAt = q.time; p.pos.set(q.x, q.y, q.z); p.yaw = q.yaw; p.ground = !!(q.flags & F.ground);
    const old = p.fresh ? p.pose?.acts : null; // tiro que ainda não foi repassado não se perde
    if (old) q.acts = q.acts ? [...old, ...q.acts].slice(-6) : old;
    p.pose = q; p.fresh = true;
  }
  const HANDLE = {
    hit: onHit, buy: onBuy, sell: onSell, drop: onDrop, pick: onPick, nade: onNade, boom: onBoom,
    glass: (p, m) => { // vidro quebrado: o primeiro aviso vale e todos ficam sabendo
      if (m.r !== round || phase === 'end' || !Number.isInteger(m.i) || !world.panes?.[m.i] || glass.has(m.i)) return;
      glass.add(m.i); shout({ k: 'glass', r: round, i: m.i, by: p.id, p: vec(m.p), d: vec(m.d, 1.01) });
    },
    use: (p, m) => { p.want = m.a === 'plant' || m.a === 'defuse' ? m.a : ''; },
    chat: (p, m) => {
      const x = typeof m.x === 'string' ? clean(m.x.slice(0, 400), 120) : ''; if (!x || clock - p.chatAt < 0.4) return;
      p.chatAt = clock; const out = { k: 'chat', id: p.id, x, t: m.t ? 1 : 0 };
      if (m.t) { for (const q of people.values()) if (q.on && q.side === p.side) tell(q, out); } else shout(out);
    },
  };
  /** Mensagem de alguém da sala. Nunca lança erro por causa do conteúdo. */
  function receive(id, m) {
    const p = people.get(id); if (!p?.member) return;
    if (m instanceof Uint8Array) { if (p.on) pose(p, m); return; }
    if (!isObject(m)) return;
    if (m.k === 'hi') { hello(id, m); return; }
    const fn = own(HANDLE, m.k); if (fn && p.on && !p.kicked) fn(p, m);
  }
  /** Junta as posições novas num pacote só. Quem chama decide o ritmo. */
  function flush() {
    const list = [];
    for (const p of people.values()) if (p.fresh) { p.fresh = false; if (p.in && p.alive) list.push({ slot: p.slot, pose: p.pose }); }
    if (list.length) send(null, packDown(round & 255, list), true);
    return list.length;
  }

  // ---------- Guardar e retomar ----------
  const KEEP = ['id', 'name', 'slot', 'side', 'money', 'vest', 'helmet', 'kit', 'knife', 'kills', 'deaths', 'assists', 'teamKills', 'owed', 'kicked', 'bot'];
  /** Estado no começo da rodada: quem assumir recomeça a rodada daqui. */
  function snapshot() { return { v: 1, done: phase === 'over', round, need, overtime, flipped, score: { ...score }, losses: { ...losses }, people: all().map((p) => ({ ...Object.fromEntries(KEEP.map((k) => [k, p[k]])), inv: { ...p.inv, bomb: null }, left: { ...p.left }, up: p.in && p.alive })) }; }
  /** Retoma numa partida nova (antes de start). Devolve false se o estado não presta. */
  function restore(s) {
    if (started || !isObject(s) || s.v !== 1 || !num(s.round, 1, 99) || !num(s.need, 1, 99) || !isObject(s.score) || !Array.isArray(s.people)) return false;
    round = s.round; need = s.need; overtime = s.overtime === true; flipped = s.flipped === true; pistol = M.pistolRounds.includes(round);
    for (const k of ['tr', 'ct']) { score[k] = num(s.score[k], 0, 99) ?? 0; losses[k] = num(s.losses?.[k], 0, 99) ?? 0; }
    people.clear();
    for (const q of s.people.slice(0, 16)) {
      if (!isObject(q) || !str(q.id, 80) || (q.side !== 'tr' && q.side !== 'ct')) continue;
      const p = add({ id: q.id, name: q.name, side: q.side, bot: q.bot === true }); p.side = q.side; p.member = p.bot; p.seen = true;
      p.slot = num(q.slot, 0, 255) ?? p.slot; p.money = clampMoney(num(q.money, 0, 1e6) ?? M.money.start); p.vest = num(q.vest, 0, 100) ?? 0; p.helmet = q.helmet === true; p.kit = q.kit === true; p.kicked = q.kicked === true; p.owed = num(q.owed, 0, 60) ?? 0;
      for (const k of ['kills', 'deaths', 'assists', 'teamKills']) p[k] = num(q[k], 0, 9999) ?? 0;
      if (CONFIG.slots.knife.includes(q.knife)) p.knife = q.knife;
      for (const slot of SLOTS) p.inv[slot] = CONFIG.slots[slot].includes(q.inv?.[slot]) ? q.inv[slot] : null;
      for (const id in p.left) p.left[id] = p.inv[id] ? num(q.left?.[id], 1, 9) ?? 1 : 0;
    }
    started = true;
    if (s.done === true) { for (const q of s.people) { const p = isObject(q) && people.get(q.id); if (p) p.in = p.alive = q.up === true; } nextRound(); } else open(false); // a rodada já tinha acabado: segue da próxima
    return true;
  }

  return {
    room, start, update, receive, lost, flush, snapshot, restore, finish,
    ping(id, ms) { const p = people.get(id); if (p) { p.ping = ms === null ? null : Math.round(ms); } },
    connected: (id) => !!people.get(id)?.on, has: (id) => !!people.get(id)?.member,
    get saved() { return saved; }, get phase() { return phase; }, get state() { return full(); }, person: (id) => people.get(id), items,
  };
}
