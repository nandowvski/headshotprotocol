// Prints do jogo completo, a partir do index.html final. Uso: node tools/game.shots.mjs
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: 'index.html', width: 1280, height: 720 });
const shot = async (n) => { await page.evaluate(() => __game.render()); await page.screenshot({ path: `shots/${n}.png` }); };
await page.waitForTimeout(400);
await page.evaluate(() => { for (let i = 0; i < 60; i++) __game.step(1 / 60); });
await shot('game-menu');
await page.click('#play');
await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 8000 }).catch(() => console.log('mode', 'não entrou'));
await page.evaluate(() => {
  const g = window.__game;
  window.run = (s, f) => { for (let i = 0; i < Math.round(s * 60); i++) { f?.(i); g.step(1 / 60); } };
  // coloca o jogador olhando para um ponto do corpo de um bot
  window.face = (bot, dist, h = 1.6, side = 0) => {
    const p = g.player.state, b = bot.position, a = bot.yaw + side;
    p.position.set(b.x - Math.sin(a) * dist, b.y, b.z - Math.cos(a) * dist); p.velocity.set(0, 0, 0);
    run(0.25);
    const eye = g.camera.position, dx = b.x - eye.x, dz = b.z - eye.z;
    p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(b.y + h - eye.y, Math.hypot(dx, dz)); g.step(1 / 60);
  };
  run(1.2);
});
await shot('game-spawn');
await page.evaluate(() => { const g = __game; g.input.simulate('sprint', true); g.input.simulate('forward', true); run(0.5); });
await shot('game-run');
await page.evaluate(() => { const g = __game; g.input.simulate('sprint', false); g.input.simulate('forward', false); run(0.5);
  face(g.characters.list[0], 5, 1.1); g.input.simulate('fire', true); g.step(1 / 60); g.input.simulate('fire', false); run(0.05); });
await shot('game-hit');
await page.evaluate(() => { const g = __game; run(1); face(g.characters.list[0], 5, 1.62); g.input.simulate('alt', true); run(0.6); });
await shot('game-ads');
await page.evaluate(() => { const g = __game; g.input.simulate('fire', true); g.step(1 / 60); g.input.simulate('fire', false); run(0.15); });
await shot('game-head');
await page.evaluate(() => { const g = __game; g.input.simulate('alt', false); g.weapons.select('awp'); run(1.5); face(g.characters.list[1], 14, 1.5); g.input.simulate('alt', true); run(0.7); });
await shot('game-scope');
await page.evaluate(() => { const g = __game; g.input.simulate('alt', false); g.weapons.select('m4'); run(1); g.input.simulate('fire', true); run(0.6); g.input.simulate('fire', false); g.input.simulate('reload', true); g.step(1 / 60); g.input.simulate('reload', false); run(0.85); });
await shot('game-reload');
await page.evaluate(() => { const g = __game; g.weapons.select('karambit'); run(1.3); });
await shot('game-knife');
await page.evaluate(() => __game.pause());
await shot('game-pause');
console.log('erros', errors.length);
await close();
