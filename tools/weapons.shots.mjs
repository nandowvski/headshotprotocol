// node tools/weapons.shots.mjs : imagens dos efeitos em shots/weapons-*.png e testes dos lotes.
import { open } from './browser.mjs';
import assert from 'node:assert/strict';
const { page, errors, close } = await open({ page: 'tools/weapons.html' });
const snap = (n, clip) => page.screenshot({ path: `shots/weapons-${n}.png`, clip });
try {
  await page.waitForFunction(() => window.T);
  await page.evaluate(() => { for (let i = 0; i < 5; i++) { T.step(1 / 60); T.render(); } T.shoot = (id, x, y, z, frames = 0, dt = 1 / 60) => { if (T.weapons.state.id !== id) { T.weapons.select(id); for (let i = 0; i < 90; i++) T.step(1 / 60); } T.look(x, y, z); T.press.add('fire'); T.step(dt); for (let i = 0; i < frames; i++) T.step(dt); }; });
  for (const [x, s] of [[-3, 'concreto'], [0, 'madeira'], [3, 'metal']]) {
    for (const f of [0, 3, 8]) { await page.evaluate(([x, f]) => { T.shoot('ak47', x, 1.6, -5.85, f); T.render(); }, [x, f]); await snap(`${s}-${f}`, { x: 280, y: 120, width: 400, height: 300 }); await page.evaluate(() => { for (let i = 0; i < 60; i++) T.step(1 / 60); }); }
  }
  await page.evaluate(() => { T.shoot('ak47', 1, 0, -5, 3); T.render(); }); await snap('areia', { x: 280, y: 120, width: 400, height: 300 });
  for (const f of [0, 1, 4, 9]) { await page.evaluate((f) => { T.camera.position.set(12, 1.66, 0); for (let i = 0; i < 60; i++) T.step(1 / 60); T.shoot('ak47', 13, 2, -44.8, f); T.render(); }, f); await snap(`tracante-${f}`); }
  await page.evaluate(() => { for (let i = 0; i < 60; i++) T.step(1 / 60); T.shoot('awp', 13, 2, -44.8, 4); T.render(); T.camera.position.set(0, 1.66, 0); }); await snap('awp-longe');
  for (const f of [1, 5]) { await page.evaluate((f) => { T.camera.position.set(3.5, 1.66, 0); for (let i = 0; i < 120; i++) T.step(1 / 60); T.shoot('r9', 6, f === 1 ? 1.55 : 1, -6.7, f === 1 ? 1 : 2); T.render(); }, f); await snap(f === 1 ? 'cabeca' : 'tronco', { x: 280, y: 120, width: 400, height: 300 }); }
  await page.evaluate(() => { for (let i = 0; i < 60; i++) T.step(1 / 60); T.bus.emit('respawn', { character: T.who }); for (let i = 0; i < 8; i++) T.step(1 / 60); T.render(); }); await snap('renasce', { x: 280, y: 120, width: 400, height: 300 });
  // de perto: marca e nuvem em cada superfície
  for (const [n, x, y, z] of [['concreto', -3, 1.6, -5.85], ['madeira', 0, 1.6, -5.85], ['metal', 3, 1.6, -5.85], ['areia', 1.5, 0, -3]]) {
    await page.evaluate(([x, y, z]) => { T.effects.reset(); T.camera.position.set(x + 0.5, y + 0.5, z + 1.7); for (let i = 0; i < 60; i++) T.step(1 / 60); T.shoot('ak47', x, y, z, 5); T.render(); }, [x, y, z]); await snap(`perto-${n}-nuvem`, { x: 280, y: 120, width: 400, height: 300 });
    await page.evaluate(([x, y, z]) => { for (let i = 0; i < 90; i++) T.step(1 / 60); T.camera.position.set(x + 0.15, y + 0.3, z + 0.5); T.look(x, y, z); T.render(); }, [x, y, z]); await snap(`perto-${n}`, { x: 280, y: 120, width: 400, height: 300 });
  }
  await page.evaluate(() => T.camera.position.set(0, 1.66, 0));
  // faca nas três paredes, de perto
  await page.evaluate(() => { T.weapons.select('m9'); for (let i = 0; i < 60; i++) T.step(1 / 60); for (const x of [-3.3, -2.7]) { T.camera.position.set(x, 1.6, -4.6); T.look(x, 1.6, -5.85); T.press.add(x < -3 ? 'fire' : 'alt'); for (let i = 0; i < 80; i++) T.step(1 / 60); } T.camera.position.set(-3, 1.6, -4.7); T.look(-3, 1.6, -5.85); T.render(); }); await snap('faca');
  // quina: metade do furo não pode ficar no ar
  await page.evaluate(() => { T.shoot('awp', 0, 1.6, -5.85, 0); for (let i = 0; i < 100; i++) T.step(1 / 60); T.camera.position.set(-1.0, 1.7, -4.8); T.down.add('alt'); for (let i = 0; i < 40; i++) T.step(1 / 60); T.shoot('awp', -1.38, 1.6, -5.85, 60); T.down.clear(); T.render(); }); await snap('quina');
  const r = await page.evaluate(() => {
    T.camera.position.set(0, 1.66, 0); T.look(0, 1.6, -6); T.weapons.reset(); const n = T.scene.children.length; let max = 0;
    for (let k = 0; k < 8; k++) { T.weapons.reset(); T.down.add('fire'); T.press.add('fire'); for (let i = 0; i < 200; i++) { T.look(Math.sin(i / 9) * 3, 1.5 + Math.cos(i / 7), -6); T.step(1 / 60); } }
    const m = T.effects.debug.meshes, marks = m.holes.count; const calls = T.render(), tris = T.renderer.info.render.triangles; T.render();
    const bad = Object.values(m).some((x) => x.instanceMatrix.array.some((v) => !Number.isFinite(v)));
    T.down.clear(); const spray = 1;
    for (let i = 0; i < 90; i++) T.step(1 / 60); const idle = [m.tracers.visible, m.puffs.visible, m.bits.visible, m.sparks.visible];
    // custo por quadro
    T.down.add('fire'); T.weapons.reset(); const t0 = performance.now(); for (let i = 0; i < 3000; i++) { if (i % 200 === 0) T.weapons.reset(); T.step(1 / 200); } const ms = (performance.now() - t0) / 3000; T.down.clear();
    return { draws: Object.keys(m).length, grew: T.scene.children.length - n, marks, calls, tris, bad, idle, ms };
  });
  await snap('spray'); console.log(r);
  assert.equal(r.grew, 0); assert.equal(r.marks, 120); assert.equal(r.bad, false); assert.equal(r.draws, 6); assert.deepEqual(r.idle, [false, false, false, false]);
  await page.evaluate(() => { T.effects.reset(); T.step(1 / 60); }); 
  assert.deepEqual(errors, []); console.log('TUDO CERTO');
} finally { await close(); }
