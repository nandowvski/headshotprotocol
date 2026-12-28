// node tools/match.test.mjs : partida do Destruição e itens do chão. Jogador, armas, itens e partida de verdade; mundo e bots são dublês.
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { createBus } from '../src/bus.js';
import { createPlayer } from '../src/player.js';
import { createWeapons } from '../src/weapons.js';
import { createDrops } from '../src/drops.js';
import { createMatch } from '../src/match.js';
import { createGrenades } from '../src/grenades.js';
import { cleanKeys, table, DEFAULTS } from '../src/keys.js';
import { stubWorld, stubInput, box } from './player.stub.js';

const M = CONFIG.modes.destruicao, V = (x, y, z) => new THREE.Vector3(x, y, z);
const EVENTS = ['roundStart', 'roundLive', 'plantStart', 'plantStop', 'planted', 'defuseStart', 'defuseStop', 'defused', 'bombTick', 'bombExplode', 'roundEnd', 'matchEnd', 'sideSwap', 'drop', 'pick', 'dropLand', 'bombDrop', 'bombPick', 'playerHurt', 'playerDeath', 'kill', 'equip', 'reload', 'noGrenade', 'explode'];

/** Mundo plano com caixas, bomb A em x>10 e bomb B em x<-10. */
function makeWorld(boxes) {
  const w = stubWorld(boxes), row = (z, yaw) => [0, 1, 2, 3, 4].map((i) => ({ x: (i - 2) * 1.5, y: 0, z, yaw }));
  w.name = 'treino'; w.loads = [];
  w.load = (n) => { w.name = n; w.loads.push(n); w.info = n === 'fabrica' ? { spawns: { tr: row(20, 0), ct: row(-20, Math.PI) }, sites: { A: { x: 14, y: 0, z: 0 }, B: { x: -14, y: 0, z: 0 } } } : null; };
  w.info = null; w.bots = [];
  w.siteAt = (x, z) => (Math.abs(z) > 5 ? null : x > 10 && x < 18 ? 'A' : x < -10 && x > -18 ? 'B' : null);
  w.raycast = (o, d, max, out) => { // chão e caixas
    let best = max, hit = null;
    if (d.y < -1e-9 && o.y >= 0) { const t = -o.y / d.y; if (t < best) { best = t; hit = V(0, 1, 0); } }
    for (const b of boxes) {
      let t0 = 0, t1 = best, n = null;
      for (const a of ['x', 'y', 'z']) {
        if (Math.abs(d[a]) < 1e-9) { if (o[a] < b.min[a] || o[a] > b.max[a]) { t0 = 1; t1 = 0; } continue; }
        let p = (b.min[a] - o[a]) / d[a], q = (b.max[a] - o[a]) / d[a]; if (p > q) [p, q] = [q, p];
        if (p > t0) { t0 = p; n = V(0, 0, 0); n[a] = -Math.sign(d[a]); } t1 = Math.min(t1, q);
      }
      if (n && t0 < t1 && t0 < best) { best = t0; hit = n; }
    }
    if (!hit) return false;
    out.distance = best; out.normal.copy(hit); out.point.copy(o).addScaledVector(d, best); out.surface = 'concrete'; return true;
  };
  w.exit = () => false; w.nearEdge = () => false;
  return w;
}
function makeCharacters(bus) {
  const list = [], c = {
    list, bodies: [], loads: 0, xray: false,
    load(spots) { c.loads++; list.length = 0; for (const s of spots) list.push({ ...s, position: s.position.clone(), velocity: V(0, 0, 0), alive: true, health: 100, kills: 0, deaths: 0, onGround: true, move: { pitch: 0 }, isBehind: () => false }); },
    revive(b, p, yaw) { b.position.copy(p); b.yaw = yaw; b.alive = true; b.health = 100; },
    setXray(on) { c.xray = on; }, raycast: () => false, blind() {}, update() {},
    damage(b, n, info = {}) {
      if (!b.alive) return false;
      b.health -= n; if (b.health > 0) return false;
      b.alive = false; b.deaths++;
      bus.emit('death', { character: b, position: b.position, by: info.by === undefined ? 'player' : info.by, part: info.part, weapon: info.weapon }); return true;
    },
  };
  return c;
}
M.pistolRounds = []; // a maioria dos testes usa a rodada comum; a de pistola tem o seu
function game({ boxes = [], random = () => 0.99, infinite = false } = {}) {
  const bus = createBus(), input = stubInput(), world = makeWorld(boxes), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 160), scene = new THREE.Scene(), log = [];
  for (const e of EVENTS) bus.on(e, (d) => log.push([e, { ...d }]));
  const player = createPlayer({ camera, world, input, bus }), characters = makeCharacters(bus);
  const grenades = createGrenades({ scene, camera, world, characters, player, effects: {}, bus });
  const drops = createDrops({ scene, world, bus });
  const weapons = createWeapons({ camera, world, characters, player, grenades, input, bus, drops, infinite });
  const match = createMatch({ bus, world, player, weapons, characters, drops, input, camera, grenades, random });
  const g = { bus, input, world, camera, scene, player, characters, grenades, drops, weapons, match, log, s: match.state, w: weapons.state, p: player.state, think: null,
    step(dt = 1 / 60) { player.update(dt); g.think?.(dt); weapons.update(dt); grenades.update(dt); drops.update(dt); match.update(dt); input.endFrame(); check(g); },
    run(sec, dt = 1 / 60) { for (let i = Math.round(sec / dt); i > 0; i--) g.step(dt); },
    until(fn, max = 200, dt = 1 / 60) { let t = 0; while (!fn()) { g.step(dt); t += dt; assert.ok(t < max, 'nunca aconteceu'); } return t; },
    tap(a) { input.simulate(a, true); g.step(); input.simulate(a, false); }, hold(a) { input.simulate(a, true); }, free(a) { input.simulate(a, false); },
    put(who, x, z, y = 0) { (who === 'player' ? player.state : who).position.set(x, y, z); },
    count: (e) => log.filter((l) => l[0] === e).length, last: (e) => log.filter((l) => l[0] === e).at(-1)?.[1],
    side: (s) => characters.list.filter((c) => c.side === s && c.alive), kill(c, by = null) { characters.damage(c, 999, { by, part: 'head', weapon: 'ak47' }); },
    live(side) { match.start(side); g.run(M.freeze + 0.1); assert.equal(g.s.phase, 'live'); log.length = 0; } };
  player.reset(); weapons.reset(); drops.update(0);
  return g;
}
/** Vale em todo quadro, em qualquer teste. */
function check(g) {
  const { s, w } = g, b = s.bomb, floor = g.drops.bomb;
  assert.ok(w.kind === 'none' || w.owned[w.slot] === w.id, `na mão ${w.id}, no slot ${w.owned[w.slot]}`);
  assert.ok(w.progress >= 0 && w.progress <= 1 && w.mag >= 0);
  if (!g.match.active) { assert.equal(w.owned.bomb, null); return; }
  assert.equal(b.carrier === 'player', !!w.owned.bomb, 'C4 do jogador');
  assert.equal(b.state === 'dropped', floor.live && !floor.planted, `C4 ${b.state} no chão ${floor.live}`);
  if (b.state === 'carried' && s.phase !== 'end') assert.ok(b.carrier === 'player' ? g.p.alive : b.carrier?.alive, 'morto não carrega');
  if (s.action) assert.ok(s.phase === 'live' || s.phase === 'planted');
  assert.ok(s.time >= 0 && b.left >= 0 && s.score.tr <= s.need && s.score.ct <= s.need);
}
const test = (name, fn) => { const t = performance.now(), r = fn(); console.log(`ok  ${name}${r ? '  ' + r : ''}  (${(performance.now() - t).toFixed(0)} ms)`); };
const DTS = [1 / 30, 1 / 60, 1 / 144, 0.05];

