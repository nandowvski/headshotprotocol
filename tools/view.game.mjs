// node tools/view.game.mjs : a primeira pessoa dentro do jogo de verdade (shots/view-game-*.png) + troca/tiro/recarga reais.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 1280, height: 720 });
const shot = (n) => page.screenshot({ path: `shots/view-game-${n}.png` });
try {
  await page.evaluate(() => { const g = window.__game; g.input.capture = async () => true; g.play(); });
  await page.waitForFunction(() => window.__game.mode === 'playing');
  const go = (code) => page.evaluate(code);
  await go(() => { window.R = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) __game.step(dt); __game.render(); }; R(90); });
  console.log('segura', await go(() => __game.weapons.state.id)); await shot('ak');
  await go(() => { __game.input.simulate('fire', true); R(2); }); await shot('fire');
  await go(() => { R(20); __game.input.simulate('fire', false); __game.input.simulate('alt', true); R(40); }); await shot('ads');
  await go(() => { __game.input.simulate('fire', true); R(3); __game.input.simulate('fire', false); }); await shot('adsfire');
  await go(() => { __game.input.simulate('alt', false); R(20); __game.input.simulate('reload', true); R(1); __game.input.simulate('reload', false); R(52); }); await shot('reload');
  await go(() => { __game.input.simulate('slot4', true); R(1); __game.input.simulate('slot4', false); R(80); }); await shot('awp');
  await go(() => { __game.input.simulate('fire', true); R(1); __game.input.simulate('fire', false); R(32); }); await shot('bolt');
  const d = await go(() => { const g = __game, s = new g.THREE.Vector3(); g.view.muzzleWorld(s); return { dist: s.distanceTo(g.camera.position), calls: g.renderer.info.render.calls, id: g.weapons.state.id, action: g.weapons.state.action, sun: g.scene.getObjectByProperty('isDirectionalLight', true)?.position.toArray() }; });
  console.log(JSON.stringify(d), 'erros', errors.length);
} finally { await close(); }
