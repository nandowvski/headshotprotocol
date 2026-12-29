// node tools/weapons.test.mjs : regras das armas com dublês simples (sem navegador).
import fs from 'node:fs';
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { createBus } from '../src/bus.js';
import { createWeapons } from '../src/weapons.js';
import { gunDamage } from '../src/ballistics.js';

const { createPlayer } = await import('../src/player.js').catch(() => ({}));
const W = CONFIG.weapons, ALL = Object.keys(W).filter((i) => !['none', 'bomb'].includes(W[i].kind)), GUNS = ALL.filter((i) => W[i].kind === 'gun'), KNIVES = ALL.filter((i) => W[i].kind === 'knife');
const catOf = (id) => CONFIG.weapons[id].category, weightOf = (id) => W[id].weight ?? W[id].category, strongScope = (id) => W[id].scope && !W[id].light, SMGS = GUNS.filter((i) => catOf(i) === 'smg');

function rig(infinite) {
  const down = new Set(), press = new Set(), bus = createBus(), log = [];
  const input = { isDown: (a) => down.has(a), pressed: (a) => press.has(a) };
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 1.66, 0); camera.rotation.order = 'YXZ';
  const target = { part: 'torso', dist: 10, on: false, behind: false, hp: 0, wall: 50, off: 0, damage: [] };
  const fill = (out, o, d, t) => { out.distance = t; out.point.copy(o).addScaledVector(d, t); out.normal.set(0, 0, 1); };
  const world = { raycast(o, d, max, out) { if (target.wall > max) return false; fill(out, o, d, target.wall); out.surface = target.surface || 'wood'; return !target.passed; },
    exit(o, d, at, out) { if (target.solid) return false; target.passed = true; fill(out, o, d, at + (target.thick ?? 0.05)); return true; }, nearEdge: () => !!target.edge };
  const who = target.who = { isBehind: () => target.behind };
  const characters = {
    raycast(o, d, max, out) { // alvo: disco de raio 0,2 à frente, deslocado por off
      if (!target.on || target.dist > max || d.z >= 0) return false;
      const t = target.dist, x = o.x + d.x * t, y = o.y + d.y * t - 1.66;
      if (!target.wide && Math.hypot(x - target.off, y) > 0.2) return false;
      fill(out, o, d, t); out.character = who; out.part = target.part; return true;
    },
    damage(c, amount, i) { target.damage.push(amount); log.push(['damage', amount, i.part]); },
  };
  const player = {
    state: { position: new THREE.Vector3(), speed: 0, onGround: true, crouch: 0 }, cat: '', kicks: [], ads: null,
    setCategory(c) { this.cat = c; }, setAds(...a) { this.ads = a; }, addRecoil(p, y, r) { this.kicks.push([p, y, r]); },
  };
  for (const e of ['shot', 'dryfire', 'equip', 'reload', 'bolt', 'ads', 'swing', 'knifeHit', 'impact', 'pin', 'throw', 'buy', 'noGrenade']) bus.on(e, (d) => log.push([e, d.phase ?? d.active ?? d.heavy ?? d.weapon, d.direction?.clone()]));
  const thrown = [], grenades = { throwOne: (id, o, d, kind) => thrown.push([id, kind]) };
  const w = createWeapons({ camera, world, characters, player, grenades, input, bus, infinite });
  const g = { w, thrown, bus, s: w.state, down, press, log, camera, target, player, t: 0,
    step(dt) { w.update(dt); press.clear(); g.t += dt; },
    run(sec, dt = 1 / 120) { for (let i = Math.round(sec / dt); i > 0; i--) g.step(dt); },
    tap(a, dt = 1 / 120) { press.add(a); g.step(dt); },
    take(id) { w.select(id); g.run(1.2); log.length = 0; player.kicks.length = 0; },
    count: (e, v) => log.filter((l) => l[0] === e && (v === undefined || l[1] === v)).length };
  return g;
}
const test = (name, fn) => { const r = fn(); console.log('ok  ' + name + (r ? '  ' + r : '')); };

test('cadência igual em qualquer dt', () => {
  const out = [];
  for (const id of GUNS) for (const dt of [1 / 30, 1 / 60, 1 / 144, 1 / 240, 0.05, 0.0137]) {
    const g = rig(); g.take(id);
    const times = []; const n = Math.min(W[id].mag, 12);
    let last = 0;
    for (let i = 0; i < 40 / dt && times.length < n; i++) {
      const before = g.count('shot');
      if (W[id].auto) { if (!i) g.press.add('fire'); g.down.add('fire'); } else g.press.add('fire');
      g.step(dt);
      if (g.count('shot') > before) times.push(g.t - g.s.shotAge);
    }
    assert.equal(times.length, n, id);
    const gap = (times[n - 1] - times[0]) / (n - 1), want = 60 / W[id].rpm;
    // automático é exato; no semi o clique repetido cai no quadro seguinte ao pronto
    assert.ok(Math.abs(gap - want) < 1e-6 + (W[id].auto ? 1e-6 : dt), `${id} dt=${dt} ${gap} x ${want}`);
    last = 60 / gap; if (dt === 1 / 60) out.push(`${id} ${last.toFixed(0)}`);
  }
  return out.join(', ');
});

