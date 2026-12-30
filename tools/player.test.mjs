// node tools/player.test.mjs   -> física e câmera (sem navegador)
import * as THREE from 'three';
import { CONFIG } from '../src/config.js'; import { createBus } from '../src/bus.js'; import { createPlayer } from '../src/player.js';
import { stubWorld, stubInput, box } from './player.stub.js';
const FAST = CONFIG.fast.on; CONFIG.fast.on = false; // aqui se confere a física de base; a movimentação rápida tem um bloco no fim
let fails = 0, n = 0;
const ok = (c, name, info = '') => { n++; if (!c) fails++; console.log(`${c ? 'ok  ' : 'FALHA'} ${name} ${info}`); };
const near = (a, b, e) => Math.abs(a - b) <= e;
const RATES = [30, 60, 144, 240];
function make(boxes, cat = 'rifle', floor) {
  const world = stubWorld(boxes, floor), input = stubInput(), bus = createBus(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 160);
  const player = createPlayer({ camera, world, input, bus }); player.setCategory(cat); player.reset();
  const log = []; for (const e of ['footstep', 'jump', 'land']) bus.on(e, (d) => log.push({ e, ...d, position: d.position.clone() }));
  const g = { world, input, bus, camera, player, s: player.state, log, t: 0, step(dt) { player.update(dt); input.endFrame(); g.t += dt; }, run(sec, fps, fn) { for (let i = 0, k = Math.round(sec * fps); i < k; i++) { fn?.(i / fps); g.step(1 / fps); } } };
  input.simulate('walk', true);
  return g;
}
// Correr é o padrão e Shift anda: aqui os testes começam andando, e 'sprint' solta o Shift.
const key = (g, x, on) => (x === 'sprint' ? g.input.simulate('walk', !on) : g.input.simulate(x, on));
const hold = (g, ...a) => a.forEach((x) => key(g, x, true)), drop = (g, ...a) => a.forEach((x) => key(g, x, false));