// ---------- Soltar e pegar (treino) ----------
test('teclas novas, também para quem já tinha teclas salvas', () => {
  const t = table(DEFAULTS); assert.deepEqual([t.KeyE, t.KeyG, t.Digit6], ['use', 'drop', 'slot6']);
  const old = { ...DEFAULTS, reload: 'KeyE' }; delete old.use; delete old.drop; delete old.slot6;
  const k = cleanKeys(old); assert.equal(k.reload, 'KeyE'); assert.equal(k.drop, 'KeyG'); assert.ok(k.use !== 'KeyE' && new Set(Object.values(k)).size === Object.keys(k).length);
});
test('treino: G solta tudo até ficar de mãos vazias, e nada trava', () => {
  const g = game({ infinite: true }), ids = [];
  g.p.yaw = 0; g.run(0.5);
  for (let i = 0; i < 5; i++) { ids.push(g.w.id); g.tap('drop'); g.run(0.2); }
  assert.deepEqual(ids, ['ak47', 'r9', 'm9', 'he', 'flash']); assert.equal(g.w.kind, 'none'); assert.equal(g.count('drop'), 5);
  g.put('player', 40, 40); g.run(1);
  for (const a of ['fire', 'alt', 'reload', 'inspect', 'drop', 'last', 'wheelUp', 'wheelDown', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'use']) { g.hold(a); g.run(0.2); g.free(a); g.run(0.1); assert.equal(g.w.kind, 'none', a); }
  assert.equal(g.count('drop'), 5); assert.equal(g.count('dropLand'), 5);
  for (const it of g.drops.items) if (it.live) assert.ok(it.rest && it.position.y > 0 && it.position.y < 0.06, `${it.id} ${it.position.y}`);
  // comprar enche o slot vazio; reiniciar devolve tudo
  assert.ok(g.weapons.buy('m4')); assert.equal(g.w.id, 'm4'); g.weapons.reset(); g.drops.reset(); assert.equal(g.w.id, 'ak47'); assert.ok(g.w.owned.flash);
});
test('munição fica guardada na arma solta; pegar de volta só depois de 0,6 s', () => {
  const g = game(); g.run(1); for (let i = 0; i < 4; i++) { g.tap('fire'); g.run(0.3); }
  assert.equal(g.w.mag, 26); g.tap('drop'); assert.equal(g.w.id, 'r9');
  const it = g.drops.items.find((i) => i.live); g.run(0.1); g.put('player', it.position.x, it.position.z); g.run(0.3); assert.equal(g.w.owned.primary, null, 'voltou cedo');
  g.run(1.5); g.put('player', it.position.x, it.position.z); g.run(0.1); assert.equal(g.w.owned.primary, 'ak47'); assert.equal(g.w.id, 'r9', 'não tira a pistola da mão');
  g.tap('slot1'); assert.equal(g.w.mag, 26); assert.equal(g.w.reserve, 90); assert.equal(g.count('pick'), 1);
});
test('slot cheio: passa por cima sem pegar; E troca, com a munição de cada uma', () => {
  const g = game(); g.run(1); g.tap('fire'); g.run(0.3);
  g.drops.spawn('awp', V(1, 0.5, 0), null, { mag: 2, reserve: 7 }); g.run(1); g.put('player', 1, 0); g.run(0.5); assert.equal(g.w.id, 'ak47');
  g.tap('use'); assert.equal(g.w.id, 'awp'); assert.deepEqual([g.w.mag, g.w.reserve], [2, 7]); assert.equal(g.w.action, 'equip');
  g.run(1.5); g.put('player', g.drops.items.find((i) => i.live).position.x, g.drops.items.find((i) => i.live).position.z); g.tap('use'); assert.equal(g.w.id, 'ak47'); assert.equal(g.w.mag, 29);
  // a mesma arma também troca (a do chão pode estar cheia)
  g.drops.reset(); g.drops.spawn('ak47', V(g.p.position.x, 0.5, g.p.position.z), null); g.run(1); g.tap('use'); assert.equal(g.w.mag, 30); assert.equal(g.drops.items.filter((i) => i.live).length, 1);
});
test('soltar no meio de recarga, mira, inspeção, ferrolho e granada', () => {
  for (const [id, prep, ms] of [['ak47', 'reload', 0.4], ['ak47', 'reload', 1.6], ['awp', 'alt', 0.6], ['ak47', 'inspect', 0.5], ['awp', 'fire', 0.3], ['m9', 'fire', 0.1]]) {
    const g = game(); if (id !== 'ak47') g.weapons.select(id); g.run(1.5); if (prep === 'reload') { g.tap('fire'); g.run(0.3); }
    if (prep === 'reload') g.tap(prep); else g.hold(prep); g.run(ms); g.tap('drop'); g.free(prep); g.step();
    assert.notEqual(g.w.id, id); assert.equal(g.w.action, 'equip'); assert.equal(g.w.scoped, false); assert.ok(g.w.ads < 0.1);
    if (prep === 'reload') { assert.equal(g.log.filter((l) => l[0] === 'reload' && l[1].phase === 'cancel').length, 1); assert.equal(g.drops.items.find((i) => i.live).mag, ms > 1 ? 30 : 29); }
    g.run(3); assert.equal(g.w.action, 'idle');
  }
  const g = game(); g.tap('slot4'); g.run(1); g.hold('fire'); g.run(1); assert.equal(g.w.action, 'hold'); g.tap('drop'); g.free('fire'); g.run(1); // pino fora: cai inteira
  assert.equal(g.grenades.active, 0); assert.equal(g.drops.items.find((i) => i.live).id, 'he'); assert.equal(g.w.id, 'ak47');
  const h = game(); h.tap('slot4'); h.run(1); h.tap('fire'); h.until(() => h.w.action === 'throw'); h.tap('drop'); assert.equal(h.count('drop'), 0); h.until(() => h.grenades.active); h.tap('drop'); assert.equal(h.count('drop'), 0, 'solta e jogada ao mesmo tempo');
});
test('troca: slot vazio não faz nada; Q, roda e fim das granadas pulam o que não existe', () => {
  const g = game(); g.run(1); g.tap('slot2'); g.run(0.6); g.tap('drop'); g.run(0.5); assert.equal(g.w.id, 'ak47');
  g.put('player', 50, 0); g.tap('slot2'); assert.equal(g.w.id, 'ak47');
  g.tap('slot3'); g.tap('last'); assert.equal(g.w.id, 'ak47'); g.tap('wheelDown'); assert.equal(g.w.id, 'm9'); g.tap('wheelUp'); g.tap('wheelUp'); assert.equal(g.w.id, 'flash');
  g.weapons.setInventory({ he: 'he' }); g.weapons.setRules({ nades: 1 }); g.run(1); for (let i = 0; i < 3; i++) { g.tap('fire'); g.run(1.5); } assert.equal(g.w.kind, 'none'); assert.equal(g.w.owned.he, null); g.run(3);
  g.tap('slot4'); assert.ok(g.count('noGrenade') > 0);
});
test('itens: param no chão, não atravessam parede, igual em qualquer FPS, sem passar do limite', () => {
  const ends = DTS.map((dt) => { const g = game({ boxes: [box(-3, 0, -3, 3, 3, -2)] }); const it = g.drops.spawn('ak47', V(0, 1.4, 0), V(0.4, 1.5, -6)); for (let t = 0; t < 4; t += dt) g.drops.update(dt); assert.ok(it.rest && it.position.z > -2, it.position.z); return it.position.clone(); });
  for (const e of ends) assert.ok(e.distanceTo(ends[0]) < 0.02);
  const g = game({ boxes: [box(-3, 0, -3, 3, 3, -2)] }); g.weapons.setInventory({}); g.drops.spawn('ak47', V(0, 0.5, -3.4), V(0, 0, 0)); g.run(2); g.put('player', 0, -1.6); g.run(0.3); g.tap('use'); assert.equal(g.w.kind, 'none', 'pegou através da parede');
  const n = g.scene.children.length; for (let i = 0; i < 200; i++) g.drops.spawn('m9', V(i % 7, 1, 5), V(0, 1, 0)); assert.equal(g.scene.children.length, n);
});