test('tabela de dano por arma, parte e distância', () => {
  for (const id of GUNS) for (const part of ['head', 'torso', 'arm', 'leg']) for (const dist of [2, 12, 40, 100, 180]) {
    const g = rig(); g.take(id);
    Object.assign(g.target, { on: true, wide: true, part, dist, wall: 190 });
    g.tap('fire');
    const [d] = g.target.damage; assert.equal(g.target.damage.length, 1);
    const c = W[id], base = part === 'torso' ? c.torso : c.limb;
    if (part === 'head') { assert.equal(d, c.head, id); assert.equal(d < 100, SMGS.includes(id), id); } // só a submetralhadora não mata de uma vez na cabeça
    else {
      assert.ok(Number.isInteger(d));
      if (!c.falloff || dist <= c.falloff[0]) assert.equal(d, base);
      else if (dist >= c.falloff[1]) assert.equal(d, Math.round(base * c.falloff[2]));
      else assert.ok(d <= base && d >= Math.round(base * c.falloff[2]));
    }
  }
  for (let d = 0, b = 1e9; d < 120; d++) { const v = gunDamage(W.ak47, 'torso', d); assert.ok(v <= b); b = v; }
  assert.ok(100 - gunDamage(W.awp, 'leg', 60) < 10 && 100 - gunDamage(W.awp, 'leg', 60) > 0);
});

test('parede na frente: a bala vara e segue; chão segura', () => {
  const g = rig(); g.take('awp');
  Object.assign(g.target, { on: true, wide: true, dist: 10, wall: 5 }); g.tap('fire');
  assert.equal(g.target.damage.length, 1); assert.equal(g.count('impact'), 2);
  // chão ou fora do campo: a bala morre ali
  const h = rig(); h.take('awp'); Object.assign(h.target, { on: true, wide: true, dist: 10, wall: 5, solid: true }); h.tap('fire');
  assert.equal(h.target.damage.length, 0); assert.equal(h.count('impact'), 1);
});

test('varar: metal tira pouco, concreto tira mais, em toda arma e parte do corpo', () => {
  const rows = [];
  for (const id of GUNS) for (const part of ['head', 'torso', 'leg']) {
    const got = [null, 'metal', 'concrete'].map((surface) => { const g = rig(); g.take(id); Object.assign(g.target, { on: true, wide: true, dist: 4, part, surface, wall: surface ? 5 : 50 }); if (surface) g.target.wall = 2; g.tap('fire'); assert.equal(g.target.damage.length, 1); return g.target.damage[0]; });
    assert.ok(got[1] < Math.max(got[0], id === 'awp' ? 121 : 0) && got[2] < got[1] && got[2] >= 1, `${id} ${part} ${got}`);
    rows.push(`${id} ${part} ${got.join('/')}`);
  }
  return rows.join('  ');
});

test('varar: caminho longo por dentro só com a sniper, e sem matar', () => {
  const one = (id, surface, thick, part = 'torso', edge = false) => { const g = rig(); g.take(id); Object.assign(g.target, { on: true, wide: true, dist: 4, part, surface, wall: 2, thick, edge }); g.tap('fire'); return g.target.damage[0] ?? 0; };
  for (const id of GUNS) for (const surface of ['glass', 'metal', 'wood', 'concrete']) for (const part of ['head', 'torso', 'leg']) {
    const [thin, corner, long] = [0.05, 0.6, 2.4].map((t) => one(id, surface, t, part));
    assert.ok(thin >= corner && corner > 0, `${id} ${surface} ${part} ${thin}/${corner}`);
    if (catOf(id) !== 'sniper') assert.equal(long, 0, `${id} varou 2,4 m`); else if (surface !== 'glass') assert.ok(long >= (id === 'awp' ? 45 : 25) && long < 100, `sniper ${surface} ${part} ${long}`);
  }
  for (const id of GUNS) { const [g, m, c] = ['glass', 'metal', 'concrete'].map((s) => one(id, s, 0.05)); assert.ok(g > m && m > c, `${id} ${g}/${m}/${c}`); }
  for (const id of ['deagle', 'awp']) for (const s of ['metal', 'wood', 'concrete']) for (const t of [0.05, 0.38, 1.2]) { assert.ok(one(id, s, t, 'head') < 100, `${id} matou pelo meio`); if (t > 1) assert.ok(one(id, s, t, 'head', true) < 100, `${id} matou em caminho longo`); if (t < 1) assert.equal(one(id, s, t, 'head', true), 100, `${id} no canto`); }
  assert.equal(one('ak47', 'metal', 0.95), 0); assert.ok(one('awp', 'glass', 0.05) >= 100);
});

