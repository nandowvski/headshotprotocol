// node tools/effects.test.mjs : testes das granadas, do tremor, do rastro e dos furos de longe.
import { open } from './browser.mjs';
import assert from 'node:assert/strict';
const { page, errors, close } = await open({ page: 'tools/effects.html', width: 960, height: 540 });
try {
  await page.waitForFunction(() => window.T);
  const r = await page.evaluate(() => {
    const T = window.T, E = T.effects, all = E.debug.all, Q = T.CONFIG.quality, out = {};
    const count = () => Object.fromEntries(Object.entries(all).map(([k, m]) => [k, m.count]));
    const fresh = (q = 'medio', s = 7) => { E.setQuality(Q[q]); E.reset(); T.seed(s); T.camera.position.set(0, 1.66, 0); T.camera.lookAt(0, 1.2, -9); T.step(1 / 60, 5); };
    // mesmo desenho a 30 e a 240 quadros por segundo
    const state = (fps, trail) => { fresh(); const p = T.v(-4, 1, -6), dt = 1 / fps;
      if (trail) for (let i = 0; i < 0.6 * fps; i++) { p.x += 12 * dt; E.trail(p, dt); T.step(dt); } else { T.boom(0, 0.08, -9); T.flash(2, 0.08, -9); T.step(dt, 0.4 * fps); T.step(1e-9); }
      const c = all.clouds; return { n: c.count, m: [...c.instanceMatrix.array.slice(0, c.count * 16)], f: [...c.geometry.attributes.tone.array.slice(0, c.count * 4)], s: [...all.sparks.instanceMatrix.array.slice(0, all.sparks.count * 16)] }; };
    const a = state(30), b = state(240), diff = (x, y) => (x.length === y.length ? x.reduce((k, v, i) => Math.max(k, Math.abs(v - y[i])), 0) : 99);
    out.fps = { n: [a.n, b.n], matrix: diff(a.m, b.m), tone: diff(a.f, b.f), sparks: diff(a.s, b.s) };
    out.trail = [state(30, true).n, state(240, true).n];
    fresh(); const still = T.v(0, 0.1, -5); for (let i = 0; i < 100; i++) { E.trail(still, 1 / 60); T.step(1 / 60); } out.trailStill = all.clouds.count;
    fresh(); const g1 = T.v(0, 1, -5), g2 = T.v(3, 1, -5); for (let i = 0; i < 30; i++) { g1.x -= 0.2; g2.x += 0.2; E.trail(g1, 1 / 60); E.trail(g2, 1 / 60); T.step(1 / 60); } out.trailTwo = all.clouds.count;
    // tremor
    const curve = (fps, d) => { fresh(); T.boom(0, 0.08, -d); let peak = 0, jump = 0, last = 0, at = 0; const dt = 1 / fps; for (let i = 1; i <= 0.6 * fps; i++) { T.step(dt); const s = E.shake, m = Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.roll)); peak = Math.max(peak, m); jump = Math.max(jump, Math.abs(s.x - last)); last = s.x; if (Math.abs(i * dt - 0.2) < 1e-6) at = s.x; } return { peak, jump, at, end: E.shake.x === 0 && E.shake.y === 0 && E.shake.roll === 0 }; };
    out.shake = [curve(240, 3), curve(240, 12), curve(240, 40)]; out.shake30 = curve(30, 3); out.same = E.shake === T.effects.shake;
    T.boom(0, 0, -2); T.step(0.05); const moved = E.shake.x !== 0; E.reset(); out.shakeReset = moved && E.shake.x === 0 && E.shake.y === 0 && E.shake.roll === 0;
    // quantidade por qualidade
    out.quality = {}; for (const q of ['alto', 'baixo', 'medio']) { fresh(q); T.boom(0, 0.08, -9); T.step(1 / 60); out.quality[q] = all.clouds.count + all.sparks.count + all.bits.count; }
    // três explosões e um clarão juntos: desenhos, limites e volta ao repouso
    fresh('alto'); const kids = T.scene.children.length, geo = T.renderer.info.memory.textures; for (let i = 0; i < 3; i++) T.boom(i * 2 - 2, 0.08, -9); T.flash(0, 1, -7); T.shot(0, 2, -47.8, T.v(0, 0, 1)); T.step(1 / 60);
    const visible = Object.values(all).filter((m) => m.visible).length; const t0 = performance.now(); for (let i = 0; i < 100; i++) T.step(0.0005); out.cost = (performance.now() - t0) / 100;
    T.step(1 / 60, 150); out.rest = count(); out.draws = { visible, total: Object.keys(all).length };
    for (let i = 0; i < 40; i++) { T.boom(i % 7 - 3, 0.08, -9); T.step(1 / 60, 3); } out.scorch = all.scorch.count; out.bad = Object.values(all).some((m) => m.instanceMatrix.array.some((v) => !Number.isFinite(v)));
    out.grew = T.scene.children.length - kids; E.reset(); T.step(1 / 60, 5); out.reset = count();
    // em pleno ar não deixa marca; no caixote deixa uma menor
    T.boom(0, 5, -9); T.step(1 / 60); out.air = all.scorch.count; T.boom(-5, 1.28, -10); T.step(1 / 60); out.crate = [all.scorch.count, Math.hypot(...all.scorch.instanceMatrix.array.slice(0, 3))];
    // leitura de pixels
    const gl = T.renderer.getContext(), lum = (x, y, w, h) => { const d = new Uint8Array(w * h * 4); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); const l = []; for (let i = 0; i < d.length; i += 4) l.push((d[i] + d[i + 1] + d[i + 2]) / 3); return l; };
    const spot = (p, s) => { const v = p.clone().project(T.camera); return [Math.round((v.x * 0.5 + 0.5) * gl.drawingBufferWidth) - (s >> 1), Math.round((v.y * 0.5 + 0.5) * gl.drawingBufferHeight) - (s >> 1), s, s]; };
    out.holes = {}; for (const d of [5, 25, 35, 45]) { E.reset(); T.step(1 / 60, 5); T.camera.position.set(-4, 1.8, -47.8 + d); T.camera.lookAt(-4, 1.8, -47.8); const at = T.v(-4, 1.8, -47.8); T.render(); const s = d < 10 ? 24 : 12, clean = lum(...spot(at, s)); T.shot(-4, 1.8, -47.8, T.v(0, 0, 1)); T.step(1 / 60, 90); T.render(); const l = lum(...spot(at, s)), drop = l.map((v, i) => clean[i] - v); out.holes[d] = { drop: Math.max(...drop), pixels: drop.filter((v) => v > 25).length }; }
    // o alvo atrás da explosão volta a aparecer
    out.hidden = {}; for (const q of ['baixo', 'medio', 'alto']) for (const s of [3, 9]) { fresh(q, s); const at = T.v(1.2, 0.9, -13); T.render(); const clean = lum(...spot(at, 8)); T.camera.lookAt(0, 1.2, -9); T.boom(0.8, 0.08, -9); const h = []; for (const t of [0.4, 0.7, 0.3]) { T.step(1 / 60, Math.round(t * 60)); T.render(); const l = lum(...spot(at, 8)); h.push(l.reduce((k, v, i) => k + Math.abs(v - clean[i]), 0) / l.length); } out.hidden[q + s] = h.map((v) => +v.toFixed(1)); }
    // C4: mais alta, larga e longa que a HE, no mesmo lote; treme mais longe e volta ao repouso
    const blast = (event, d = 20) => { fresh('alto'); T.bus.emit(event, { position: T.v(0, 0.05, -d), surface: 'sand' }); let top = 0, wide = 0, area = 0, most = 0, last = 0, shook = 0; const m = all.clouds.instanceMatrix.array; for (let i = 0; i < 300; i++) { T.step(1 / 60); shook = Math.max(shook, Math.abs(E.shake.x)); let a = 0; for (let k = 0; k < all.clouds.count; k++) { const s = Math.hypot(m[k * 16], m[k * 16 + 1], m[k * 16 + 2]); a += s * s; top = Math.max(top, m[k * 16 + 13] + s); wide = Math.max(wide, Math.abs(m[k * 16 + 12]) + s); } if (all.clouds.count) last = i / 60; most = Math.max(most, all.clouds.count); area = Math.max(area, a); } return { top, wide, most, last, shook, end: all.clouds.count, still: E.shake.x === 0 }; };
    out.c4 = [blast('explode'), blast('bombExplode')]; out.c4Far = [blast('explode', 45).shook, blast('bombExplode', 45).shook]; out.c4Bad = all.clouds.instanceMatrix.array.some((v) => !Number.isFinite(v));
    // tiro de bot: sai da arma dele, clarão curto, marca só perto, e a guerra inteira cabe nos lotes sem objeto novo
    const bot = {}, fire = (o, e, weapon = 'ak47') => T.bus.emit('botShot', { character: bot, weapon, origin: o, direction: T.v(0, 0, 1), end: e, hit: 'world', normal: T.v(0, 0, 1), surface: 'concrete' });
    fresh(); fire(T.v(2, 1.4, -30), T.v(-2, 1.4, -8)); T.step(1 / 60); const tm = all.tracers.instanceMatrix.array; out.bot = { tracers: all.tracers.count, from: [tm[12], tm[13], tm[14]], glow: all.clouds.count, hole: all.holes.count }; T.step(1 / 60, 8); out.bot.after = all.clouds.count;
    fresh(); fire(T.v(2, 1.4, -45), T.v(-2, 1.4, -35)); T.step(1 / 60); out.bot.farHole = all.holes.count; T.bus.emit('botShot', {}); T.bus.emit('botShot', { origin: T.v(NaN, 0, 0), end: T.v(0, 0, 0) }); T.bus.emit('botShot', { character: bot, weapon: 'xx', origin: T.v(0, 1, -5), end: T.v(0, 1, -9), hit: 'player' });
    fresh('alto'); const kids2 = T.scene.children.length, w0 = performance.now(); let spent = 0; for (let i = 0; i < 180; i++) { for (let b = 0; b < 9; b++) if ((i + b) % 6 === 0) fire(T.v(b * 2 - 9, 1.4, -20), T.v(b - 4, 1.2, -9.5)); if (i === 60) T.bus.emit('bombExplode', { position: T.v(0, 0.05, -12) }); const t = performance.now(); T.step(1 / 60); spent = Math.max(spent, performance.now() - t); }
    out.war = { ms: (performance.now() - w0) / 180, worst: spent, grew: T.scene.children.length - kids2, bad: Object.values(all).some((m) => m.instanceMatrix.array.some((v) => !Number.isFinite(v))), clouds: all.clouds.count };
    T.step(1 / 60, 300); out.warRest = ['clouds', 'tracers', 'sparks', 'puffs', 'bits'].map((k) => all[k].count);
    out.createMs = T.createMs; return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.equal(r.fps.n[0], r.fps.n[1]); assert.ok(r.fps.matrix < 1e-3 && r.fps.tone < 1e-3 && r.fps.sparks < 1e-3);
  assert.ok(Math.abs(r.trail[0] - r.trail[1]) <= 2 && r.trail[1] > 5); assert.equal(r.trailStill, 0); assert.ok(r.trailTwo > r.trail[1]);
  const [near, mid, far] = r.shake; assert.ok(near.peak > mid.peak && mid.peak > 0 && near.peak < 0.03); assert.equal(far.peak, 0); assert.ok(near.end && mid.end && r.shakeReset && r.same); assert.ok(near.jump < 0.006);
  assert.ok(Math.abs(near.at - r.shake30.at) < 1e-6);
  assert.ok(r.quality.baixo < r.quality.medio * 0.6 && r.quality.alto > r.quality.medio * 1.4);
  assert.ok(r.draws.total <= 11); assert.equal(r.grew, 0); assert.equal(r.bad, false);
  for (const k of ['puffs', 'bits', 'sparks', 'tracers', 'clouds']) assert.equal(r.rest[k], 0, k);
  assert.equal(r.scorch, 16); assert.deepEqual(new Set(Object.values(r.reset)), new Set([0]));
  assert.equal(r.air, 0); assert.equal(r.crate[0], 1); assert.ok(r.crate[1] < 0.65);
  for (const d of [25, 35, 45]) assert.ok(r.holes[d].drop > 60 && r.holes[d].pixels >= 4, `furo a ${d} m`);
  for (const k in r.hidden) assert.ok(r.hidden[k][2] < 12, `alvo coberto: ${k}`);
  const [he, c4] = r.c4; assert.ok(c4.top > he.top * 1.7 && c4.wide > he.wide * 1.7 && c4.last > he.last * 1.4 && c4.last < 4.5, 'C4 maior e mais longa'); assert.ok(c4.most < he.most * 1.4, 'C4 sem multiplicar nuvens'); assert.ok(c4.end === 0 && c4.still && !r.c4Bad); assert.ok(r.c4Far[0] === 0 && r.c4Far[1] > 0 && c4.shook < 0.08);
  assert.equal(r.bot.tracers, 1); assert.ok(Math.hypot(r.bot.from[0] - 2, r.bot.from[1] - 1.4, r.bot.from[2] + 30) < 6 && r.bot.glow === 2 && r.bot.after === 0 && r.bot.hole === 1 && r.bot.farHole === 0, 'tiro de bot');
  assert.ok(r.war.ms < 1.5 && r.war.grew === 0 && !r.war.bad, 'nove armas e a C4'); assert.deepEqual(r.warRest, [0, 0, 0, 0, 0]);
  assert.deepEqual(errors, []); console.log('TUDO CERTO');
} finally { await close(); }
