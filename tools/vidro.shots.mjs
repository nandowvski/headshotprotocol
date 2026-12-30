// node tools/vidro.shots.mjs: prints da janela do meio quebrando e de uma casa da ilha, no jogo de verdade.
import { open } from './browser.mjs';
const out = process.env.OUT || 'shots', { page, errors, close } = await open({ width: 1280, height: 720 });
const shot = (n) => page.screenshot({ path: `${out}/vidro-${n}.png` });
await page.evaluate(async () => { const g = __game; g.input.capture = async () => true; g.input.release = () => {}; g.audio.unlock?.(); await g.play('destruicao', 'ct', 'paraiso'); });
console.log(await page.evaluate(() => { const g = __game; return { mode: g.mode, map: g.world.name, active: g.match.active }; }));
await page.evaluate(() => { const g = __game; for (let i = 0; i < 30; i++) g.step(1 / 60); g.match.state.time = 0.01; for (let i = 0; i < 10; i++) g.step(1 / 60); g.bots.update = () => {}; const b = g.world.panes[0];
  window.pose = (x, y, z, yaw, pitch) => { const s = g.player.state; g.player.spawnAt({ x, y, z, yaw }); s.pitch = pitch; s.yaw = yaw; }; window.B = b; window.go = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
  pose(b.x0 - 1.7, 4.63, -6.8, -1.9, -0.02); go(60); g.render(); });
await shot('1-inteiro');
console.log(await page.evaluate(() => { const g = __game; g.input.simulate('fire', true); go(2); g.input.simulate('fire', false); go(5); g.render(); return { phase: g.match.state.phase, broken: [...g.world.broken], live: g.glass.live, end: g.weapons.state.id }; }));
await shot('2-quebrando');
await page.evaluate(() => { go(14); __game.render(); }); await shot('3-caindo');
await page.evaluate(() => { go(110); __game.player.state.pitch = -0.75; go(3); __game.render(); }); await shot('4-no-chao');
await page.evaluate(() => { go(330); __game.player.state.pitch = -0.1; go(3); __game.render(); }); await shot('5-depois');
if (process.env.ILHA !== '0') {
  await page.evaluate(async () => { const g = __game; g.exit(); await g.play('royale', 'big'); });
  await page.evaluate(() => { const g = __game; const w = g.world; for (let i = 0; i < 20; i++) g.step(1 / 60); });
  console.log(await page.evaluate(() => { const g = __game, w = g.world, near = [...w.panes].filter((b) => b.y0 - w.groundAt(b.x0, b.z0) < 1.6 && b.z1 - b.z0 < 0.1 && b.x1 - b.x0 < 1.5), out = {};
    const v = (x, y, z) => new g.THREE.Vector3(x, y, z); let b; for (const q of near) { const o = v((q.x0 + q.x1) / 2, q.y0 + 0.5, q.z0 + 5); if (!w.raycast(o, v(0, 0, -1), 4.8, out)) { b = q; break; } }
    const c = g.camera, { x0, x1, y0, z0 } = b, set = () => { c.position.set((x0 + x1) / 2 + 0.8, y0 + 0.6, z0 + 2.4); c.lookAt((x0 + x1) / 2, y0 + 0.3, z0); c.updateMatrixWorld(); }; window.set = set; window.B = { ...b }; set(); g.renderer.clear(); g.renderer.render(g.scene, c); return { map: w.name, panes: w.panes.length, b: !!b, calls: g.renderer.info.render.calls }; }));
  await shot('6-casa');
  await page.evaluate(() => { const g = __game, b = B; g.world.breakPane(b.pane, { direction: new g.THREE.Vector3(0, 0, -1) }); g.glass.update(0.28); set(); g.renderer.clear(); g.renderer.render(g.scene, g.camera); }); await shot('7-casa-quebrando');
}
console.log('erros', errors); await close();