test('faca: dano, costas, alcance, parede, leque', () => {
  for (const id of KNIVES) for (const heavy of [false, true]) for (const behind of [false, true]) for (const part of ['head', 'torso', 'leg']) {
    const g = rig(); g.take(id);
    Object.assign(g.target, { on: true, dist: 1.2, behind, part });
    g.tap(heavy ? 'alt' : 'fire'); assert.equal(g.target.damage.length, 0); g.run(1.2);
    assert.deepEqual(g.target.damage, [(heavy ? 65 : 40) * (behind ? 2 : 1)]);
    assert.equal(g.count('knifeHit'), 1); assert.equal(g.count('swing'), 1);
  }
  const hits = (o) => { const g = rig(); g.take('m9'); Object.assign(g.target, { on: true, dist: 1.2 }, o); g.tap('fire'); g.run(1); return g.target.damage.length; };
  assert.equal(hits({ dist: 1.75 }), 0); assert.equal(hits({ dist: 1.65 }), 1); assert.equal(hits({ wall: 1 }), 0);
  assert.equal(hits({ off: 0.35 }), 1); assert.equal(hits({ off: 0.7 }), 0);
  const g = rig(); g.take('m9'); Object.assign(g.target, { on: true, dist: 1.2 }); g.tap('fire'); g.tap('slot1'); g.run(1); assert.equal(g.target.damage.length, 0);
});

test('fogo amigo: aliado leva metade, no máximo 50; inimigo não muda', () => {
  const max = CONFIG.ally.max, half = (d) => Math.min(Math.round(d / 2), 50);
  assert.equal(max, 50); assert.equal(CONFIG.ally.factor, 0.5);
  const one = (id, o, team, key = 'fire') => { const g = rig(); g.take(id); g.target.who.team = team; Object.assign(g.target, { on: true, wide: true, wall: 190 }, o); g.tap(key); g.run(1.2); assert.equal(g.target.damage.length, 1); return g.target.damage[0]; };
  for (const id of GUNS) for (const part of ['head', 'torso', 'arm', 'leg']) for (const dist of [2, 40, 100]) {
    const o = { part, dist }, full = gunDamage(W[id], part, dist), ally = one(id, o, 'ally');
    assert.equal(one(id, o, 'enemy'), full); assert.equal(one(id, o, undefined), full);
    assert.equal(ally, half(full)); assert.ok(ally > 0 && ally <= 50); if (part === 'head') assert.equal(ally, half(W[id].head));
  }
  for (const id of KNIVES) for (const key of ['fire', 'alt']) for (const behind of [false, true]) {
    const o = { dist: 1.2, behind }, full = (key === 'alt' ? 65 : 40) * (behind ? 2 : 1);
    assert.equal(one(id, o, 'enemy', key), full); assert.equal(one(id, o, 'ally', key), half(full));
  }
  // dois tiros na cabeça: o primeiro deixa 50 de vida, o segundo derruba; no inimigo basta um
  for (const id of GUNS) {
    const g = rig(); g.take(id); g.target.who.team = 'ally'; Object.assign(g.target, { on: true, wide: true, part: 'head' });
    const hp = () => g.target.damage.reduce((h, d) => h - d, CONFIG.character.health);
    g.tap('fire'); assert.equal(hp(), 100 - half(W[id].head), id); g.run(2); g.tap('fire'); assert.equal(hp(), 100 - 2 * half(W[id].head), id);
    assert.equal(one(id, { part: 'head' }, 'enemy') >= CONFIG.character.health, !SMGS.includes(id));
  }
});

test('recarga: fases, munição uma vez, bloqueios e cancelamento', () => {
  for (const id of GUNS) for (const dt of [1 / 30, 1 / 240, 0.05]) {
    const c = W[id], g = rig(); g.take(id);
    g.tap('reload'); assert.equal(g.s.action, 'idle', 'cheio não recarrega');
    g.tap('fire'); g.run(1.6); g.log.length = 0;
    const kicks = g.player.kicks.length;
    g.tap('reload', dt); const t0 = g.t; assert.equal(g.s.action, 'reload');
    g.down.add('alt'); g.down.add('fire'); g.press.add('fire');
    while (g.s.action === 'reload') { assert.equal(g.count('shot'), 0); assert.equal(g.s.mag, g.count('reload', 'magin') ? c.mag : c.mag - 1); g.step(dt); }
    assert.ok(Math.abs(g.t - t0 - c.reload) <= dt + 1e-9, `${id} ${g.t - t0}`);
    assert.deepEqual(g.log.filter((l) => l[0] === 'reload').map((l) => l[1]), ['start', 'magout', 'magin', 'bolt', 'end']);
    assert.equal(g.s.reserve, c.reserve - 1); assert.ok(g.player.kicks.length >= kicks);
  }
  const g = rig(); g.take('ak47'); g.tap('fire'); g.run(0.2); g.tap('reload'); g.run(0.3); g.tap('slot2');
  assert.equal(g.count('reload', 'cancel'), 1); g.run(3); g.tap('slot1'); assert.equal(g.s.mag, 29); assert.equal(g.s.reserve, 90);
  // reserva curta e vazia
  const h = rig(); h.take('awp');
  for (let i = 0; i < 40; i++) { h.tap('fire'); h.run(1.5); if (!h.s.mag) { h.tap('reload'); h.run(3.5); } }
  assert.equal(h.s.mag + h.s.reserve, 0); assert.equal(h.count('shot'), 30); h.tap('reload'); assert.equal(h.s.action, 'idle');
});

