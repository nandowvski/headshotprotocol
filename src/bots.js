// Cabeça dos bots do Destruição: percebem, decidem, andam, miram e atiram. O corpo é de characters.js (entrada c.move) e as regras são de match.js.
// Só sabem o que viram, ouviram ou um aliado avisou; a mira tem atraso, erro e recuo de gente.
import * as THREE from 'three';
import { CONFIG as GAME } from './config.js';
import { HOW, friendly, shotDamage } from './ballistics.js';
import { shield } from './economy.js';
import { createNav } from './nav.js';

const CONFIG = { // dificuldade média: mexa aqui
  reaction: [0.26, 0.48],   // s com o alvo à vista até reagir (de frente e perto)
  cone: 1.08, near: 2.2,    // meio ângulo de visão (rad) e distância em que percebe alguém ao lado
  sight: 80, sightEvery: 0.085, trackEvery: 0.05, thinkEvery: 0.2,
  aimSpring: 13, aimTop: 7.5, idleSpring: 7, idleTop: 4.2, // giro da mira: rapidez (1/s) e teto (rad/s), em combate e sem alvo
  errorStart: [0.035, 0.095], errorSettle: 0.42, errorRest: 0.011, // erro inicial da mira (rad), tempo para assentar, erro que sobra
  lag: 8,                   // atraso ao seguir alvo que anda (1/s)
  headChance: 0.14,         // rajadas que buscam a cabeça
  burst: [3, 5], spray: [6, 12], sprayRange: 9, pause: [0.28, 0.6],
  recoil: 0.0052, control: 0.78, // subida por tiro e quanto o bot segura
  holding: { ct: 0.4, tr: 0.7 }, running: 1.25, // quem espera parado no ângulo reage antes e mais certo; quem chega correndo, depois. O CT, que defende em casa, mais: é o que equilibra os lados
  edge: { tr: 0.88, ct: 1.38 }, // acerto de equilíbrio: multiplica a habilidade dos bots de cada lado (medido com tools/bots.test.mjs)
  hearShot: 45, hearStep: 20,
  hurt: 38,                 // com menos vida que isto prefere recuar
};
// Níveis do menu. Médio = os números acima; skill multiplica reação e pontaria de cada bot.
const LEVELS = {
  facil: { skill: 0.55, reaction: [0.5, 0.9], errorRest: 0.02, headChance: 0.05, control: 0.6, pause: [0.45, 0.95], cone: 0.95 },
  medio: {},
  dificil: { skill: 1.25, reaction: [0.21, 0.38], errorRest: 0.009, headChance: 0.25, control: 0.86, pause: [0.22, 0.45], aimSpring: 16, aimTop: 9 },
  tryhard: { skill: 1.6, reaction: [0.17, 0.29], errorRest: 0.007, headChance: 0.42, control: 0.93, pause: [0.15, 0.32], aimSpring: 20, aimTop: 12, cone: 1.2, hearStep: 24 },
};
const MEDIUM = { ...CONFIG };
const TAU = Math.PI * 2, STAND = GAME.player.standHeight, CROUCH = GAME.player.crouchHeight, EYE = GAME.player.eyeOffset;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const rnd = (a, b) => a + Math.random() * (b - a), pick = (l) => l[Math.floor(Math.random() * l.length)];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** net: bots de uma sala online. O servidor desconta o colete, e o minimapa não ganha inimigo visto (online ninguém tem isso). */
export function createBots({ smoke = null, world, characters, player, match, bus, net = false }) {
  const nav = createNav(world, { crouchHeight: CROUCH });
  const brains = [], units = []; // units: todos que podem ser vistos, com o jogador no fim
  const me = { c: null, isPlayer: true, index: 0, side: 'tr', alive: false, pos: player.state.position, vel: player.state.velocity, height: STAND, noisy: 0 };
  let level = 1;
  /** 'facil' | 'medio' | 'dificil' | 'tryhard'. Vale a partir da próxima rodada. */
  function setLevel(name) { const l = LEVELS[name] ?? LEVELS.medio; Object.assign(CONFIG, MEDIUM, l); level = l.skill ?? 1; }
  const stats = { shots: 0, hits: 0, heads: 0, maxStuck: 0, repaths: 0, plants: 0 };
  let ready = '', clock = 0, plan = { tr: null, ct: null }, sites = null, mid = null, playerScan = 0;
  const alarm = { A: -99, B: -99 }, heat = { A: 0, B: 0 }; // o que o CT sabe de cada bomb: desde quando e quantos

  const eye = new THREE.Vector3(), aimP = new THREE.Vector3(), dir = new THREE.Vector3(), end = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), muzzle = new THREE.Vector3();
  const hitW = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' }, hitC = { character: null, part: '', distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  const evShot = { character: null, weapon: '', origin: muzzle, direction: dir, end, hit: null, normal: hitW.normal, surface: '' };
  const evReload = { character: null, weapon: '' };
  const info = { by: null, part: '', point: null, direction: dir, distance: 0, weapon: '', moving: false };
  const lineOf = (a, b) => { // nada opaco entre dois pontos (vidro não esconde)
    dir.subVectors(b, a); const l = dir.length(); if (l < 0.05) return true;
    return !world.raycast(a, dir.multiplyScalar(1 / l), l - 0.02, hitW, true) && !smoke?.blocks(a, b);
  };
  const heightOf = (c) => (c.crouching ? CROUCH : STAND);
  const eyeOf = (u, out) => out.set(u.pos.x, u.pos.y + u.height - EYE, u.pos.z);

  // ---------- Preparo do mapa ----------
  function load() {
    const I = world.info; brains.length = 0; if (!I) { ready = ''; return null; }
    if (ready === (world.name || 'mapa')) return stats; // mapa já estudado: outra partida começa na hora
    ready = '';
    const t0 = performance.now(), all = [...I.spawns.tr, ...I.spawns.ct];
    nav.build(all, [v1, v2]);
    const at = (p) => nav.nearest(p.x, p.y, p.z, 4), home = { tr: at(I.spawns.tr[2] || I.spawns.tr[0]), ct: at(I.spawns.ct[2] || I.spawns.ct[0]) };
    sites = {}; const far = { tr: nav.distances(home.tr), ct: nav.distances(home.ct) };
    for (const k of ['A', 'B']) {
      const S = I.sites[k], node = at(S), plant = [];
      for (let i = 0; i < nav.count; i++) if (nav.room[i] && nav.gap[i] >= 1 && !nav.low[i] && Math.abs(nav.y[i] - S.y) < 0.7 && world.siteAt(nav.x[i], nav.z[i]) === k) plant.push(i);
      if (!plant.length) plant.push(node);
      const s = sites[k] = { name: k, x: S.x, y: S.y, z: S.z, node, plant, routes: {}, threats: {}, spots: {} };
      for (const side of ['tr', 'ct']) { s.routes[side] = routes(home[side], node); s.threats[side] = s.routes[side].flatMap((r) => [along(r.path, 8), along(r.path, 15)]); }
      s.spots.ct = holdSpots(s, 2.5, 15, s.threats.tr, 14, far);  // defesa: olhando por onde o TR entra
      s.spots.tr = holdSpots(s, 2, 13, s.threats.ct, 14);   // depois de plantar: olhando por onde o CT volta
    }
    const r = nav.solve(home.ct, home.tr), a = along(r, r.length * 0.62), b = along(r, r.length * 0.4), c = along(r, r.length * 0.75);
    mid = { x: c.x, y: c.y - 1.5, z: c.z, node: nav.nearest(c.x, c.y - 1.5, c.z, 3) }; mid.spots = holdSpots(mid, 0, 11, [a, b], 6); mid.length = r.length;
    for (const i of all) i.node = undefined;
    ready = world.name || 'mapa';
    stats.load = performance.now() - t0; stats.nav = nav.stats.ms; stats.nodes = nav.stats.nodes;
    return stats;
  }
  /** Ponto da rota a `back` metros do fim, na altura dos olhos. */
  function along(path, back) {
    let left = back;
    for (let k = path.n - 1; k > 0; k--) {
      const a = path.points[k], b = path.points[k - 1], dx = nav.x[b] - nav.x[a], dz = nav.z[b] - nav.z[a], l = Math.hypot(dx, dz);
      if (l >= left) { const u = left / l; return new THREE.Vector3(nav.x[a] + dx * u, nav.y[a] + (nav.y[b] - nav.y[a]) * u + 1.5, nav.z[a] + dz * u); }
      left -= l;
    }
    const q = path.points[0]; return new THREE.Vector3(nav.x[q], nav.y[q] + 1.5, nav.z[q]);
  }
  /** Até 3 caminhos bem diferentes. via = ponto que obriga a passar por ele. */
  function routes(a, b) {
    const base = nav.solve(a, b), out = [{ path: base, via: -1, length: base.length }], avoid = [];
    if (!base.ok) return out;
    for (let t = 0; t < 3 && out.length < 3; t++) {
      const last = out[out.length - 1].path;
      for (let d = base.length * 0.2; d < last.length * 0.85; d += 3) { const p = along(last, d); avoid.push({ x: p.x, z: p.z, r: 3.2, cost: 4 }); }
      const r = nav.solve(a, b, 0, avoid); if (!r.ok || r.length > base.length * 2.1) break;
      let far = 0, via = -1;
      for (let d = 6; d < r.length - 6; d += 2) { const p = along(r, d); let near = Infinity; for (const o of out) for (let e = 0; e < o.path.length; e += 1.5) { const q = along(o.path, e); near = Math.min(near, Math.hypot(p.x - q.x, p.z - q.z)); } if (near > far) { far = near; via = nav.nearest(p.x, p.y - 1.5, p.z, 1.5); } }
      if (far < 5 || via < 0) break;
      out.push({ path: r, via, length: r.length });
    }
    return out;
  }
  /** Lugares bons para segurar ângulo: veem a chegada, têm proteção em volta e, de preferência, um canto para se esconder com um passo. */
  function holdSpots(S, rMin, rMax, threats, want, far) {
    const early = far && threats.map((p) => far.tr[nav.nearest(p.x, p.y - 1.5, p.z, 2)] ?? 50); // quando o TR chega em cada entrada
    const cand = [], probe = new THREE.Vector3(), to = new THREE.Vector3(), step = Math.max(1, Math.floor(nav.count / 3500));
    const pool = [];
    for (let i = 0; i < nav.count; i += step) { if (!nav.room[i] || nav.low[i] || nav.gap[i] > 2) continue; const d = Math.hypot(nav.x[i] - S.x, nav.z[i] - S.z); if (d >= rMin && d <= rMax && Math.abs(nav.y[i] - S.y) < 4) pool.push(i); }
    for (let t = 0; t < 130 && pool.length; t++) {
      const k = Math.floor(Math.random() * pool.length), i = pool[k]; pool[k] = pool[pool.length - 1]; pool.pop();
      let best = null, bestV = -Infinity, seen = 0;
      for (const p of threats) {
        probe.set(nav.x[i], nav.y[i] + STAND - EYE, nav.z[i]); const d = probe.distanceTo(p); if (d < 5 || d > 38 || !lineOf(probe, p)) continue;
        seen++; let v = Math.min(d, 18) * 0.06;
        if (far) v += clamp(early[threats.indexOf(p)] - far.ct[i], -25, 5) * 0.14; // dá tempo de chegar antes?
        const nx = -(p.z - probe.z) / d * 0.8, nz = (p.x - probe.x) / d * 0.8;
        for (const s of [1, -1]) { to.set(probe.x + nx * s, probe.y, probe.z + nz * s); if (!lineOf(probe, to)) v += 0.5; else if (!lineOf(to, p)) v += 1.6; }
        if (v > bestV) { bestV = v; best = p; }
      }
      if (!best) continue;
      let cover = 0; probe.y = nav.y[i] + 1;
      for (let a = 0; a < 8; a++) { to.set(probe.x + Math.cos(a * 0.785) * 1.6, probe.y, probe.z + Math.sin(a * 0.785) * 1.6); if (!lineOf(probe, to)) cover++; }
      probe.y = nav.y[i] + CROUCH - EYE;
      cand.push({ node: i, look: best, crouch: lineOf(probe, best), score: bestV + cover * 0.3 - seen * 0.12 + (nav.y[i] - S.y > 1.5 ? 0.8 : 0) + Math.random() * 0.4, owner: null });
    }
    cand.sort((a, b) => b.score - a.score);
    const out = [];
    for (const c of cand) { if (out.length >= want) break; if (out.every((o) => Math.hypot(nav.x[o.node] - nav.x[c.node], nav.z[o.node] - nav.z[c.node]) > 2.2)) out.push(c); }
    if (!out.length) out.push({ node: S.node, look: threats[0], crouch: false, score: 0, owner: null });
    return out;
  }

  // ---------- Rodada ----------
  const newBrain = (c, index) => ({
    c, index, unit: null, skill: rnd(0.85, 1.2) * level * (world.info.edge ?? CONFIG.edge)[c.side], taste: 0, job: { points: [], n: 0, ready: true, ok: false }, wp: 0, goal: -1, goalKind: '', done: false, via: -1, spot: null, look: new THREE.Vector3(), holdT: 0, wait: 0, role: 'A', staged: false, stageT: 0,
    yaw: 0, pitch: 0, vy: 0, vp: 0, sightT: 0, trackT: 0, thinkT: 0, clearOfAllies: true,
    target: null, visible: false, point: 0, seenT: 0, react: 0.4, lost: 0, expo: new Float32Array(16), memory: Array.from({ length: 16 }, () => ({ t: -99, x: 0, y: 0, z: 0 })), noise: { t: -99, x: 0, y: 0, z: 0 },
    aim: new THREE.Vector3(), err: 0, ex: 0, ey: 0, onT: 0, kick: 0, kickY: 0, heat: 0, burst: 0, cool: 0, mag: 30, reload: 0, style: 'stand', strafe: 1, strafeT: 0, head: false, scope: 0,
    cover: 0, fleeT: 0, lastX: 0, lastY: 0, lastZ: 0, checkT: 0, stuck: 0, stuckN: 0, side: 1, sideT: 0, dodge: index % 2 ? 1 : -1, plant: -1, glance: 0, glanceT: 0, busy: false, wants: false,
  });
  function reset() {
    if (world.info && ready !== (world.name || 'mapa')) load();
    if (!ready || !world.info) return;
    brains.length = units.length = 0; clock += 1;
    for (const k of ['A', 'B']) { alarm[k] = -99; heat[k] = 0; for (const q of ['tr', 'ct']) for (const s of sites[k].spots[q]) s.owner = null; }
    for (const s of mid.spots) s.owner = null;
    characters.list.forEach((c, i) => {
      const u = { c, isPlayer: false, index: i, side: c.side, alive: c.alive, pos: c.position, vel: c.velocity, height: STAND, noisy: 0, seenT: -99 };
      units.push(u); c.seen = false; if (!c.brain || c.net) return; // c.net: gente
      c.pace = GAME.fast.on ? GAME.fast.bots : 1;
      const b = newBrain(c, i); b.unit = u; b.taste = rnd(0.2, 9); b.yaw = c.yaw; b.sightT = i * 0.009; b.thinkT = i * 0.021; b.lastX = c.position.x; b.lastZ = c.position.z;
      brains.push(b);
    });
    me.index = units.length; units.push(me);
    for (const side of ['tr', 'ct']) {
      const team = brains.filter((b) => b.c.side === side);
      for (const b of team) b.mag = (GAME.weapons[b.c.weapon] || GAME.weapons.ak47).mag;
      team.sort(() => Math.random() - 0.5);
      if (side === 'tr') planTR(team); else planCT(team);
    }
  }
  function planTR(team) {
    const site = Math.random() < 0.5 ? 'A' : 'B', list = sites[site].routes.tr, split = list.length > 1 && Math.random() < 0.55;
    plan.tr = { site, changed: false, group: Math.random() < 0.6 }; // group: junta antes de entrar ou vai chegando
    const calm = Math.random() < 0.25 ? 0 : rnd(2.5, 8); // às vezes é correria; quase sempre o time respira antes de sair
    team.forEach((b, i) => { // o portador vai atrás; parte do time entra por outro lado
      const r = split && i >= 3 ? list[1 + (i % (list.length - 1))] : list[0];
      b.role = site; b.via = r.via; b.wait = calm + (isCarrier(b) ? rnd(1.2, 2.2) : i * 0.35 + rnd(0, 0.5)); b.plant = pick(sites[site].plant);
    });
  }
  function planCT(team) {
    const first = Math.random() < 0.5 ? 'A' : 'B', other = first === 'A' ? 'B' : 'A', order = team.length < 5 ? [first, other, first, other] : [first, other, first, other, Math.random() < 0.65 ? 'mid' : first];
    team.forEach((b, i) => { b.role = order[i % 5]; b.wait = rnd(0, 0.5); });
  }
  const isCarrier = (b) => match.state.bomb?.carrier === b.c;

  // ---------- Metas ----------
  function go(b, node, kind) {
    b.goalKind = kind; if (node < 0) return;
    if (node === b.goal && (b.job.ok || !b.job.ready)) return;
    b.goal = node; b.done = false; b.wp = 1; request(b);
  }
  function request(b, avoid) { stats.repaths++; nav.request(b.job, nav.nearest(b.c.position.x, b.c.position.y, b.c.position.z, 2.5), b.goal, b.taste, avoid || null); b.wp = 1; }
  function release(b) { if (b.spot) { b.spot.owner = null; b.spot = null; } }
  function takeSpot(b, list, closer) {
    let best = null, bs = -Infinity;
    for (const s of list) { if (s.owner && s.owner !== b && s.owner.c.alive) continue; if (s === b.spot) continue; const v = s.score + Math.random() * 1.6 - (closer ? Math.hypot(nav.x[s.node] - b.c.position.x, nav.z[s.node] - b.c.position.z) * 0.12 : 0); if (v > bs) { bs = v; best = s; } }
    if (!best) return !!b.spot;
    release(b); best.owner = b; b.spot = best; b.holdT = rnd(9, 22); go(b, best.node, 'hold'); return true;
  }
  const known = (b, i, age) => clock - b.memory[i].t < age;
  /** Um aliado avisa: todo o time passa a saber onde o inimigo estava (sem ver através da parede). */
  function tell(b, u) {
    for (const o of brains) if (o.c.side === b.c.side && o.c.alive) { const m = o.memory[u.index]; m.t = clock; m.x = u.pos.x; m.y = u.pos.y; m.z = u.pos.z; }
    if (b.c.side === 'ct') for (const k of ['A', 'B']) if (flat(sites[k], u.pos) < 21) { if (!heat[k]) alarm[k] = clock; if (match.state.bomb?.carrier === (u.isPlayer ? 'player' : u.c)) heat[k] = 3; else heat[k] = Math.max(heat[k], count(k, b)); }
  }
  const count = (k, b) => { let n = 0; for (const u of units) if (u.alive && u.side === 'tr' && known(b, u.index, 6) && flat(sites[k], b.memory[u.index]) < 21) n++; return n; };

  function think(b, st) {
    const c = b.c, bomb = st.bomb, planted = bomb.state === 'planted';
    if (b.cover > clock) return;
    if (planted) { afterPlant(b, st, bomb); return; }
    if (c.side === 'tr') {
      if (bomb.state === 'dropped' && bomb.position) { // os dois mais perto vão buscar
        let closer = 0; const d = flat(c.position, bomb.position);
        for (const o of brains) if (o !== b && o.c.alive && o.c.side === 'tr' && flat(o.c.position, bomb.position) < d) closer++;
        if (closer < 2) { release(b); b.via = -1; go(b, nav.nearest(bomb.position.x, bomb.position.y, bomb.position.z, 3), 'fetch'); return; }
      }
      if (bomb.carrier === 'player' && me.alive) for (const k of ['A', 'B']) if (plan.tr.site !== k && flat(me.pos, sites[k]) < 20) { plan.tr.site = k; for (const o of brains) if (o.c.side === 'tr') { o.via = -1; release(o); } }
      if (!plan.tr.changed && alive('tr') <= 3 && Math.random() < 0.012 && !isInside(plan.tr.site)) { plan.tr.changed = true; plan.tr.site = plan.tr.site === 'A' ? 'B' : 'A'; for (const o of brains) if (o.c.side === 'tr') { o.via = -1; o.staged = false; release(o); } }
      const S = sites[plan.tr.site];
      if (b.role !== S.name) { b.role = S.name; b.plant = pick(S.plant); }
      if (isCarrier(b)) { release(b); if (b.via >= 0) { go(b, b.via, 'via'); if (b.done) b.via = -1; } else go(b, b.plant, 'plant'); return; }
      if (b.goalKind === 'fetch') b.goal = -1;
      if (b.via >= 0) { go(b, b.via, 'via'); if (b.done) b.via = -1; return; }
      if (!b.spot || !S.spots.tr.includes(b.spot)) takeSpot(b, S.spots.tr, false);
      else if (b.done && (b.holdT -= CONFIG.thinkEvery) < 0) takeSpot(b, S.spots.tr, true);
      return;
    }
    // CT: segura o lugar dele e gira quando a informação aponta para o outro bomb
    for (const k of ['A', 'B']) if (b.role !== k && heat[k] >= (b.role === 'mid' ? 1 : 2) && clock - alarm[k] > 0.8 + b.index * 0.2) {
      const o = k === 'A' ? 'B' : 'A'; let stay = 0; for (const q of brains) if (q !== b && q.c.alive && q.c.side === 'ct' && q.role === o) stay++;
      if (heat[o] < 2 && (stay >= 1 || heat[k] >= 3 || b.role === 'mid')) { b.role = k; release(b); break; }
    }
    const list = b.role === 'mid' ? mid.spots : sites[b.role].spots.ct;
    if (!b.spot || !list.includes(b.spot)) takeSpot(b, list, false);
    else if (b.done && (b.holdT -= CONFIG.thinkEvery) < 0) { if (Math.random() < 0.2) takeSpot(b, list, true); else b.holdT = rnd(8, 16); }
  }
  const alive = (side) => { let n = 0; for (const u of units) if (u.alive && u.side === side) n++; return n; };
  const isInside = (k) => { for (const u of units) if (u.alive && u.side === 'tr' && flat(u.pos, sites[k]) < 14) return true; return false; };

  function afterPlant(b, st, bomb) {
    const c = b.c, S = sites[bomb.site] || sites.A, d = flat(c.position, bomb.position);
    if (b.fleeT === 1) { if (d > 19) b.done = true; return; }
    const someone = st.action?.kind === 'defuse' ? st.action.who : null;
    if (c.side === 'tr') {
      if (bomb.left < 5.5 && !someone && d < 15) { flee(b, bomb.position); return; }
      if (someone && d < 25) { go(b, nav.nearest(bomb.position.x, bomb.position.y, bomb.position.z, 3), 'rush'); return; } // estão desarmando: vai para cima
      if (!b.spot || !S.spots.tr.includes(b.spot) || b.goalKind !== 'hold') takeSpot(b, S.spots.tr, true);
      return;
    }
    if (someone && someone !== c) { if (!b.spot || !S.spots.tr.includes(b.spot)) takeSpot(b, S.spots.tr, true); return; }
    const need = 6.2 + Math.max(0, d - 1) / 5;
    if (someone !== c && bomb.left < need) { if (d < 18) flee(b, bomb.position); else { release(b); b.done = true; b.goalKind = 'save'; } return; }
    let closer = 0; for (const o of brains) if (o !== b && o.c.alive && o.c.side === 'ct' && !(o.fleeT === 1) && flat(o.c.position, bomb.position) < d - (b.wants ? 2 : 0)) closer++;
    b.wants = closer === 0;
    if (b.wants) { release(b); go(b, nav.nearest(bomb.position.x, bomb.position.y, bomb.position.z, 3), 'defuse'); }
    else if (!b.spot || !S.spots.tr.includes(b.spot)) takeSpot(b, S.spots.tr, false);
  }
  function flee(b, from) {
    release(b); let best = -1, bs = -Infinity;
    for (let t = 0; t < 40; t++) { const i = Math.floor(Math.random() * nav.count); if (!nav.room[i]) continue; const d = Math.hypot(nav.x[i] - from.x, nav.z[i] - from.z), l = Math.hypot(nav.x[i] - b.c.position.x, nav.z[i] - b.c.position.z); if (d < 18) continue; const v = -l; if (v > bs) { bs = v; best = i; } }
    b.fleeT = 1; if (best >= 0) go(b, best, 'flee');
  }
  /** Recuar: ponto perto que o inimigo não enxerga. */
  function takeCover(b, tx, ty, tz, time) {
    const p = b.c.position; let best = -1, bs = Infinity; v1.set(tx, ty, tz);
    for (let t = 0; t < 18; t++) {
      const a = Math.random() * TAU, r = rnd(1.2, 8), i = nav.nearest(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 1.2); if (i < 0) continue;
      const d = Math.hypot(nav.x[i] - p.x, nav.z[i] - p.z), closer = Math.hypot(nav.x[i] - tx, nav.z[i] - tz) < Math.hypot(p.x - tx, p.z - tz) * 0.7; if (closer || d > bs) continue;
      v2.set(nav.x[i], nav.y[i] + 1.5, nav.z[i]); if (lineOf(v1, v2)) continue;
      v2.y -= 0.8; if (lineOf(v1, v2)) continue;
      bs = d; best = i;
    }
    b.cover = clock + time; if (best < 0) return false;
    release(b); go(b, best, 'cover'); return true;
  }

  // ---------- Sentidos ----------
  function sense(b) {
    const c = b.c, u0 = b.unit; let bestS = Infinity, best = null;
    eyeOf(u0, eye);
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.side === c.side || !u.alive) { b.expo[i] = 0; continue; }
      const dx = u.pos.x - eye.x, dz = u.pos.z - eye.z, d = Math.hypot(dx, dz), ang = Math.abs(wrap(Math.atan2(-dx, -dz) - b.yaw));
      let see = 0;
      if (d < CONFIG.sight && (ang < CONFIG.cone || d < CONFIG.near)) see = sees(eye, u);
      if (!see) {
        b.expo[i] = Math.max(0, b.expo[i] - 0.06);
        if (d < CONFIG.hearStep && Math.abs(u.pos.y - c.position.y) < 4 && Math.hypot(u.vel.x, u.vel.z) > 3.9 && clock - b.noise.t > 0.8) { hear(b, u.pos, 1.4); if (c.side === 'ct') for (const k of ['A', 'B']) if (!heat[k] && flat(sites[k], u.pos) < 21) { alarm[k] = clock; heat[k] = 1; } }
        continue;
      }
      b.expo[i] += CONFIG.sightEvery;
      const need = b.react * (1 + d / 70 + ang * 0.7) * (known(b, i, 2.5) ? 0.55 : 1) * (b.busy ? 1.35 : 1) * posture(b);
      if (b.expo[i] < need) continue;
      if (clock - b.memory[i].t > 0.3) tell(b, u);
      else { const m = b.memory[i]; m.t = clock; m.x = u.pos.x; m.y = u.pos.y; m.z = u.pos.z; }
      const s = d + ang * 9 - (u === b.target ? 7 : 0);
      if (s < bestS) { bestS = s; best = u; }
    }
    if (best && best !== b.target) engage(b, best);
  }
  const posture = (b) => (b.done && b.goalKind === 'hold' && !b.busy ? CONFIG.holding[b.c.side] : b.c.move.gait === 'run' ? CONFIG.running : 1);
  /** 0 não vê, 1 cabeça, 2 tronco, 3 os dois. */
  function sees(from, u) {
    aimP.set(u.pos.x, u.pos.y + u.height - 0.16, u.pos.z); let r = lineOf(from, aimP) ? 1 : 0;
    aimP.y = u.pos.y + u.height * 0.62; if (lineOf(from, aimP)) r |= 2;
    return r;
  }
  function engage(b, u) {
    b.target = u; b.visible = true; b.seenT = clock; b.onT = 0; b.lost = 0; b.trackT = 0;
    const d = flat(u.pos, b.c.position), r = Math.random();
    b.style = GAME.weapons[b.c.weapon]?.category === 'sniper' ? 'stand' : d > 11 && r < 0.22 ? 'crouch' : r < 0.6 ? 'strafe' : 'stand';
    b.err = rnd(CONFIG.errorStart[0], CONFIG.errorStart[1]) / b.skill * posture(b); const a = Math.random() * TAU; b.ex = Math.cos(a) * b.err; b.ey = Math.sin(a) * b.err * 0.6;
    b.aim.set(u.pos.x, u.pos.y + u.height * 0.64, u.pos.z); b.burst = 0; b.scope = GAME.weapons[b.c.weapon]?.category === 'sniper' ? rnd(0.32, 0.55) : 0; b.react = Math.max(0.12, rnd(CONFIG.reaction[0], CONFIG.reaction[1]) / b.skill);
  }
  function hear(b, p, error) { const n = b.noise; n.t = clock; n.x = p.x + rnd(-error, error); n.y = p.y; n.z = p.z + rnd(-error, error); }
  function noise(side, p, range) { for (const b of brains) if (b.c.alive && b.c.side !== side && !b.target && flat(b.c.position, p) < range) hear(b, p, 2.5); }
  bus.on('shot', (e) => { if (ready && match.active && me.alive && e.origin) noise(me.side, e.origin, CONFIG.hearShot); });
  bus.on('botShot', (e) => { if (ready && match.active && e.character?.net) noise(e.character.side, e.character.position, CONFIG.hearShot); }); // tiro de outra pessoa da sala
  bus.on('footstep', (e) => { if (ready && match.active && e.gait === 'run' && e.position === player.state.position) noise(me.side, e.position, CONFIG.hearStep); });
  bus.on('death', (e) => { // CT caiu perto de um bomb: o resto do time fica sabendo e gira
    const c = e.character; if (!ready || !match.active || c?.side !== 'ct') return;
    for (const k of ['A', 'B']) if (flat(sites[k], c.position) < 24) { if (!heat[k]) alarm[k] = clock; heat[k] = Math.max(heat[k], 2) + (heat[k] >= 2 ? 1 : 0); }
  });
  bus.on('hit', (e) => { // levou tiro: vira para quem atirou
    const c = e.character, by = e.by; if (!c?.brain || e.killed || !ready || !match.active) return;
    const b = brains.find((q) => q.c === c), p = by === 'player' ? me.pos : by?.position; if (!b || !p || b.target) return;
    hear(b, p, 0.8); b.noise.hit = true;
  });

  // ---------- Combate ----------
  function fight(b, dt, st) {
    const c = b.c, u = b.target, cfg = GAME.weapons[c.weapon] || GAME.weapons.ak47, m = c.move;
    if (!u.alive) { b.target = null; b.visible = false; b.burst = 0; b.cool = Math.max(b.cool, 0.15); return false; }
    eyeOf(b.unit, eye);
    if ((b.trackT -= dt) <= 0) { b.trackT = CONFIG.trackEvery; b.point = sees(eye, u); b.visible = b.point > 0; if (b.visible) { b.seenT = clock; const M = b.memory[u.index]; M.t = clock; M.x = u.pos.x; M.y = u.pos.y; M.z = u.pos.z; } }
    const gone = clock - b.seenT;
    if (gone > 1.1) { // perdeu de vista: segura o ângulo um pouco, depois segue a vida
      b.target = null; b.visible = false; b.holdT = Math.max(b.holdT, 2); hear(b, b.memory[u.index], 0.3);
      if (c.health < CONFIG.hurt && Math.random() < 0.6) takeCover(b, b.aim.x, b.aim.y, b.aim.z, rnd(1.5, 3));
      return false;
    }
    const d = Math.max(1, flat(u.pos, c.position)); b.onT += dt;
    if (b.visible) {
      const k = 1 - Math.exp(-CONFIG.lag * dt), high = b.head || b.point === 1; // só a cabeça à mostra: mira nela
      b.aim.x += (u.pos.x - b.aim.x) * k; b.aim.z += (u.pos.z - b.aim.z) * k; b.aim.y += (u.pos.y + (high ? u.height - 0.17 : u.height * (b.point === 2 ? 0.58 : 0.64)) - b.aim.y) * k;
    }
    // erro que assenta com o tempo e oscila sempre um pouco
    const settle = Math.exp(-b.onT / CONFIG.errorSettle), rest = CONFIG.errorRest / b.skill * (1 + Math.min(1, Math.hypot(u.vel.x, u.vel.z) / 5)), t = clock * 1.7 + b.index;
    const wantYaw = Math.atan2(-(b.aim.x - eye.x), -(b.aim.z - eye.z)) + b.ex * settle + rest * Math.sin(t * 1.9 + b.taste), wantPitch = Math.atan2(b.aim.y - eye.y, d) + b.ey * settle + rest * 0.7 * Math.sin(t * 2.7);
    turnTo(b, wantYaw, wantPitch, CONFIG.aimSpring, CONFIG.aimTop, dt);
    // corpo: parado para atirar; entre rajadas anda de lado
    m.aim = 1; m.x = m.z = 0; m.gait = b.style === 'crouch' ? 'crouch' : 'idle';
    b.strafeT -= dt;
    if (b.style === 'strafe' && b.burst <= 0 && b.cool > 0.08 || !b.clearOfAllies) sidestep(b, u.pos, b.clearOfAllies ? 'run' : 'walk');
    if (b.reload > 0) return true;
    if (b.mag <= 0) { startReload(b, cfg); if (d < 4 || !takeCover(b, b.aim.x, b.aim.y, b.aim.z, cfg.reload + 0.3)) b.style = 'strafe'; return true; }
    if (c.health < CONFIG.hurt * 0.7 && b.onT > 0.8 && d > 8 && Math.random() < dt * 0.35 && takeCover(b, b.aim.x, b.aim.y, b.aim.z, rnd(1.5, 3))) return true;
    b.scope = Math.max(0, b.scope - dt);
    if (!b.visible || b.cool > 0 || b.scope > 0 || st.phase === 'freeze') return true;
    const off = Math.hypot(wrap(Math.atan2(-(b.aim.x - eye.x), -(b.aim.z - eye.z)) - b.yaw), Math.atan2(b.aim.y - eye.y, d) - b.pitch);
    if (off > Math.max(0.03, 0.42 / d) || (cfg.category === 'sniper' && (off > 0.4 / d || b.onT < 0.35))) return true;
    if (b.burst <= 0) { const q = d < CONFIG.sprayRange ? CONFIG.spray : CONFIG.burst; b.burst = cfg.auto ? Math.round(rnd(q[0], q[1])) : 1; b.head = Math.random() < CONFIG.headChance * b.skill; }
    if (!(b.clearOfAllies = laneFree(b, d))) return true;
    shoot(b, cfg);
    b.cool = cfg.boltTime ? cfg.boltTime + rnd(0.15, 0.4) : 60 / cfg.rpm;
    if (--b.burst <= 0 && cfg.auto) b.cool = rnd(CONFIG.pause[0], CONFIG.pause[1]) * (d < CONFIG.sprayRange ? 0.6 : 1);
    if (cfg.category === 'sniper') b.scope = 0.2;
    return true;
  }
  /** Passo de lado em relação ao alvo, sem sair da malha. */
  function sidestep(b, p, gait) {
    const c = b.c, m = c.move, dx = p.x - c.position.x, dz = p.z - c.position.z, l = Math.hypot(dx, dz) || 1;
    if (b.strafeT <= 0) { b.strafeT = rnd(0.3, 0.7); b.strafe = -b.strafe; const x = c.position.x - dz / l * b.strafe * 0.9, z = c.position.z + dx / l * b.strafe * 0.9, a = nav.nearest(c.position.x, c.position.y, c.position.z, 1), q = nav.nearest(x, c.position.y, z, 0.6); if (a < 0 || q < 0 || !nav.trace(a, q)) b.strafe = -b.strafe * (Math.random() < 0.5 ? 1 : 0); if (!b.strafe) { b.strafe = 1; b.strafeT = 0.35; return; } }
    m.x = -dz / l * b.strafe; m.z = dx / l * b.strafe; m.gait = gait;
  }
  function laneFree(b, d) { // aliado na linha de tiro?
    const p = b.c.position, sx = -Math.sin(b.yaw), sz = -Math.cos(b.yaw);
    for (const u of units) {
      if (u === b.unit || !u.alive || u.side !== b.c.side) continue;
      const x = u.pos.x - p.x, z = u.pos.z - p.z, t = x * sx + z * sz; if (t < 0.2 || t > d + 1) continue;
      const y = eye.y + Math.tan(b.pitch) * t; if (y > u.pos.y + u.height + 0.15 || y < u.pos.y - 0.1) continue;
      if (Math.abs(x * sz - z * sx) < 0.42 + t * 0.02) return false;
    }
    return true;
  }
  function startReload(b, cfg) { if (b.reload <= 0 && b.mag < cfg.mag) { b.reload = cfg.reload; b.burst = 0; evReload.character = b.c; evReload.weapon = b.c.weapon; bus.emit('botReload', evReload); } }

  function shoot(b, cfg) {
    const c = b.c, u0 = b.unit, sp = Math.hypot(c.velocity.x, c.velocity.z), moving = !c.onGround || sp > GAME.moving.speed, sniper = cfg.category === 'sniper';
    b.mag--; b.heat = Math.min(b.heat + 1, 14);
    const spread = (sniper ? cfg.spreadAds + (moving ? cfg.spreadMove : 0) : (cfg.spreadHip * 0.45 + cfg.spreadAds + cfg.spreadPerShot * b.heat * 0.55 + cfg.spreadMove * Math.min(1, sp / 5.4)) * (c.crouching ? 0.7 : 1));
    const a = Math.random() * TAU, r = spread * Math.sqrt(Math.random()), yaw = b.yaw + b.kickY + Math.cos(a) * r, pitch = b.pitch + b.kick + Math.sin(a) * r, cp = Math.cos(pitch);
    b.kick += cfg.recoil * CONFIG.recoil * (1 - CONFIG.control); b.kickY += rnd(-1, 1) * cfg.recoil * CONFIG.recoil * 0.5;
    eyeOf(u0, eye); dir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    let limit = 200, left = moving ? GAME.moving.factor : 1, hit = null, body = null, part = '', through = false;
    let solid = world.raycast(eye, dir, limit, hitW);
    while (solid && hitW.pane >= 0 && !characters.raycast(eye, dir, hitW.distance, hitC, c) && !(me.alive && hitPlayer(hitW.distance) < hitW.distance) && world.smash(hitW, dir)) solid = world.raycast(eye, dir, limit, hitW);
    if (solid) { if (hitW.surface === 'glass') { through = true; left *= GAME.pierce.keep.glass; if (world.raycast(eye, dir, limit, hitW, true)) { hit = 'world'; limit = hitW.distance; } } else { hit = 'world'; limit = hitW.distance; } }
    if (characters.raycast(eye, dir, limit, hitC, c)) { hit = 'character'; body = hitC.character; part = hitC.part; limit = hitC.distance; }
    if (me.alive) { const t = hitPlayer(limit); if (t < limit) { hit = 'player'; body = null; part = playerPart; limit = t; } }
    end.copy(eye).addScaledVector(dir, limit);
    stats.shots++; if (b.onT > 0 && hit !== 'world' && hit) { stats.hits++; if (part === 'head') stats.heads++; }
    characters.muzzle(c, muzzle); evShot.character = c; evShot.weapon = c.weapon; evShot.hit = hit; evShot.surface = hit === 'world' ? hitW.surface : ''; evShot.moving = moving;
    bus.emit('botShot', evShot);
    noise(c.side, c.position, CONFIG.hearShot);
    if (hit === 'character' || hit === 'player') {
      const k = cfg.headAlways && part === 'head' ? left / (moving ? GAME.moving.factor : 1) : left, side = hit === 'player' ? me.side : body.side;
      const amount = friendly(side === c.side ? 'ally' : 'enemy', shotDamage(cfg, part, limit, k));
      info.by = c; info.part = part; info.point = end; info.distance = limit; info.weapon = c.weapon; info.moving = moving; info.how = (c.onGround ? 0 : HOW.air) | (through ? HOW.wall : 0);
      if (hit === 'player') player.damage?.(amount, info); else characters.damage(body, net ? amount : shield(c.weapon, part, amount, body), info); // o colete do jogador sai em player.damage
    }
  }
  let playerPart = '';
  /** Jogador: cabeça em esfera, tronco e pernas em cilindros. Devolve a distância ou Infinity. */
  function hitPlayer(max) {
    const p = me.pos, h = me.height, hy = p.y + h - 0.16; let best = Infinity;
    const ox = eye.x - p.x, oz = eye.z - p.z, oy = eye.y - hy, bb = ox * dir.x + oy * dir.y + oz * dir.z, cc = ox * ox + oy * oy + oz * oz - 0.0196, disc = bb * bb - cc;
    if (disc > 0) { const t = -bb - Math.sqrt(disc); if (t > 0 && t < max) { best = t; playerPart = 'head'; } }
    const tube = (r, y0, y1, part) => {
      const A = dir.x * dir.x + dir.z * dir.z; if (A < 1e-6) return;
      const B = ox * dir.x + oz * dir.z, D = B * B - A * (ox * ox + oz * oz - r * r); if (D <= 0) return;
      const t = (-B - Math.sqrt(D)) / A, y = eye.y + dir.y * t; if (t > 0 && t < max && t < best && y >= y0 && y <= y1) { best = t; playerPart = part; }
    };
    tube(0.23, p.y + h * 0.46, p.y + h - 0.28, 'torso'); tube(0.2, p.y + h * 0.27, p.y + h * 0.46, 'thigh'); tube(0.17, p.y, p.y + h * 0.27, 'leg');
    return best;
  }

  function turnTo(b, yaw, pitch, w, top, dt) {
    const e = wrap(yaw - b.yaw), q = pitch - b.pitch;
    b.vy += (clamp(e * w, -top, top) - b.vy) * (1 - Math.exp(-w * 2.4 * dt)); b.vp += (clamp(q * w, -top * 0.7, top * 0.7) - b.vp) * (1 - Math.exp(-w * 2.4 * dt));
    b.yaw = wrap(b.yaw + b.vy * dt); b.pitch = clamp(b.pitch + b.vp * dt, -1.2, 1.2);
  }

  // ---------- Andar ----------
  function walk(b, dt, st) {
    const c = b.c, m = c.move, p = c.position, j = b.job;
    m.x = m.z = 0;
    if (b.wait > 0) { b.wait -= dt; m.gait = 'idle'; return; }
    if (b.done || b.goal < 0 || !j.ready) { m.gait = 'idle'; b.stuck = 0; b.checkT = 0; b.lastX = p.x; b.lastZ = p.z; return; }
    if (!j.ok) { b.goal = -1; b.wait = 0.3; release(b); if (b.goalKind === 'via') b.via = -1; m.gait = 'idle'; return; }
    let tx, tz, d, last;
    for (;;) {
      const i = j.points[Math.min(b.wp, j.n - 1)]; tx = nav.x[i] - p.x; tz = nav.z[i] - p.z; d = Math.hypot(tx, tz); last = b.wp >= j.n - 1;
      if (last || d > 0.42 || Math.abs(nav.y[i] - p.y) > 1.2) break; b.wp++;
    }
    if (last && d < (b.goalKind === 'via' ? 1.4 : 0.22)) { b.done = true; b.stuck = 0; m.gait = 'idle'; return; }
    // TR junta o grupo antes de entrar no bomb
    if (!b.staged && c.side === 'tr' && st.phase === 'live' && b.goalKind !== 'fetch' && b.goalKind !== 'via') {
      const S = sites[plan.tr.site], s = flat(p, S);
      if (s < 19 && s > 9) { let near = 0; for (const o of brains) if (o !== b && o.c.alive && o.c.side === 'tr' && flat(o.c.position, S) < 21) near++; b.stageT += dt; if (near >= (plan.tr.group ? Math.min(2, alive('tr') - 1) : 0) || b.stageT > 3.5 || st.time < 40) { b.staged = true; if (isCarrier(b)) b.wait = 0.9; } else { m.gait = b.stageT % 2 < 1 ? 'idle' : 'crouch'; b.lastX = p.x; b.lastZ = p.z; return; } } else if (s <= 9) b.staged = true;
    }
    // retomada: o CT espera os outros antes de entrar, enquanto a C4 deixa
    if (c.side === 'ct' && st.phase === 'planted' && b.goalKind !== 'flee' && b.goalKind !== 'cover') {
      const s = flat(p, st.bomb.position); if (s > 17 && s < 25 && st.bomb.left > 15.5) { let far = 0; for (const o of brains) if (o !== b && o.c.alive && o.c.side === 'ct' && flat(o.c.position, st.bomb.position) > 27) far++; if (far) { m.gait = 'idle'; b.checkT = 0; b.lastX = p.x; b.lastZ = p.z; return; } }
    }
    tx /= d || 1; tz /= d || 1;
    const here = j.points[Math.max(0, Math.min(b.wp, j.n - 1) - 1)], there = j.points[Math.min(b.wp, j.n - 1)];
    let low = nav.low[there] && d < 1.5 || nav.low[here] && Math.hypot(nav.x[here] - p.x, nav.z[here] - p.z) < 1 || nav.low[here] && nav.low[there];
    if (!low && c.crouching && !world.canStand(p, 0.36, STAND)) low = true;
    const quiet = b.goalKind === 'hold' && c.side === 'ct' && d < 3 && last || b.goalKind === 'defuse' && last && d < 2;
    m.gait = low ? 'crouch' : quiet || (danger(b) && b.goalKind !== 'cover' && b.goalKind !== 'flee') ? 'walk' : 'run';
    // desvia de quem está na frente
    for (let i = 0; i < units.length; i++) {
      const u = units[i]; if (u === b.unit || !u.alive) continue;
      const ox = u.pos.x - p.x, oz = u.pos.z - p.z, od = Math.hypot(ox, oz); if (od > 1.9 || od < 1e-3 || Math.abs(u.pos.y - p.y) > 1.5) continue;
      const front = (ox * tx + oz * tz) / od; if (front < 0.25) continue;
      const cross = tx * oz - tz * ox, s = Math.abs(cross) > 0.15 ? -Math.sign(cross) : b.dodge, k = (1 - od / 1.9) * front * 1.5, nx = tx - tz * s * k, nz = tz + tx * s * k, n = Math.hypot(nx, nz); tx = nx / n; tz = nz / n;
    }
    if (b.sideT > 0) { b.sideT -= dt; const nx = tx * 0.3 - tz * b.side, nz = tz * 0.3 + tx * b.side; tx = nx; tz = nz; }
    const slow = last && d < 0.7 && !(b.goalKind === 'via') ? Math.max(0.35, d / 0.7) : 1;
    m.x = tx * slow; m.z = tz * slow;
    // travou? encolhe para o lado, passa pelo aliado, refaz o caminho
    if ((b.checkT += dt) > 0.5) {
      const q = Math.hypot(p.x - b.lastX, p.z - b.lastZ, p.y - b.lastY); b.lastX = p.x; b.lastY = p.y; b.lastZ = p.z; b.checkT = 0;
      if (q < 0.22 && slow > 0.6) {
        b.stuck += 0.5; stats.maxStuck = Math.max(stats.maxStuck, b.stuck); b.stuckN++; c.ghost = 1.2; b.side = -b.side; b.sideT = 0.35;
        if (b.stuck >= 1.5 && !low) m.jump = b.stuckN % 2 === 0;
        if (b.stuck >= 1) request(b, b.stuck >= 2 ? [{ x: p.x + tx * 0.9, z: p.z + tz * 0.9, r: 0.7, cost: 8 }] : null);
      } else b.stuck = 0;
    }
  }
  const danger = (b) => { for (let i = 0; i < units.length; i++) if (units[i].alive && units[i].side !== b.c.side && known(b, i, 3.5) && flat(b.memory[i], b.c.position) < 15) return true; return false; };

  /** Sem alvo: para onde olhar. */
  function lookAround(b, dt) {
    const c = b.c, p = c.position, j = b.job; eyeOf(b.unit, eye);
    let x, y, z, spring = CONFIG.idleSpring, top = CONFIG.idleTop, known1 = null, kd = 26;
    for (let i = 0; i < units.length; i++) { const M = b.memory[i]; if (units[i].alive && units[i].side !== c.side && clock - M.t < 4.5) { const d = flat(M, p); if (d < kd) { kd = d; known1 = M; } } }
    const heard = clock - b.noise.t < 2.2, moving = !b.done && b.job.ok && b.wait <= 0;
    if (b.goalKind === 'flee' && moving) known1 = null;
    if (heard && (!moving || b.noise.hit || flat(b.noise, p) < 14)) { x = b.noise.x; y = b.noise.y + 1.4; z = b.noise.z; if (b.noise.hit) { spring = 11; top = 6.5; } }
    else if (known1 && b.goalKind !== 'flee') { x = known1.x; y = known1.y + 1.4; z = known1.z; }
    else if (moving) {
      let k = Math.min(b.wp, j.n - 1), i = j.points[k]; while (k < j.n - 1 && Math.hypot(nav.x[i] - p.x, nav.z[i] - p.z) < 3) i = j.points[++k];
      x = nav.x[i]; y = nav.y[i] + 1.55; z = nav.z[i]; if (Math.hypot(x - p.x, z - p.z) < 1) { if (b.spot && b.goalKind === 'hold') { x = b.spot.look.x; y = b.spot.look.y; z = b.spot.look.z; } else return; }
      if ((b.glanceT -= dt) <= 0) { b.glanceT = rnd(0.7, 2.4); b.glance = Math.random() < 0.45 ? rnd(-0.6, 0.6) : 0; }
    } else if (b.spot) { x = b.spot.look.x; y = b.spot.look.y; z = b.spot.look.z; if ((b.glanceT -= dt) <= 0) { b.glanceT = rnd(1.2, 3.5); b.glance = Math.random() < 0.3 ? rnd(-0.8, 0.8) : rnd(-0.12, 0.12); } }
    else { turnTo(b, b.yaw, 0, spring, top, dt); return; }
    if (!heard) b.noise.hit = false;
    const dx = x - eye.x, dz = z - eye.z; turnTo(b, Math.atan2(-dx, -dz) + (heard || known1 ? 0 : b.glance), clamp(Math.atan2(y - eye.y, Math.hypot(dx, dz)), -0.7, 0.7), spring, top, dt);
  }

  /** Segurar E: plantar e desarmar. true enquanto está ocupado. */
  function work(b, dt, st) {
    const c = b.c, bomb = st.bomb; if (c.blindTime > 0.3) return false;
    let kind = null;
    if (bomb.state === 'carried' && isCarrier(b) && st.phase === 'live' && b.goalKind === 'plant' && b.done) { if (world.siteAt(c.position.x, c.position.z)) kind = 'plant'; else { b.plant = pick(sites[plan.tr.site].plant); b.goal = -1; } }
    if (bomb.state === 'planted' && c.side === 'ct' && b.goalKind === 'defuse' && flat(c.position, bomb.position) < 1.1 && (!st.action || st.action.who === c || st.action.kind !== 'defuse')) kind = 'defuse';
    if (!kind) return false;
    b.done = true; const m = c.move; m.x = m.z = 0; m.gait = 'crouch'; m.aim = 0;
    turnTo(b, b.yaw, -0.6, 6, 3, dt); match.hold(c, kind, dt); return true;
  }

  // ---------- Quadro ----------
  function update(dt) {
    if (!ready || !match.active || dt <= 0) return;
    dt = Math.min(dt, 0.1); clock += dt;
    const st = match.state, on = st.phase === 'live' || st.phase === 'planted';
    me.side = st.side; me.alive = player.state.alive !== false; me.height = STAND + (CROUCH - STAND) * (player.state.crouch || 0);
    for (let i = 0; i < units.length - 1; i++) { const u = units[i]; u.alive = u.c.alive; u.side = u.c.side; u.height = heightOf(u.c); }
    nav.update(260);
    if (heat.A && clock - alarm.A > 14) heat.A = 0; if (heat.B && clock - alarm.B > 14) heat.B = 0;
    for (let i = 0; i < brains.length; i++) {
      const b = brains[i], c = b.c, m = c.move;
      if (!c.alive) { if (b.spot) release(b); b.target = null; if (!b.job.ready) nav.cancel(b.job), (b.job.ready = true); continue; }
      const cfg = GAME.weapons[c.weapon] || GAME.weapons.ak47;
      b.cool = Math.max(0, b.cool - dt); if (b.cool === 0 && b.burst <= 0) b.heat = Math.max(0, b.heat - dt * 14);
      const back = Math.exp(-dt / (cfg.recoilRecover * 0.6)); b.kick *= back; b.kickY *= back;
      if (b.reload > 0 && (b.reload -= dt) <= 0) { b.reload = 0; b.mag = cfg.mag; if (b.goalKind === 'cover') b.cover = Math.min(b.cover, clock + 0.2); }
      m.aim = undefined; m.jump = false;
      if (!on) { m.x = m.z = 0; m.gait = 'idle'; b.target = null; b.visible = false; if (st.phase === 'freeze') { if ((b.thinkT -= dt) <= 0) { b.thinkT = CONFIG.thinkEvery; prepare(b, st); } lookAround(b, dt); } apply(b); continue; }
      if (c.blindTime > 0.25) { // ofuscado: não vê nada, recua devagar às cegas
        b.target = null; b.visible = false; b.expo.fill(0); b.burst = 0; m.gait = 'walk'; m.x = Math.sin(b.yaw) * 0.6; m.z = Math.cos(b.yaw) * 0.6;
        const q = nav.nearest(c.position.x + m.x, c.position.y, c.position.z + m.z, 0.5); if (q < 0 || Math.abs(nav.y[q] - c.position.y) > 0.4) m.x = m.z = 0; apply(b); continue;
      }
      if ((b.sightT -= dt) <= 0) { b.sightT += CONFIG.sightEvery; if (b.sightT < 0) b.sightT = 0; sense(b); }
      if ((b.thinkT -= dt) <= 0) { b.thinkT = CONFIG.thinkEvery; think(b, st); if (!b.target && b.mag < cfg.mag * 0.4 && !danger(b)) startReload(b, cfg); }
      const retreat = b.goalKind === 'cover' && b.cover > clock && !b.done, run = b.goalKind === 'flee' || retreat;
      let fighting = false;
      // quem desarma com pouco tempo, sem ninguém para cobrir, fica no desarme
      const commit = st.action?.kind === 'defuse' && st.action.who === c && (st.action.progress > 0.7 || st.bomb.left - match.defuseTime(c) * (1 - st.action.progress) < 1);
      if (b.target && !commit) { fighting = fight(b, dt, st); if (fighting && run) walk(b, dt, st); }
      b.busy = false;
      if (!fighting) { b.busy = work(b, dt, st); if (!b.busy) { walk(b, dt, st); if (b.done && b.spot?.crouch && b.spot.score % 1 > 0.55 && m.gait === 'idle') m.gait = 'crouch'; lookAround(b, dt); } }
      if (b.reload > 0) m.aim = 0;
      apply(b);
    }
    if (!net) shareView(dt);
  }
  function prepare(b, st) { const w = b.wait; b.wait = 0; think(b, st); b.wait = w; }
  function apply(b) { const m = b.c.move; m.yaw = b.yaw; m.pitch = b.pitch; if (m.x === 0 && m.z === 0 && m.gait !== 'crouch') m.gait = 'idle'; }
  /** c.seen: inimigo que alguém do time do jogador (ou ele) está vendo agora, para o minimapa. */
  function shareView(dt) {
    if ((playerScan -= dt) <= 0 && me.alive) {
      playerScan = 0.1; eyeOf(me, eye);
      for (const u of units) { if (u.isPlayer || !u.alive || u.side === me.side) continue; const ang = Math.abs(wrap(Math.atan2(-(u.pos.x - eye.x), -(u.pos.z - eye.z)) - player.state.yaw)); if (ang < 0.8 && sees(eye, u)) u.seenT = clock; }
    }
    for (const b of brains) if (b.c.alive && b.c.side === me.side && b.target && b.visible) b.target.seenT = clock;
    for (let i = 0; i < units.length - 1; i++) { const u = units[i]; u.c.seen = u.alive && u.side !== me.side && clock - u.seenT < 0.45; }
  }

  return { load, reset, clear() { brains.length = units.length = 0; }, update, setLevel, stats, nav, brains, CONFIG, get sites() { return sites; }, get mid() { return mid; }, get plan() { return plan; } };
}