for (const cat of Object.keys(CONFIG.weight)) {
  const w = CONFIG.weight[cat];
  for (const [mode, v] of [['walk', w.walk], ['run', w.run]]) {
    const g = make([], cat); hold(g, 'forward'); if (mode === 'run') hold(g, 'sprint');
    let t95 = 0; g.run(1, 1000, () => { if (!t95 && g.s.speed >= v * 0.95) t95 = g.t; });
    const top = g.s.speed; drop(g, 'forward'); const t0 = g.t, z = g.s.position.z; let stop = 0;
    g.run(1, 1000, () => { if (!stop && g.s.speed < 0.01) stop = g.t - t0; });
    ok(near(top, v, 0.01) && near(t95, w.accel, 0.004) && stop <= w.stop + 0.004 && stop > w.stop * 0.7, `${cat} ${mode}`, `v=${top.toFixed(2)} 95%=${t95.toFixed(3)}s para=${stop.toFixed(3)}s desliza=${(z - g.s.position.z).toFixed(2)}m`);
  }
}
{ // trajeto idêntico em qualquer fps
  const ends = RATES.map((f) => { const g = make([]); hold(g, 'forward', 'sprint'); g.run(0.5, f); hold(g, 'jump'); g.run(0.1, f); drop(g, 'jump'); g.run(1.1, f); drop(g, 'forward'); hold(g, 'right'); g.run(0.5, f); drop(g, 'right', 'sprint'); g.run(0.5, f); return g; });
  const p = ends.map((g) => g.s.position), spread = Math.max(...p.map((a) => a.distanceTo(p[3])));
  ok(spread < 0.12, 'trajeto igual a 30/60/144/240', `maior diferença=${(spread * 100).toFixed(1)}cm em ${Math.abs(p[3].z).toFixed(1)}m`);
  ok(ends.every((g) => near(g.camera.fov, ends[3].camera.fov, 0.05)), 'fov igual em qualquer fps');
}
{
  const apex = RATES.map((f) => { const g = make([]); hold(g, 'jump'); let m = 0, air = 0; g.run(1.5, f, () => { m = Math.max(m, g.s.position.y); if (!g.s.onGround) air += 1 / f; }); return [m, air, g.log.filter((l) => l.e === 'jump').length, g.log.filter((l) => l.e === 'land')]; });
  ok(apex.every((a) => near(a[0], 1.1, 0.012) && a[1] / 1.1 < 0.6), 'altura do pulo', apex.map((a) => a[0].toFixed(3)).join(' '));
  ok(apex.every((a) => a[2] === 1), 'espaço segurado não quica');
  ok(apex.every((a) => a[3].length === 1 && near(a[3][0].impact, apex[3][3][0].impact, 0.005)), 'um pouso por pulo, impacto igual', apex.map((a) => a[3][0]?.impact.toFixed(3)).join(' '));
}
for (const h of [0.5, 1.0]) for (const mode of ['run', 'walk']) {
  const r = RATES.map((f) => { const g = make([box(-3, 0, -9, 3, h, -5)]); hold(g, 'forward'); if (mode === 'run') hold(g, 'sprint'); let on = false, worst = 0, py = null;
    for (let i = 0; i < 3 * f && !on; i++) { if (g.s.position.z < -5 + 0.36 + 1.4 && g.s.onGround) hold(g, 'jump'); else drop(g, 'jump'); g.step(1 / f); on = g.s.onGround && near(g.s.position.y, h, 1e-3); if (py !== null) worst = Math.max(worst, Math.abs(g.camera.position.y - py) * f); py = g.camera.position.y; } return on && worst < 9 ? worst : 0; });
  ok(r.every(Boolean), `sobe na caixa de ${h} m (${mode})`, `câmera máx m/s ${r.map((x) => x.toFixed(1)).join(' ')}`);
}
ok(RATES.every((f) => { const g = make([box(-3, 0, -9, 3, 1.5, -5)]); hold(g, 'forward', 'sprint'); let hi = 0; g.run(4, f, (t) => { if (Math.floor(t * 4) % 2) hold(g, 'jump'); else drop(g, 'jump'); hi = Math.max(hi, g.s.onGround ? g.s.position.y : 0); }); return hi < 0.01; }), 'não sobe na caixa de 1,5 m');
{ // olhar
  const g = make([]); const k = 0.0022, full = (2 * Math.PI) / k; const y0 = g.camera.rotation.y;
  for (let i = 0; i < 1000; i++) { g.input.simulateLook(full / 1000, 0); g.step(1 / 144); }
  ok(near(g.camera.rotation.y - y0, -2 * Math.PI, 1e-9), 'volta de 360 exata');
  g.input.simulateLook(0, -1e5); g.step(1 / 60); const up = g.camera.rotation.x; g.input.simulateLook(0, 2e5); g.step(1 / 60);
  ok(near(up, CONFIG.player.maxPitch, 1e-9) && near(g.camera.rotation.x, -CONFIG.player.maxPitch, 1e-9), 'limite para cima e para baixo');
  const h = make([]); h.input.simulateLook(100, 0); h.step(1 / 60); ok(h.camera.rotation.y < 0, 'mouse à direita vira à direita');
}
{ // sem pulo da câmera em passo de tempo zero (pausa)
  const g = make([]); hold(g, 'forward', 'sprint'); g.run(1, 144); const q = g.camera.quaternion.clone(), p = g.camera.position.clone(); g.step(0);
  ok(q.angleTo(g.camera.quaternion) < 1e-9 && p.distanceTo(g.camera.position) < 1e-9, 'dt=0 não mexe na câmera');
}
{ // recuo
  const D = Math.PI / 180, res = RATES.map((f) => { const g = make([]); let hi = 0; g.player.addRecoil(2 * D, 0.5 * D, 0.38); g.run(0.6, f, () => { hi = Math.max(hi, g.camera.rotation.x); }); return [hi / D, g.camera.rotation.x / D]; });
  ok(res.every((r) => r[0] > 1.8 && r[0] <= 2 && near(r[0], res[3][0], 0.12) && Math.abs(r[1]) < 0.1), 'recuo sobe e volta', res.map((r) => r.map((x) => x.toFixed(2))).join(' | '));
  const g = make([]); for (let i = 0; i < 30; i++) { g.player.addRecoil(0.32 * D, 0, 0.38); g.run(0.1, 60); } const climb = g.camera.rotation.x / D; ok(climb > 8.5 && climb < 9.7, 'spray acumula', `${climb.toFixed(2)}° de 9,6°`);
  const c = make([]); let lo = 9; c.player.addRecoil(3 * D, 0, 0.4); c.run(0.1, 144); c.input.simulateLook(0, (3 * D) / 0.0022); c.run(1, 144, () => { lo = Math.min(lo, c.camera.rotation.x); });
  ok(Math.abs(c.camera.rotation.x) < 0.1 * D && c.s.pitch === 0, 'compensar não passa do ponto', `${(c.camera.rotation.x / D).toFixed(3)}°`);
  const m = make([]); m.player.addRecoil(3 * D, 0, 0.4); m.run(0.3, 144); m.input.simulateLook(0, (1 * D) / 0.0022); let low = 9; m.run(1, 240, () => { low = Math.min(low, m.camera.rotation.x); }); ok(low > m.camera.rotation.x - 0.03 * D && low > -0.3 * D, 'compensar durante a volta não passa do ponto', `mín ${(low / D).toFixed(3)}° final ${(m.camera.rotation.x / D).toFixed(3)}°`);
}
{ // campo de visão
  const g = make([]); const h = (v) => 2 * Math.atan(Math.tan(v * Math.PI / 360) * 16 / 9) * 180 / Math.PI;
  ok(near(h(g.camera.fov), 90, 0.01), '90° horizontal em 16:9', `vertical=${g.camera.fov.toFixed(2)}`);
  let worst = 0, last = g.camera.fov; const watch = (sec, fn) => g.run(sec, 240, (t) => { fn?.(t); worst = Math.max(worst, Math.abs(g.camera.fov - last) * 240); last = g.camera.fov; });
  hold(g, 'forward', 'sprint'); watch(1.5); const run = h(g.camera.fov); drop(g, 'forward', 'sprint'); g.player.setCategory('knife'); watch(1.5); const kn = h(g.camera.fov); hold(g, 'forward', 'sprint'); watch(1.5); const kr = h(g.camera.fov);
  g.player.setCategory('sniper'); drop(g, 'sprint', 'forward'); watch(1.5, (t) => g.player.setAds(Math.min(1, t / 0.24), 0.25, t > 0.2)); const sc = g.camera.fov;
  ok(near(run, 94, 0.1) && near(kn, 93, 0.1) && near(kr, 100, 0.1) && near(Math.tan(sc * Math.PI / 360) / (9 / 16), 0.25, 0.001), 'aberturas', `correndo=${run.toFixed(1)} faca=${kn.toFixed(1)} faca correndo=${kr.toFixed(1)} luneta v=${sc.toFixed(1)}`);
  ok(worst < 400, 'fov sem tranco', `máx ${worst.toFixed(0)}°/s`);
  const before = g.camera.rotation.y; g.input.simulateLook(100, 0); g.step(1 / 240); ok(near(before - g.camera.rotation.y, 0.22 * 0.25, 0.001), 'sensibilidade acompanha o zoom');
}
{ // fatores de velocidade
  const sp = (fn) => { const g = make([]); hold(g, 'forward'); fn(g); g.run(1, 120); return g.s; }, W = CONFIG.weight.rifle.walk;
  ok(near(sp((g) => hold(g, 'crouch')).speed, W * 0.65, 0.01), 'agachado'); ok(near(sp((g) => { hold(g, 'sprint'); g.player.setAds(1, 0.7, false); }).speed, W * 0.85, 0.01), 'mirando não corre'); ok(near(sp((g) => g.player.setAds(1, 0.25, true)).speed, W * 0.65, 0.01), 'luneta');
  const b = sp((g) => { drop(g, 'forward'); hold(g, 'back', 'sprint'); }); ok(near(b.speed, CONFIG.weight.rifle.run, 0.01) && b.running, 'corre para trás também');
  const g = make([]); hold(g, 'forward', 'right', 'sprint'); g.run(1, 60); ok(near(g.s.speed, CONFIG.weight.rifle.run, 0.01), 'diagonal não é mais rápida');
}
{ // trocar de peso não dá tranco; inversão rápida
  const g = make([], 'knife'); hold(g, 'forward', 'sprint'); g.run(1, 240); g.player.setCategory('sniper'); let last = g.s.speed, a = 0; g.run(0.8, 240, () => { a = Math.max(a, Math.abs(g.s.speed - last) * 240); last = g.s.speed; }); ok(near(g.s.speed, CONFIG.weight.sniper.run, 0.02) && a < 20, 'faca -> sniper correndo', `desacel. máx ${a.toFixed(1)} m/s²`);
  for (const cat of Object.keys(CONFIG.weight)) { const q = make([], cat); hold(q, 'right'); q.run(1, 240); drop(q, 'right'); hold(q, 'left'); let t = 0; q.run(1, 240, (x) => { if (!t && q.s.velocity.x < -0.9 * CONFIG.weight[cat].walk) t = x; }); ok(t < CONFIG.weight[cat].accel * 1.4, `inverte ${cat}`, `${t.toFixed(3)}s`); }
}
{ // agachar e teto baixo
  const g = make([box(-2, 1.4, -6, 2, 3, -3)]); hold(g, 'crouch', 'forward'); g.run(2.1, 144); drop(g, 'forward'); g.run(0.3, 144); const inside = g.s.position.z; drop(g, 'crouch'); g.run(0.5, 144); ok(g.s.crouch === 1 && inside < -3, 'não levanta embaixo do teto', `z=${inside.toFixed(2)}`);
  hold(g, 'back'); g.run(3, 144); ok(g.s.crouch === 0 && near(g.camera.position.y, 1.66, 0.03), 'levanta ao sair', `olho=${g.camera.position.y.toFixed(3)}`);
}
{ // degrau
  const g = make([box(-2, 0, -20, 2, 0.35, -3)]); hold(g, 'forward', 'sprint'); let last = g.camera.position.y, j = 0; g.run(1.5, 144, () => { j = Math.max(j, Math.abs(g.camera.position.y - last)); last = g.camera.position.y; }); ok(near(g.s.position.y, 0.35, 1e-3) && j < 0.06, 'câmera suave no degrau', `maior passo ${(j * 100).toFixed(1)}cm por quadro a 144`);
  const w = make([box(-2, 0, -20, 20, 3, -3)]); hold(w, 'forward', 'sprint', 'right'); w.run(1, 60); ok(w.s.velocity.x > 3 && Math.abs(w.s.velocity.z) < 0.6, 'desliza na parede', `vx=${w.s.velocity.x.toFixed(2)} vz=${w.s.velocity.z.toFixed(2)} z=${w.s.position.z.toFixed(3)}`);
}
{ // embalo, sem ganho por pulo, coiote, buffer
  const g = make([]); hold(g, 'forward', 'sprint'); g.run(1, 144); hold(g, 'jump'); g.step(1 / 144); drop(g, 'jump', 'forward', 'sprint'); g.run(0.4, 144); ok(near(g.s.speed, CONFIG.weight.rifle.air, 0.02), 'embalo no ar', g.s.speed.toFixed(2));
  const b = make([]); hold(b, 'forward', 'sprint'); let hi = 0; b.run(12, 144, (t) => { if (b.s.onGround) { hold(b, 'jump'); } else drop(b, 'jump'); const l = Math.floor(t * 3) % 2; hold(b, l ? 'left' : 'right'); drop(b, l ? 'right' : 'left'); b.input.simulateLook(l ? -6 : 6, 0); hi = Math.max(hi, b.s.speed); }); ok(hi <= 5.901 && b.log.filter((l) => l.e === 'jump').length > 12, 'pular em série não acelera', `máx ${hi.toFixed(3)}`);
  const edge = (late, f) => { const c = make([box(-2, 0, -2, 2, 2, 2)]); c.s.position.y = 2; hold(c, 'forward'); let left = -1; for (let i = 0; i < 3 * f; i++) { if (left < 0 && c.s.position.y < 2 - 1e-6 && !c.s.onGround) left = 0; if (left >= 0) { left += 1 / f; if (left >= late) { hold(c, 'jump'); } } c.step(1 / f); } return c.log.some((l) => l.e === 'jump' && l.position.y > 0.5); };
  ok(RATES.every((f) => edge(0.05, f)) && RATES.every((f) => !edge(0.16, f)), 'tolerância na beirada');
  const buf = (lead, f) => { const c = make([]); hold(c, 'jump'); c.step(1 / f); drop(c, 'jump'); let done = false; c.run(1.4, f, (t) => { if (!done && t >= 0.532 - lead) { hold(c, 'jump'); done = true; } }); return c.log.filter((l) => l.e === 'jump').length; };
  ok(RATES.every((f) => buf(0.07, f) === 2 && buf(0.3, f) === 1), 'pulo adiantado');
}
{ // passos
  for (const [cat, mode] of [['knife', 'run'], ['rifle', 'run'], ['rifle', 'walk'], ['sniper', 'walk']]) { const c = RATES.map((f) => { const g = make([], cat); hold(g, 'forward'); if (mode === 'run') hold(g, 'sprint'); g.run(4, f); return g.log.filter((l) => l.e === 'footstep'); }); ok(c.every((x) => Math.abs(x.length - c[3].length) <= 1 && x.every((s, i) => !i || s.foot !== x[i - 1].foot) && x.at(-1).gait === mode), `passos ${cat} ${mode}`, `${(c[3].length / 4).toFixed(2)}/s`); }
}
for (const f of RATES) { // personagens
  const mk = (x, z) => ({ position: new THREE.Vector3(x, 0, z), radius: 0.36, height: 1.8, active: true, velocity: new THREE.Vector3() });
  const g = make([]); const b = mk(0, -3); g.player.setBodies([b]); hold(g, 'forward', 'sprint'); let min = 9; g.run(2.5, f, () => { min = Math.min(min, Math.hypot(g.s.position.x - b.position.x, g.s.position.z - b.position.z)); });
  const past = g.s.position.z < -4; const w = make([box(-5, 0, 0.5, 5, 3, 1)]); const c = mk(0, -3); w.player.setBodies([c]); let lim = 0; w.run(4, f, () => { c.position.z = Math.min(c.position.z + 2 / f, 0.1); lim = Math.max(lim, w.s.position.z); });
  ok(min > 0.71 && past && lim <= 0.141 && !w.world.boxes.some((q) => w.s.position.z + 0.36 > q.min.z + 1e-4 && w.s.position.z < q.max.z), `corpos a ${f} fps`, `menor distância=${min.toFixed(3)} contorna=${past} parede=${lim.toFixed(3)}`);
}
{ const g = make([], 'rifle', -50); g.run(3, 60); ok(g.s.position.y > -10 && g.s.position.x === 0, 'cai do mapa e volta'); }
{ // maratona aleatória
  let bad = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const acts = ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint'], cats = Object.keys(CONFIG.weight);
  for (let r = 0; r < 12; r++) { const g = make([box(-3, 0, -9, 3, 1, -5), box(4, 0, -4, 6, 0.4, 4), box(-8, 1.4, -4, -5, 3, 4), box(-20, 0, -20, 20, 4, -19), box(-20, 0, 19, 20, 4, 20), box(-20, 0, -20, -19, 4, 20), box(19, 0, -20, 20, 4, 20)]); for (let i = 0; i < 9000; i++) { if (rnd() < 0.1) { const a = acts[Math.floor(rnd() * 7)]; g.input.simulate(a, rnd() < 0.6); } if (rnd() < 0.01) g.player.setCategory(cats[Math.floor(rnd() * 4)]); if (rnd() < 0.03) g.player.addRecoil(rnd() * 0.05, rnd() * 0.02 - 0.01, 0.4); g.input.simulateLook(rnd() * 80 - 40, rnd() * 40 - 20); g.player.setAds(rnd() < 0.5 ? 1 : 0, 0.25, false); g.step(1 / RATES[Math.floor(rnd() * 4)]); const c = g.camera; if (![c.position.x, c.position.y, c.position.z, c.fov, c.rotation.x, c.rotation.y, g.s.stride].every(Number.isFinite) || g.s.speed > 7 || Math.abs(g.s.position.x) > 19 || Math.abs(g.s.position.z) > 19 || c.position.y < g.s.position.y + 0.25 || Math.abs(c.rotation.x) > 1.5401) bad++; } }
  ok(bad === 0, 'maratona aleatória de 108 mil quadros', `falhas=${bad}`);
}
{ const g = make([]); hold(g, 'forward', 'sprint'); for (let i = 0; i < 2e5; i++) g.step(1 / 200); const t = performance.now(); for (let i = 0; i < 2e5; i++) g.step(1 / 200); console.log(`custo: ${((performance.now() - t) / 200).toFixed(2)} µs por quadro`); }
{ // movimentação rápida: liga e desliga num lugar só, e volta depois de o Battle Royale mexer nos limites
  const F = CONFIG.fast, dash = (cat) => { const g = make([], cat); hold(g, 'forward', 'sprint'); g.run(1, 144); const v = g.s.speed, z = g.s.position.z; hold(g, 'jump'); g.step(1 / 144); while (!g.s.onGround) g.step(1 / 144); return [v, z - g.s.position.z, g]; };
  for (const cat of ['knife', 'rifle']) { const w = CONFIG.weight[cat];
    F.on = false; const [v0, d0] = dash(cat); F.on = true; const [v1, d1, g] = dash(cat); ok(near(v0, w.run, 0.01) && near(v1, w.run * F.pace, 0.01) && d1 > d0 * 1.2, `rápida com ${cat}`, `${v0.toFixed(2)} -> ${v1.toFixed(2)} m/s; pulo ${d0.toFixed(1)} -> ${d1.toFixed(1)} m`);
    g.player.limit.speed = 0.5; g.player.limit.leap = 0; g.player.reset(); ok(g.player.limit.speed === F.pace && g.player.limit.leap === F.leap, 'reset devolve o ritmo do jogo');
    F.on = false; g.player.reset(); ok(g.player.limit.speed === 1 && g.player.limit.leap === 0, 'desligada, volta ao de antes'); }
  F.on = FAST;
}
console.log(`${n - fails}/${n} testes passaram`); process.exit(fails ? 1 : 0);