test('vazia: só R recarrega, um clique seco por aperto', () => {
  const g = rig(); g.take('ak47'); g.press.add('fire'); g.down.add('fire'); g.run(6);
  assert.equal(g.count('shot'), 30); assert.equal(g.count('dryfire'), 1); assert.equal(g.s.action, 'idle'); assert.equal(g.s.mag, 0);
  g.down.clear(); g.tap('fire'); g.run(1); g.tap('fire'); assert.equal(g.count('dryfire'), 3);
});

test('semiautomática: um tiro por clique, com folga de 0,1 s', () => {
  for (const id of GUNS.filter((i) => !W[i].auto)) {
    const g = rig(); g.take(id); g.press.add('fire'); g.down.add('fire'); g.run(3); assert.equal(g.count('shot'), 1);
    g.down.clear(); const gap = 60 / W[id].rpm;
    g.tap('fire'); g.run(gap - 0.08); g.tap('fire'); g.run(0.5); assert.equal(g.count('shot'), 3, id);
    g.run(2); g.tap('fire'); g.run(Math.max(gap - 0.16, 0)); if (gap > 0.17) { g.tap('fire'); g.run(gap); assert.equal(g.count('shot'), 4, id); }
  }
});

test('sniper: ferrolho, luneta fecha no tiro e só abre com outro clique, último tiro também cicla', () => {
  const g = rig(); g.take('awp'); g.down.add('alt'); g.run(0.5); assert.ok(g.s.scoped); assert.ok(g.s.spread < 0.0003);
  for (let n = 5; n > 0; n--) {
    g.log.length = 0; g.tap('fire'); assert.equal(g.s.action, 'bolt'); g.run(0.3); assert.equal(g.s.scoped, false); g.press.add('fire');
    g.run(0.87); assert.equal(g.s.action, 'bolt'); g.run(0.31); assert.ok(!g.s.scoped, 'segurar não reabre'); assert.equal(g.s.action, 'idle'); g.down.delete('alt'); g.run(0.05); g.down.add('alt'); g.run(0.3); assert.ok(g.s.scoped, 'outro clique abre');
    assert.deepEqual(g.log.filter((l) => l[0] === 'bolt').map((l) => l[1]), ['open', 'close']); assert.equal(g.count('shot'), 1);
  }
  g.log.length = 0; const h = rig(); h.take('awp'); h.tap('fire'); h.run(0.2); h.tap('reload'); assert.equal(h.s.action, 'bolt'); h.run(1.1); assert.equal(h.s.action, 'reload');
});

test('troca: teclas, Q, roda, memória e reset', () => {
  const g = rig(); assert.equal(g.s.id, 'ak47'); assert.equal(g.player.cat, 'rifle');
  g.tap('slot1'); assert.equal(g.count('equip'), 0);
g.w.select('m4'); assert.equal(g.s.action, 'equip'); g.tap('fire'); g.run(0.3); assert.equal(g.count('shot'), 0);
  g.tap('slot3'); assert.equal(g.s.id, 'm9'); g.w.select('karambit');
  g.tap('wheelDown'); assert.equal(g.s.id, 'he'); g.tap('wheelDown'); assert.equal(g.s.id, 'flash'); g.tap('wheelDown'); assert.equal(g.s.id, 'smoke'); g.tap('wheelDown'); assert.equal(g.s.id, 'm4'); g.w.select('awp'); assert.equal(g.player.cat, 'sniper');
  for (let i = 0; i < 4; i++) g.tap('wheelUp'); assert.equal(g.s.id, 'karambit'); assert.equal(g.player.cat, 'knife');
  g.w.reset(); assert.equal(g.s.id, 'ak47'); g.tap('fire'); g.tap('slot2'); g.tap('slot1'); assert.equal(g.s.mag, 29); g.tap('slot3'); assert.equal(g.s.id, 'm9');
});

test('Q volta para a arma anterior e nunca muda o modelo', () => {
  const g = rig(), Q = () => { g.tap('last'); return g.s.id; };
  g.w.setLoadout({ pistol: 'deagle', knife: 'butterfly' }); g.w.reset();
  g.tap('slot3'); g.tap('slot2'); for (let i = 0; i < 6; i++) assert.equal(Q(), i % 2 ? 'deagle' : 'butterfly'); // rápido, no meio da troca
  g.run(1); for (let i = 0; i < 6; i++) { assert.equal(Q(), i % 2 ? 'deagle' : 'butterfly'); g.run(1); }
  g.tap('slot1'); assert.equal(Q(), 'deagle'); assert.equal(Q(), 'ak47');
  g.w.buy('m4'); assert.equal(Q(), 'deagle'); assert.equal(Q(), 'm4');
  g.tap('slot4'); g.run(1); for (let i = 0; i < 3; i++) { g.tap('fire'); g.run(2); } assert.equal(g.s.id, 'm4'); assert.equal(Q(), 'deagle'); assert.equal(Q(), 'm4'); // granada acabada é pulada
});