// ---------- Partida ----------
test('começo: 10 na partida, freeze parado, compra, C4 do jogador TR e fim da preparação', () => {
  const g = game(); g.match.start('tr');
  assert.equal(g.characters.list.length, 9); assert.equal(g.side('tr').length, 4); assert.equal(g.side('ct').length, 5); assert.ok(g.characters.xray); assert.equal(g.world.name, 'fabrica');
  assert.equal(g.s.bomb.carrier, 'player'); assert.equal(g.w.owned.bomb, 'c4'); assert.equal(g.w.id, 'ak47'); assert.equal(g.w.infinite, false);
  const at = g.p.position.clone(); g.hold('forward'); g.hold('jump'); g.hold('fire'); g.run(4); assert.ok(at.distanceTo(g.p.position) < 0.01); assert.equal(g.w.mag, 30, 'atirou parado');
  assert.ok(g.s.canBuy && g.weapons.buy('awp')); g.free('fire'); g.until(() => g.s.phase === 'live', 12); assert.equal(g.count('roundLive'), 1); g.run(0.5); assert.ok(at.distanceTo(g.p.position) > 0.5);
  assert.equal(g.s.canBuy, false, 'a compra fecha quando a rodada começa'); assert.equal(g.weapons.buy('m4'), false); assert.equal(g.w.id, 'awp');
  const c = game(); c.match.start('ct'); assert.equal(c.w.owned.bomb, null); assert.equal(c.s.bomb.carrier.side, 'tr');
});
test('granada: uma de cada por rodada, mesmo jogando, soltando e comprando de novo', () => {
  const g = game(); g.match.start('ct'); assert.equal(g.w.owned.he, null); assert.ok(g.weapons.buy('he')); assert.ok(g.weapons.buy('flash')); assert.equal(g.s.money, 0); g.run(M.freeze + 0.1); g.weapons.setRules({ buy: true }); g.tap('slot4'); assert.equal(g.w.mag, 1); g.run(1); g.tap('drop'); g.run(0.2); assert.equal(g.weapons.buy('he'), false); assert.equal(g.w.owned.he, null);
  g.tap('slot5'); g.run(1); g.tap('fire'); g.run(1.5); assert.equal(g.weapons.buy('flash'), false); assert.equal(g.w.kind, 'gun');
});
test('plantar: 4 s com qualquer arma na mão, em qualquer FPS; bomba sai da mão e a arma volta', () => {
  for (const dt of DTS) {
    const g = game(); g.live('tr'); g.put('player', 14, 0); g.step(dt); assert.equal(g.s.hint, 'plant'); assert.equal(g.w.id, 'ak47');
    g.hold('use'); const t = g.until(() => g.s.phase === 'planted', 6, dt); assert.ok(Math.abs(t - M.plant) <= dt + 1e-6, `${t} dt ${dt}`);
    assert.deepEqual([g.count('plantStart'), g.count('plantStop'), g.count('planted')], [1, 0, 1]); assert.equal(g.last('planted').site, 'A'); assert.equal(g.w.id, 'ak47'); assert.equal(g.w.owned.bomb, null);
    assert.ok(g.drops.bomb.planted && g.s.bomb.position.distanceTo(g.p.position) < 0.6); assert.ok(g.s.bomb.left > M.bomb - dt - 1e-6);
    const clock = g.s.time; g.free('use'); const boom = g.until(() => g.s.phase === 'over', 40, dt); assert.ok(Math.abs(boom - M.bomb) <= dt * 2, `${boom}`); assert.equal(g.s.time > 0, true); assert.ok(clock > 90);
    assert.equal(g.s.reason, 'bomb'); assert.equal(g.s.score.tr, 1); assert.equal(g.count('bombExplode'), 1); assert.equal(g.p.alive, false, 'em cima da C4 morre');
  }
});
test('plantar cancela: soltar E, andar, pular, soltar a C4, morrer; fora do bomb nem começa', () => {
  const go = () => { const g = game(); g.live('tr'); g.put('player', 14, 0); g.hold('use'); g.run(2); assert.equal(g.s.action?.kind, 'plant'); assert.equal(g.w.id, 'c4'); assert.equal(g.w.action, 'plant'); assert.ok(Math.abs(g.s.action.progress - 0.5) < 0.02); return g; };
  let g = go(); g.free('use'); g.step(); assert.equal(g.s.action, null); assert.equal(g.count('plantStop'), 1); assert.equal(g.w.id, 'ak47'); g.hold('use'); g.run(3.9); assert.equal(g.s.phase, 'live', 'recomeça do zero'); g.run(0.2); assert.equal(g.s.phase, 'planted');
  g = go(); g.hold('left'); g.run(0.5); assert.ok(g.count('plantStop') >= 1);
  g = go(); g.hold('jump'); g.run(0.1); assert.equal(g.count('plantStop'), 1);
  g = go(); g.tap('drop'); assert.equal(g.count('plantStop'), 1); assert.equal(g.s.bomb.state, 'dropped'); assert.equal(g.w.id, 'ak47'); assert.equal(g.count('bombDrop'), 1);
  g = go(); g.player.damage(200, { by: g.side('ct')[0], part: 'head', weapon: 'm4' }); assert.equal(g.s.action, null); assert.equal(g.s.bomb.state, 'dropped'); assert.equal(g.w.kind, 'none'); g.run(0.5);
  g = game(); g.live('tr'); g.put('player', 0, 0); g.hold('use'); g.run(5); assert.equal(g.count('plantStart'), 0); g.put('player', 14, 0, 3); g.p.onGround = true; assert.equal(g.match.hold('player', 'plant'), false, 'no Céu não planta');
  g = game(); g.live('ct'); g.put('player', 14, 0); g.hold('use'); g.run(5); assert.equal(g.count('plantStart'), 0);
});
test('tempo zera durante a plantada: CT vence; se termina antes, vale', () => {
  let g = game(); g.live('tr'); g.put('player', 14, 0); g.until(() => g.s.time < 3.5); g.hold('use'); g.until(() => g.s.phase === 'over', 5); assert.equal(g.s.reason, 'time'); assert.equal(g.s.winner, 'ct'); assert.equal(g.count('plantStop'), 1); assert.equal(g.s.action, null); assert.equal(g.w.id, 'ak47');
  g = game(); g.live('tr'); g.put('player', 14, 0); g.until(() => g.s.time < 4.1); g.hold('use'); g.until(() => g.s.phase !== 'live', 5); assert.equal(g.s.phase, 'planted');
});
/** Partida como CT com a C4 plantada por um bot no bomb A. */
function planted(extra) { const g = game(extra); g.live('ct'); const c = g.s.bomb.carrier; g.put(c, 14, 0); g.think = () => g.match.hold(c, 'plant'); g.until(() => g.s.phase === 'planted', 6); g.think = null; for (const e of g.side('tr')) g.put(e, 0, 30); return g; }
test('desarmar: 6 s; cancela ao soltar, andar e morrer; não atravessa parede', () => {
  for (const dt of DTS) { const g = planted(); g.put('player', 13.2, 0.4); g.step(dt); assert.equal(g.s.hint, 'defuse'); g.hold('use'); const t = g.until(() => g.s.phase === 'over', 12, dt); assert.ok(Math.abs(t - M.defuse) <= dt + 1e-6); assert.equal(g.s.reason, 'defuse'); assert.equal(g.s.bomb.state, 'defused'); g.free('use'); g.run(3, dt); assert.equal(g.count('bombExplode'), 0); }
  let g = planted(); g.put('player', 13.2, 0.4); g.hold('use'); g.run(3); const mag = g.w.mag; g.hold('fire'); g.run(0.3); assert.equal(g.w.mag, mag, 'atirou desarmando'); g.free('use'); g.run(0.2); assert.equal(g.count('defuseStop'), 1); assert.ok(g.w.mag < mag);
  g = planted(); g.put('player', 13.2, 0.4); g.hold('use'); g.run(3); g.hold('left'); g.run(1); assert.equal(g.s.action, null); assert.equal(g.s.phase, 'planted');
  g = planted(); g.put('player', 13.2, 0.4); g.hold('use'); g.run(3); g.player.damage(100, { by: g.side('tr')[0] }); assert.equal(g.s.action, null); assert.equal(g.count('defuseStop'), 1); g.run(0.1);
  g = planted(); const b = g.s.bomb.position; g.world.boxes.push(box(b.x - 3, 0, b.z - 0.9, b.x + 3, 2.5, b.z - 0.6)); g.put('player', b.x, b.z - 1.3); g.hold('use'); g.run(1); assert.equal(g.s.action, null, 'desarmou pela parede');
});
test('dois CTs: um por vez; se o primeiro morre, o outro começa do zero', () => {
  const g = planted(), [a, b] = g.side('ct'); a.kit = b.kit = false; g.put(a, 13.5, 0.5); g.put(b, 14.5, 0.5); let both = 0;
  g.think = () => { const x = a.alive && g.match.hold(a, 'defuse'), y = g.match.hold(b, 'defuse'); if (x && y) both++; };
  g.run(4); assert.equal(g.s.action.who, a); assert.equal(both, 0); g.kill(a, g.side('tr')[0]); g.run(0.1); assert.equal(g.s.action.who, b); assert.ok(g.s.action.progress < 0.05);
  const t = g.until(() => g.s.phase === 'over', 12); assert.ok(Math.abs(t - M.defuse + 0.05) < 0.1); assert.equal(g.count('defused'), 1); assert.equal(g.last('defused').who, b);
});
test('último instante: vale quem chega antes, até dentro do mesmo quadro', () => {
  for (const dt of DTS) for (const [early, want] of [[0.02, 'defuse'], [-0.02, 'bomb'], [0.004, 'defuse'], [-0.004, 'bomb']]) {
    const g = planted(); g.put('player', 13.2, 0.4); g.s.bomb.left = M.defuse + early; g.hold('use'); g.until(() => g.s.phase === 'over', 12, dt); assert.equal(g.s.reason, want, `dt ${dt} folga ${early}`);
    assert.equal(g.count('defused') + g.count('bombExplode'), 1); assert.equal(g.count('roundEnd'), 1); if (want === 'bomb') assert.equal(g.p.alive, false);
  }
});
test('explosão: 100% até 6 m, some em 12 m, parede protege, morte não muda o resultado nem dá kill', () => {
  const g = planted(), [a, b, c, d] = g.side('ct'), o = g.s.bomb.position; g.world.boxes.push(box(o.x - 1, 0, o.z + 3, o.x + 1, 3, o.z + 3.4));
  g.put(a, o.x + 5, o.z); g.put(b, o.x + 11.5, o.z); g.put(c, o.x + 13, o.z); g.put(d, o.x, o.z + 4); g.put('player', 0, -40); g.until(() => g.s.phase === 'over', 40);
  assert.ok(!a.alive && b.alive && b.health < 100 && c.health === 100 && d.health === 100, [a, b, c, d].map((x) => x.health).join()); assert.equal(g.s.winner, 'tr'); assert.equal(g.s.me.kills, 0); assert.equal(g.last('kill').killer, null); assert.equal(g.count('roundEnd'), 1);
  const ticks = g.count('bombTick'); assert.ok(ticks > 45 && ticks < 90, ticks); return `${ticks} bipes`;
});
test('morte: larga a principal e a C4, TR bot pega, câmera assiste aliado e clique troca', () => {
  const g = game(); g.live('tr'); g.put('player', 5, 5); g.run(0.1); const foe = g.side('ct')[0];
  g.player.damage(40, { by: foe, part: 'torso', weapon: 'm4', direction: V(1, 0, 0) }); assert.equal(g.p.health, 60); g.player.damage(80, { by: foe, part: 'head', weapon: 'm4' });
  assert.equal(g.p.health, 0); assert.equal(g.count('playerDeath'), 1); assert.equal(foe.kills, 1); assert.equal(g.s.me.deaths, 1); assert.equal(g.player.damage(50, {}), false); assert.equal(g.last('kill').victim, 'player');
  g.run(0.5); assert.equal(g.s.watching, null); assert.deepEqual(g.drops.items.filter((i) => i.live).map((i) => i.id).sort(), ['ak47', 'c4']); g.hold('forward'); g.run(1); const w = g.s.watching; assert.ok(w?.alive && w.team === 'ally'); assert.ok(g.camera.position.distanceTo(w.position) < 3.5);
  g.tap('fire'); assert.notEqual(g.s.watching, w); g.tap('alt'); assert.equal(g.s.watching, w); g.tap('fire'); g.tap('slot1'); g.tap('drop'); assert.equal(g.w.kind, 'none'); assert.equal(g.weapons.buy('ak47'), false);
  const m = g.side('tr')[1]; g.put(m, g.s.bomb.position.x, g.s.bomb.position.z); g.step(); assert.equal(g.s.bomb.carrier, m); assert.equal(g.last('bombPick').who, m); g.kill(m, foe); g.run(0.2); assert.equal(g.s.bomb.state, 'dropped');
  const ct = g.side('ct')[1]; g.run(1); g.put(ct, g.s.bomb.position.x, g.s.bomb.position.z); g.run(0.5); assert.equal(g.s.bomb.state, 'dropped', 'CT não pega');
  g.kill(g.s.watching, foe); g.step(); assert.ok(g.s.watching.alive); for (const c of g.side('tr')) g.kill(c, foe); assert.equal(g.s.reason, 'kills'); const cam = g.camera.position.clone(); g.run(0.5); assert.equal(g.s.watching, null); assert.ok(cam.distanceTo(g.camera.position) < 0.3);
  g.until(() => g.s.round === 2, 6); assert.ok(g.p.alive && g.p.health === 100 && g.s.watching === null && g.w.owned.primary); g.run(0.2); assert.ok(Math.abs(g.camera.position.y - 1.66) < 0.05);
});
test('jogador TR solta a C4 com G e pega de volta; jogador CT não pega', () => {
  const g = game(); g.live('tr'); g.tap('slot6'); assert.equal(g.w.id, 'c4'); g.run(0.7); g.hold('fire'); g.run(0.3); g.free('fire'); g.tap('drop'); assert.equal(g.s.bomb.state, 'dropped'); assert.equal(g.s.bomb.carrier, null); g.run(1.5);
  g.put('player', g.s.bomb.position.x, g.s.bomb.position.z); g.run(0.1); assert.equal(g.s.bomb.carrier, 'player'); assert.equal(g.last('bombPick').who, 'player'); assert.equal(g.w.id, 'ak47');
  g.weapons.setRules({ buy: true, pay: null }); g.weapons.give("flash"); g.tap('slot5'); assert.equal(g.w.id, 'flash'); g.tap('slot5'); assert.equal(g.w.id, 'c4'); g.tap('slot5'); assert.equal(g.w.id, 'flash');
  const h = game(); h.live('ct'); const c = h.s.bomb.carrier; h.kill(c, 'player'); assert.equal(h.s.me.kills, 1); h.run(1.5); h.put('player', h.s.bomb.position.x, h.s.bomb.position.z); h.run(0.3); h.tap('use'); assert.equal(h.s.bomb.state, 'dropped');
});
test('TR todo morto com C4 plantada: CT ainda precisa desarmar; CT todo morto acaba na hora', () => {
  let g = planted(); for (const c of g.side('tr')) g.kill(c); assert.equal(g.s.phase, 'planted'); g.until(() => g.s.phase === 'over', 40); assert.equal(g.s.winner, 'tr');
  g = planted(); for (const c of g.side('ct')) g.kill(c); assert.equal(g.s.phase, 'planted'); g.player.damage(100, {}); assert.equal(g.s.reason, 'kills'); assert.equal(g.s.winner, 'tr'); const score = g.s.score.tr; g.run(4); assert.equal(g.s.score.tr, score);
  g = planted(); g.s.bomb.left = 2; for (const c of g.side('ct')) g.kill(c); g.player.damage(100, {}); g.run(3); assert.equal(g.count('bombExplode'), 1, 'explode na pausa'); assert.equal(g.count('roundEnd'), 1);
});
test('troca de lado depois da 6ª rodada, placar acompanha o time, vence quem faz 7', () => {
  const g = game({ random: () => 0.3 }); g.match.start('tr'); let swaps = 0; const keep = g.characters.list[0].name;
  for (let r = 1; r <= 13 && g.s.phase !== 'end'; r++) {
    assert.equal(g.s.round, r); assert.equal(g.s.side, r <= 6 ? 'tr' : 'ct'); g.until(() => g.s.phase === 'live', 20);
    const mineWins = r <= 5 || r === 8 || r === 9, mine = g.s.side, foe = mine === 'tr' ? 'ct' : 'tr'; for (const c of g.side(mineWins ? foe : mine)) g.kill(c, mineWins ? 'player' : null); if (!mineWins) g.player.damage(100, { by: g.side(foe)[0] });
    assert.equal(g.s.phase, 'over'); assert.equal(g.last('roundEnd').won, mineWins); g.until(() => g.s.phase !== 'over', 6); swaps = g.count('sideSwap');
    if (r === 6) assert.deepEqual(g.s.score, { ct: 5, tr: 1 });
  }
  assert.equal(swaps, 1); assert.equal(g.s.phase, 'end'); assert.deepEqual(g.s.score, { ct: 7, tr: 2 }); assert.equal(g.last('matchEnd').won, true); assert.equal(g.s.me.kills, 35); assert.equal(g.characters.list[0].name, keep); assert.equal(g.characters.list[0].deaths, 2, 'placar de cada um sobrevive à troca');
  g.hold('forward'); g.run(2); assert.equal(g.s.phase, 'end'); g.free('forward'); g.match.start('ct'); assert.deepEqual(g.s.score, { tr: 0, ct: 0 }); assert.equal(g.s.round, 1); assert.equal(g.s.me.kills, 0);
});
test('primeira rodada: só pistola e uma granada; a segunda volta ao normal, para bots também', () => {
  M.pistolRounds = [1]; const g = game(); g.match.start('ct'); assert.equal(g.w.owned.primary, null); assert.equal(g.w.id, 'r9'); assert.equal(g.w.owned.he, null); assert.equal(g.w.owned.flash, null);
  assert.equal(g.weapons.buy('ak47'), false); assert.ok(g.weapons.buy('deagle')); assert.ok(g.weapons.buy('flash')); assert.ok(g.match.buyKit()); assert.equal(g.s.money, 0); assert.equal(g.weapons.buy('he'), false); assert.ok(g.characters.list.every((c) => ['r9', 'deagle', 'python'].includes(c.weapon)));
  g.run(M.freeze + 0.1); for (const c of g.side('tr')) g.kill(c); g.until(() => g.s.round === 2, 8); assert.equal(g.w.owned.primary, 'ak47'); assert.ok(g.characters.list.every((c) => ['ak47', 'm4', 'awp'].includes(c.weapon))); assert.equal(g.characters.list.filter((c) => c.weapon === 'awp').length, 2); M.pistolRounds = [];
});
test('dinheiro: 800 por rodada; kit só CT, desarma em 4 s; quem vive guarda kit e granada, quem morre perde', () => {
  let g = game(); g.match.start('tr'); assert.equal(g.s.money, 800); assert.equal(g.match.buyKit(), false); assert.ok(g.weapons.buy('he') && g.weapons.buy('flash')); assert.equal(g.s.money, 0);
  g = game(); g.match.start('ct'); assert.ok(g.match.buyKit()); assert.equal(g.match.buyKit(), false); assert.ok(g.weapons.buy('he')); assert.equal(g.weapons.buy('flash'), false); assert.equal(g.w.owned.flash, null);
  assert.equal(g.characters.list.filter((c) => c.kit).length, 2); assert.ok(g.side('tr').every((c) => !c.kit && c.nades.he + c.nades.flash >= 1));
  g.run(M.freeze + 0.1); assert.equal(g.match.buyKit(), false); for (const c of g.side('tr')) g.kill(c); g.until(() => g.s.round === 2, 8); assert.ok(g.s.kit && g.w.owned.he && !g.w.owned.flash); assert.equal(g.s.money, 800);
  const c = g.s.bomb.carrier; g.until(() => g.s.phase === 'live', 20); g.put(c, 14, 0); g.think = () => g.match.hold(c, 'plant'); g.until(() => g.s.phase === 'planted', 5); g.think = null; g.put(c, 0, 30); g.put('player', 13.2, 0.4); g.hold('use'); const t = g.until(() => g.s.phase === 'over', 9); assert.ok(Math.abs(t - 4) < 0.05, `${t}`); g.free('use');
  g.until(() => g.s.phase === 'live', 30); g.player.damage(200, {}); for (const e of g.side('tr')) g.kill(e); g.until(() => g.s.phase === 'freeze', 8); assert.ok(!g.s.kit && !g.w.owned.he);
});
test('matar aliado: 5, 10 e 15 s parado na rodada seguinte; o quarto expulsa; outra partida começa limpa', () => {
  const g = game(); g.live('ct');
  for (const stay of [5, 10, 15]) { g.kill(g.characters.list.find((c) => c.team === 'ally'), 'player'); for (const c of g.side('tr')) g.kill(c); g.until(() => g.s.phase === 'freeze', 8); g.until(() => g.s.phase === 'live', 20); const at = g.p.position.clone(); g.hold('forward'); g.run(stay - 0.2); assert.ok(at.distanceTo(g.p.position) < 0.01, `${stay}`); g.run(1); assert.ok(at.distanceTo(g.p.position) > 1); g.free('forward'); }
  g.kill(g.characters.list.find((c) => c.team === 'ally'), 'player'); assert.equal(g.s.phase, 'end'); assert.ok(g.s.expelled); assert.equal(g.last('matchEnd').won, false); g.run(3); assert.equal(g.s.phase, 'end');
  g.match.start('ct'); assert.equal(g.s.expelled, false); assert.equal(g.s.me.teamKills, 0); g.run(M.freeze + 0.1); const at = g.p.position.clone(); g.hold('forward'); g.run(1); assert.ok(at.distanceTo(g.p.position) > 1);
});
test('6 a 6: melhor de 3, trocando de lado; vence quem faz 2 primeiro', () => {
  for (const [wins, end] of [[[1, 1], 14], [[1, 0, 1], 15], [[0, 1, 0], 15]]) {
    const g = game(); g.match.start('tr');
    while (g.s.phase !== 'end') { const r = g.s.round; g.until(() => g.s.phase === 'live', 20); const mine = r <= 12 ? r % 2 === 1 : !!wins[r - 13], foe = g.s.side === 'tr' ? 'ct' : 'tr'; for (const c of g.side(mine ? foe : g.s.side)) g.kill(c); if (!mine) g.player.damage(100, {}); assert.equal(g.s.phase, 'over'); g.until(() => g.s.phase !== 'over', 6); if (r === 12) { assert.ok(g.s.overtime); assert.deepEqual(g.s.score, { tr: 6, ct: 6 }); } }
    assert.equal(g.s.round, end); assert.equal(g.last('matchEnd').won, !!wins.at(-1)); assert.equal(Math.max(g.s.score.tr, g.s.score.ct), 8);
  }
});
test('reiniciar e sair no meio de tudo: volta ao treino sem deixar nada', () => {
  const cases = { plantando: () => { const g = game({ infinite: true }); g.live('tr'); g.put('player', 14, 0); g.hold('use'); g.run(2); return g; }, desarmando: () => { const g = planted({ infinite: true }); g.put('player', 13.2, 0.4); g.hold('use'); g.run(3); return g; }, morto: () => { const g = game({ infinite: true }); g.live('tr'); g.player.damage(100, {}); g.run(2); return g; }, pausa: () => { const g = game({ infinite: true }); g.live('ct'); for (const c of g.side('tr')) g.kill(c); g.run(1); return g; }, freeze: () => { const g = game({ infinite: true }); g.match.start('tr'); g.run(1); return g; } };
  for (const [name, make] of Object.entries(cases)) {
    let g = make(); g.match.start('tr'); assert.equal(g.s.round, 1, name); assert.equal(g.s.action, null); assert.equal(g.s.bomb.carrier, 'player'); assert.equal(g.drops.items.filter((i) => i.live).length, 0); g.run(0.5); assert.equal(g.s.phase, 'freeze');
    g = make(); g.match.stop(); g.free('use'); g.free('jump'); assert.equal(g.match.active, false); assert.equal(g.world.name, 'treino'); assert.equal(g.w.infinite, true); assert.equal(g.w.id, 'ak47'); assert.ok(g.p.alive && g.p.health === 100 && !g.characters.xray); assert.equal(g.drops.items.filter((i) => i.live).length, 0);
    const at = g.p.position.clone(); g.run(1); g.hold('forward'); g.run(1); assert.ok(at.distanceTo(g.p.position) > 2, `${name}: travou`); g.free('forward'); g.tap('fire'); assert.equal(g.w.mag, 29, name); assert.ok(g.weapons.buy('m4')); g.log.length = 0; g.run(60, 0.05); assert.equal(g.log.filter((l) => /round|bomb|plant|match/.test(l[0])).length, 0); g.match.stop();
  }
});
test('granada do modo: lance longo atravessa o mapa e só explode depois de encostar; fere quem jogou; treino igual', () => {
  const far = (on) => { const g = game(); g.grenades.setMode(on ? M.grenades : null); g.put('player', 200, 0); g.run(0.1); g.grenades.throwOne('he', V(0, 1.6, 0), V(0, Math.sin(0.7), -Math.cos(0.7)), 'long'); const t = g.until(() => g.count('explode'), 8); return [-g.last('explode').position.z, t]; };
  const [a, ta] = far(false), [b, tb] = far(true); assert.ok(Math.abs(ta - 1.7) < 0.05); assert.ok(b > 52, b);
  const me = (on) => { const g = game(); g.grenades.setMode(on ? M.grenades : null); g.grenades.throwOne('he', V(0.5, 0.5, 0), V(0, -1, 0), 'short'); g.run(3); return g.p.health; }; assert.equal(me(false), 100); assert.equal(me(true), 0);
  return `treino ${a.toFixed(0)} m em ${ta.toFixed(1)} s, Destruição ${b.toFixed(0)} m em ${tb.toFixed(1)} s`;
});
test('maratona: 60 mil quadros ao acaso com bots plantando, desarmando e morrendo', () => {
  let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, g = game({ random: R }), acts = ['use', 'drop', 'fire', 'alt', 'reload', 'forward', 'left', 'jump', 'crouch', 'slot1', 'slot3', 'slot5', 'slot6', 'last', 'wheelDown', 'inspect'];
  g.match.start('tr'); let ends = 0, rounds = 0; const why = {}; g.bus.on('roundEnd', (e) => { rounds++; why[e.reason] = (why[e.reason] || 0) + 1; });
  g.think = () => {
    if (R() < 0.01) for (const c of g.characters.list) if (c.alive && R() < 0.5) g.put(c, 14 + R() * 2, R() * 2);
    for (const c of g.characters.list) if (c.alive) g.match.hold(c, c.side === 'tr' ? 'plant' : 'defuse');
    if (R() < 0.0025) { const l = g.characters.list.filter((c) => c.alive); if (l.length) g.kill(l[Math.floor(R() * l.length)], R() < 0.3 ? 'player' : null); }
    if (R() < 0.0008) g.player.damage(R() * 90, { by: g.characters.list[Math.floor(R() * 9)] });
    if (R() < 0.004) g.put('player', R() < 0.5 ? 14 : R() * 30 - 15, R() * 4 - 2);
    if (R() < 0.01) g.weapons.buy(['ak47', 'awp', 'deagle', 'he', 'karambit'][Math.floor(R() * 5)]);
    if (R() < 0.0002) g.match.start(R() < 0.5 ? 'tr' : 'ct');
  };
  for (let i = 0; i < 60000; i++) {
    const a = acts[Math.floor(R() * acts.length)]; if (R() < 0.1) g.input.simulate(a, R() < 0.5);
    g.step([1 / 30, 1 / 60, 0.05][Math.floor(R() * 3)]);
    if (g.s.phase === 'end') { ends++; g.match.start(R() < 0.5 ? 'tr' : 'ct'); }
  }
  assert.ok(rounds > 20 && Object.keys(why).length >= 3); return `${rounds} rodadas ${JSON.stringify(why)}, ${ends} partidas inteiras`;
});
console.log('TUDO CERTO');