test('espalhamento', () => {
  const rows = [];
  for (const id of GUNS) {
    const c = W[id], v = {};
    const at = (o, alt) => { const g = rig(); g.take(id); Object.assign(g.player.state, o); if (alt) g.down.add('alt'); g.run(1); return g.s.spread; };
    const run = CONFIG.weight[weightOf(id)].run, walk = CONFIG.weight[weightOf(id)].walk;
    v.parado = at({}); v.mira = at({}, 1); v.agachado = at({ crouch: 1 }); v.anda = at({ speed: walk }); v.corre = at({ speed: run }); v.miraAnda = at({ speed: walk * 0.6 }, 1); v.pulo = at({ onGround: false });
    const aims = !!(c.scope || c.optic); if (!aims) assert.equal(v.mira, v.parado); else assert.ok(v.mira === 0); if (strongScope(id)) assert.ok(Math.abs(v.parado - c.spreadHip) < 1e-9); else assert.equal(v.parado, 0); // parado também é exato
    if (strongScope(id)) assert.ok(v.agachado > 0.05); else assert.equal(v.agachado, 0); assert.equal(at({ crouch: 1 }, 1), 0); // agachado: bala no centro exato da mira
    assert.ok(v.agachado <= v.parado && v.parado < v.anda && v.anda < v.corre && v.corre < v.pulo && (!aims || v.miraAnda < v.anda) && v.miraAnda >= v.mira);
    rows.push(`\n     ${id.padEnd(8)}` + Object.entries(v).map(([k, x]) => `${k} ${(x * 57.3).toFixed(2)}°`).join('  '));
  }
  // cone real e uniforme no disco
  const g = rig(); g.take('ak47'); g.player.state.speed = 3; let n = 0, inner = 0, cone = 0; const f = new THREE.Vector3(0, 0, -1);
  while (n < 4000) { g.w.reset(); g.log.length = 0; g.tap('fire'); const a = f.angleTo(g.log.find((l) => l[0] === 'shot')[2]); cone = cone || g.s.spread; assert.ok(cone > 0.005 && a <= cone + 1e-5, `${a} ${cone}`); n++; if (a < cone / Math.SQRT2) inner++; }
  assert.ok(Math.abs(inner / n - 0.5) < 0.04, String(inner / n));
  // spray cresce e recupera, igual em qualquer dt
  const peak = [1 / 30, 1 / 60, 1 / 240].map((dt) => { const g = rig(); g.take('ak47'); g.player.state.speed = 3; const calm = (g.run(1, dt), g.s.spread); g.down.add('fire'); g.press.add('fire'); let m = 0; g.run(1.9, dt); m = g.s.spread; g.down.clear(); g.run(1, dt); assert.ok(m > calm && g.s.spread < calm * 1.06, `${m} ${calm} ${g.s.spread} ${dt}`); return m; });
  assert.ok(Math.max(...peak) - Math.min(...peak) < 0.0012, peak.join());
  return rows.join('') + `\n     spray AK 19 tiros ${(peak[1] * 57.3).toFixed(2)}°`;
});

test('recuo total e padrão fixo', () => {
  const out = [];
  for (const id of GUNS.filter((i) => W[i].auto)) {
    const go = () => { const g = rig(); g.take(id); g.press.add('fire'); g.down.add('fire'); g.run(4); return g.player.kicks; };
    const a = go(); assert.deepEqual(a, go()); let p = 0, y = 0, lo = 0, hi = 0; for (const k of a) { p += k[0]; y += k[1]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    out.push(`${id} ${(p * 57.3).toFixed(1)}° (lado ${(lo * 57.3).toFixed(1)}..${(hi * 57.3).toFixed(1)})`);
  }
  return out.join(', ');
});

test('granadas: pino, segurar, soltar, contagem, acabar, cancelar e comprar', () => {
  const g = rig(); g.take('m4'); g.take('he'); assert.equal(g.s.mag, 3);
  g.tap('fire'); assert.equal(g.s.action, 'pull'); assert.equal(g.s.throwKind, 'long'); g.run(0.5); assert.equal(g.s.action, 'throw'); assert.equal(g.thrown.length, 1); g.run(1.2);
  assert.equal(g.s.mag, 2); assert.equal(g.s.action, 'idle');
  g.down.add('alt'); g.press.add('alt'); g.run(3); assert.equal(g.s.action, 'hold'); assert.equal(g.thrown.length, 1); g.tap('slot1'); g.run(1); assert.equal(g.s.id, 'm4'); g.down.clear();
  g.tap('slot4'); g.run(1); assert.equal(g.s.mag, 2);
  for (let i = 0; i < 2; i++) { g.tap('alt'); g.run(2); }
  assert.deepEqual(g.thrown.map((t) => t[1]), ['long', 'short', 'short']); assert.equal(g.s.id, 'm4'); // acabou: volta a arma de antes
  g.w.select('he'); assert.equal(g.s.id, 'm4'); assert.equal(g.count('noGrenade'), 1); g.tap('slot4'); assert.equal(g.s.id, 'flash'); g.tap('slot1'); g.run(1); // sem explosiva, o 4 vai para a próxima
  g.tap('wheelDown'); g.tap('wheelDown'); g.tap('wheelDown'); assert.equal(g.s.id, 'flash');
  g.w.buy('he'); assert.equal(g.s.id, 'he'); assert.equal(g.s.mag, 3);
  g.w.setLoadout({ primary: 'awp', knife: 'karambit' }); g.w.reset(); assert.equal(g.s.id, 'awp'); g.tap('slot3'); assert.equal(g.s.id, 'karambit'); g.tap('slot4'); assert.equal(g.s.mag, 3);
});

test('recarga automática: liga, desliga e volta ao trocar', () => {
  for (const id of GUNS) {
    const g = rig(); g.w.setAutoReload(true); g.take(id); g.down.add('fire');
    for (let i = 0; i < 3000 && g.count('reload', 'start') === 0; i++) g.tap('fire');
    assert.equal(g.s.mag, 0, id); assert.equal(g.s.action, 'reload'); g.down.clear(); g.run(W[id].reload + 0.1); assert.equal(g.s.mag, W[id].mag);
  }
  const g = rig(); g.take('r9'); for (let i = 0; i < 400; i++) g.tap('fire', 1 / 60); assert.equal(g.s.mag, 0); assert.equal(g.count('reload', 'start'), 0);
  g.w.setAutoReload(true); g.run(0.1); assert.equal(g.s.action, 'reload'); g.tap('slot1'); g.run(1); g.tap('slot2'); g.run(0.6); assert.equal(g.s.action, 'reload');
});

test('luneta por clique: abre, fica, fecha no tiro sem voltar sozinha; troca e recarga fecham', () => {
  { const a = rig(); a.w.setScopeToggle(true, true); for (const id of ["sg553", "aug", "galil", "scout"]) { a.take(id); a.tap("alt"); a.run(0.5); assert.ok(a.s.ads === 1, `${id} abre no clique`); a.tap("alt"); a.run(0.5); assert.equal(a.s.ads, 0, `${id} fecha no outro`); } a.w.setScopeToggle(false, true); a.take("aug"); a.tap("alt"); a.run(0.5); assert.equal(a.s.ads, 0, "opção de segurar"); }
  const g = rig(); g.w.setScopeToggle(true, true); g.take("awp");
  g.tap('alt'); g.run(3); assert.ok(g.s.scoped); g.tap('fire'); g.run(0.4); assert.ok(!g.s.scoped); g.run(1.4); assert.ok(!g.s.scoped, 'não volta sozinha'); g.tap('alt'); g.run(0.5); assert.ok(g.s.scoped);
  g.tap('alt'); g.run(0.5); assert.ok(!g.s.scoped && g.s.ads === 0);
  g.tap('alt'); g.run(0.5); assert.ok(g.s.scoped); g.tap('slot2'); g.tap('slot1'); g.run(1.5); assert.ok(!g.s.scoped);
  g.tap('alt'); g.run(0.5); g.tap('reload'); g.run(4); assert.ok(!g.s.scoped);
  g.w.setScopeToggle(false); g.down.add('alt'); g.run(0.5); assert.ok(g.s.scoped); g.down.clear(); g.run(0.5); assert.ok(!g.s.scoped);
  g.w.setScopeToggle(true); g.take('ak47'); g.down.add('alt'); g.press.add('alt'); g.run(0.5); assert.equal(g.s.ads, 0); g.down.clear(); // sem luneta, o botão direito não mira
});

test('luneta leve: zoom marcado como light (sem tela de sniper), no automático e com espalhamento de rifle; só AWP e Scout têm a forte', () => {
  assert.deepEqual(GUNS.filter(strongScope).sort(), ['awp', 'scout']); assert.deepEqual(GUNS.filter((i) => W[i].light).sort(), ['galil', 'parafal']);
  for (const id of GUNS.filter((i) => W[i].light)) {
    const g = rig(); g.take(id); g.down.add('alt'); g.run(0.6); assert.ok(g.s.light && g.s.scoped, id); assert.equal(g.player.ads[2], false); assert.ok(g.player.ads[1] < 0.6 && g.player.ads[1] > W.scout.adsFov); assert.equal(g.s.spread, 0);
    g.press.add('fire'); g.down.add('fire'); g.run(1); assert.ok(g.count('shot') >= 9 && g.s.light, `${id} atirou ${g.count('shot')}`); g.down.clear(); g.run(0.5); assert.ok(!g.s.light);
    const h = rig(); h.take(id); assert.ok(h.s.spread < 0.02, 'sem luneta continua sendo rifle');
  }
  const s = rig(); s.take('scout'); assert.equal(s.player.cat, 'scout'); assert.ok(CONFIG.weight.scout.run > CONFIG.weight.sniper.run); s.down.add('alt'); s.run(0.6); assert.ok(s.s.scoped && !s.s.light);
});

test('comprar na partida: cobra, recusa com motivo e joga a antiga no chão; no treino é de graça', () => {
  const g = rig(), paid = [], no = [], floor = []; g.bus.on('noBuy', (e) => no.push([e.id, e.reason])); g.w.setDrops({ spawn: (id, a, b, ammo) => { floor.push([id, ammo.mag]); return {}; }, nearest: () => null });
  assert.ok(g.w.buy('awp')); assert.equal(floor.length, 0); g.w.setInventory({ primary: 'ak47', pistol: 'glock', knife: 'm9' }); g.run(1); g.tap('fire'); let why = 'money';
  g.w.setRules({ nades: 1, pay: (id) => { paid.push(id); return why; } }); assert.equal(g.w.buy('awp'), false); assert.equal(g.s.id, 'ak47'); assert.deepEqual(no.at(-1), ['awp', 'money']); assert.equal(floor.length, 0);
  why = ''; assert.ok(g.w.buy('awp')); assert.equal(g.s.id, 'awp'); assert.deepEqual(floor, [['ak47', 29]]); assert.equal(g.w.buy('awp'), false); assert.deepEqual(no.at(-1), ['awp', 'have']); assert.deepEqual(paid, ['awp', 'awp']);
  assert.ok(g.w.buy('vest')); assert.equal(g.s.id, 'awp'); assert.ok(g.w.buy('he')); assert.equal(g.s.mag, 1); assert.equal(floor.length, 1); g.w.setRules({ buy: false }); assert.equal(g.w.buy('m4'), false); assert.deepEqual(no.at(-1), ['m4', 'time']);
  g.w.setRules(); assert.ok(g.w.buy('m4')); assert.equal(floor.length, 1); assert.equal(g.w.buy('vest'), false); assert.deepEqual(no.at(-1), ['vest', 'free']);
  g.w.setInventory({ pistol: 'usp', knife: 'karambit' }); assert.equal(g.s.id, 'usp'); assert.equal(g.s.owned.primary, null); g.w.setInventory(); assert.equal(g.s.id, 'ak47');
});

test('colete do alvo: rules.shield recebe arma, parte e dano, depois do fogo amigo', () => {
  const g = rig(), got = []; g.take('ak47'); g.target.who.team = 'ally'; Object.assign(g.target, { on: true, wide: true }); g.w.setRules({ shield: (...a) => { got.push(a); return 7; } }); g.tap('fire'); assert.deepEqual(got, [['ak47', 'torso', 18, g.target.who]]); assert.deepEqual(g.target.damage, [7]);
});

test('treino: munição reserva e granadas infinitas, pente gasta', () => {
  for (const id of GUNS) { const g = rig(true); g.take(id); for (let k = 0; k < 12; k++) { g.tap('fire'); g.run(1.5); assert.equal(g.s.mag, W[id].mag - 1); g.tap('reload'); g.run(W[id].reload + 1.5); assert.equal(g.s.mag, W[id].mag); assert.equal(g.s.reserve, W[id].reserve); } }
  const g = rig(true); g.take('he'); for (let k = 0; k < 15; k++) { g.tap('fire'); g.run(1.6); assert.equal(g.s.id, 'he'); } assert.equal(g.thrown.length, 15);
});

test('em movimento: 25% menos dano; parado, dano cheio', () => {
  for (const id of GUNS) for (const part of ['head', 'torso', 'leg']) {
    const hit = (speed, onGround = true) => { const g = rig(); g.take(id); g.player.state.speed = speed; g.player.state.onGround = onGround; Object.assign(g.target, { on: true, wide: true, part }); g.tap('fire'); return g.target.damage[0]; };
    const full = part === 'head' ? Math.max(W[id].head, W[id].torso) : gunDamage(W[id], part, 10);
    assert.equal(hit(0), gunDamage(W[id], part, 10)); assert.equal(hit(0.5), hit(0));
    const always = part === 'head' && ['deagle', 'awp'].includes(id); // só estas duas matam na cabeça em movimento
    for (const v of [[5], [2], [0, false]]) assert.equal(hit(...v), always ? 100 : Math.round(full * 0.75), `${id} ${part}`);
    if (part === 'head' && !always) assert.ok(hit(5) <= 75);
  }
});

test('inspecionar: uma vez, sem fim segurando ou apertando, e o tiro corta na hora', () => {
  for (const id of ALL) {
    const g = rig(); g.take(id); g.tap('inspect'); assert.equal(g.s.action, 'inspect', id); g.run(W[id].inspect + 0.1); assert.equal(g.s.action, 'idle', id);
    g.down.add('inspect'); g.tap('inspect'); g.run(W[id].inspect * 5.5); assert.equal(g.s.action, 'inspect'); assert.equal(g.s.turn, 5, id); g.down.clear(); g.run(W[id].inspect); assert.equal(g.s.action, 'idle');
    g.tap('inspect'); for (let k = 0; k < 6; k++) { g.run(W[id].inspect * 0.8); g.tap('inspect'); assert.equal(g.s.action, 'inspect', id); }
    g.log.length = 0; g.tap('fire'); assert.notEqual(g.s.action, 'inspect'); if (W[id].kind === 'gun') assert.equal(g.count('shot'), 1, id); else if (W[id].kind === 'knife') assert.equal(g.count('swing'), 1);
  }
  const g = rig(); g.take('ak47'); g.tap('fire'); g.run(1); g.tap('inspect'); g.run(0.2); g.tap('reload'); assert.equal(g.s.action, 'reload');
  g.take('karambit'); g.tap('inspect'); g.run(0.2); g.w.select('m4'); assert.equal(g.s.action, 'equip');
});

test('coxa leva o mesmo dano do tronco; canela e antebraço nunca matam com um tiro', () => {
  for (const id of GUNS) for (const d of [2, 40, 100]) { assert.equal(gunDamage(W[id], 'thigh', d), gunDamage(W[id], 'torso', d)); for (const p of ['arm', 'leg']) assert.ok(gunDamage(W[id], p, d) < CONFIG.character.health); }
});

test('80 mil passos aleatórios sem quebrar invariantes', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = rig(), acts = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'last', 'wheelUp', 'wheelDown', 'reload', 'fire', 'alt'];
  Object.assign(g.target, { on: true, dist: 1.5 });
  let prev = 'idle', prevId = 'ak47', age = 0, shots = 0; const total = {}, sinceShot = {};
  for (let i = 0; i < 80000; i++) {
    const dt = [1 / 30, 1 / 60, 1 / 144, 1 / 240, 0.05][Math.floor(rnd() * 5)];
    if (rnd() < 0.12) { const a = acts[rnd() < 0.6 ? 8 + Math.floor(rnd() * 3) : Math.floor(rnd() * acts.length)]; if (rnd() < 0.7 || a === 'fire' || a === 'alt') { if (g.down.has(a)) g.down.delete(a); else { g.down.add(a); g.press.add(a); } } }
    for (const a of acts) if (a !== 'fire' && a !== 'alt') g.down.delete(a);
    if (rnd() < 0.05) Object.assign(g.player.state, { speed: rnd() * 7, onGround: rnd() < 0.8, crouch: rnd() });
    if (rnd() < 0.002) { g.w.reset(); for (const k in total) delete total[k]; for (const k in sinceShot) delete sinceShot[k]; }
    prev = g.s.action; prevId = g.s.id; g.log.length = 0; const magBefore = g.s.mag;
    for (const k in sinceShot) sinceShot[k] += dt;
    g.step(dt);
    const s = g.s, c = W[s.id], n = g.count('shot');
    assert.ok(n <= 1);
    if (n) {
      shots++; assert.ok(c.kind === 'gun' && s.id === prevId && magBefore + (g.count('reload', 'magin') ? 99 : 0) > 0);
      if (prev !== 'idle') assert.ok(prev !== s.action || s.action === 'bolt', 'tiro em ação bloqueada'); // só no quadro em que a ação acabou
      if (sinceShot[s.id] !== undefined) assert.ok(sinceShot[s.id] >= Math.min(60 / c.rpm, 0.45) - 0.051);
      sinceShot[s.id] = 0; total[s.id] = (total[s.id] || 0) + 1;
    }
    if (c.kind === 'gun') { assert.ok(s.mag >= 0 && s.mag <= c.mag && s.reserve >= 0 && s.reserve <= c.reserve); assert.equal(s.mag + s.reserve + (total[s.id] || 0), c.mag + c.reserve); }
    assert.ok(s.progress >= 0 && s.progress <= 1 && s.ads >= 0 && s.ads <= 1 && Number.isFinite(s.spread) && s.spread >= 0 && s.spread < 0.35);
    assert.ok(!s.scoped || strongScope(s.id) || s.light); assert.ok(!s.light || W[s.id].light); assert.equal(g.player.cat, weightOf(s.id)); assert.equal(catOf(s.id), s.category);
    age = s.action === prev && s.id === prevId && s.action !== 'idle' && s.action !== 'hold' && !g.count('throw') && !g.count('pin') && !g.count('swing') && !g.count('equip') && !n && !g.count('reload', 'start') ? age + dt : 0; assert.ok(s.action === 'hold' || age < 3.5, `travou em ${s.action}`);
  }
  return `${shots} tiros`;
});
if (fs.existsSync(new URL('../src/player.js', import.meta.url))) test('com o player.js real: câmera sobe no spray, volta e fica igual em qualquer FPS', () => {
  const out = [];
  for (const id of GUNS) {
    const peaks = [];
    for (const dt of [1 / 30, 1 / 60, 1 / 240]) {
      const g = rig(), bus = createBus(), look = { x: 0, y: 0 };
      const input = { move: { x: 0, y: 0 }, isDown: (a) => g.down.has(a), pressed: (a) => g.press.has(a), consumeLook: () => look };
      const world = { raycast: () => false, canStand: () => true, spawn: { position: new THREE.Vector3(), yaw: 0 }, moveBody(p) { p.y = 0; return { onGround: true, surface: 'sand', hitWall: false, groundNormal: new THREE.Vector3(0, 1, 0) }; } };
      const camera = new THREE.PerspectiveCamera(60, 16 / 9), player = createPlayer({ camera, world, input, bus });
      const w = createWeapons({ camera, world, characters: { raycast: () => false }, player, input, bus });
      const step = () => { player.update(dt); w.update(dt); g.press.clear(); };
      player.reset(); w.select(id); for (let t = 0; t < 1.2; t += dt) step();
      assert.ok(Math.abs(camera.rotation.x) < 0.002);
      g.down.add('fire'); g.press.add('fire'); let top = 0; for (let t = 0; t < 4; t += dt) { step(); top = Math.max(top, camera.rotation.x); }
      g.down.clear(); for (let t = 0; t < 2; t += dt) step(); assert.ok(Math.abs(camera.rotation.x) < 0.01, `${id} volta ${camera.rotation.x}`);
      peaks.push(top * 57.3);
    }
    assert.ok(Math.max(...peaks) - Math.min(...peaks) < 0.35 + peaks[0] * 0.12, `${id} ${peaks}`);
    out.push(`${id} ${peaks.map((p) => p.toFixed(1)).join('/')}°`);
  }
  return out.join(', ');
});
console.log('TUDO CERTO');
