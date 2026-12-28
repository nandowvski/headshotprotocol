// Sangue no jogo de verdade (treino): feridas nos 3 níveis, morte, poça e respingo. Uso: node tools/sangue.shots.mjs
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 1280, height: 720 });
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const res = await page.evaluate(async () => {
  const g = __game, V = g.THREE.Vector3; g.play(); document.querySelector('#hud').style.opacity = 0; return g.mode;
});
console.log(res);
await page.waitForFunction(() => __game.mode === 'playing');
for (const q of [0, 1, 2]) {
  const r = await page.evaluate((q) => {
    const g = __game, V = g.THREE.Vector3; g.characters.reset(); g.effects?.reset(); g.characters.setQuality({ detail: q });
    const c = g.characters.list.find((x) => !x.route && x.team === (q === 1 ? 'ally' : 'enemy')) ?? g.characters.list[0]; window.vic = c;
    for (let i = 0; i < 5; i++) g.step(1 / 60);
    const f = new V(-Math.sin(c.yaw), 0, -Math.cos(c.yaw)), side = new V(f.z, 0, -f.x), eye = c.position.clone().addScaledVector(f, 5).setY(c.position.y + 1.55);
    const hit = {}; const shoot = (dx, y, dmg, weapon = 'ak47') => { const to = c.position.clone().addScaledVector(side, dx).setY(c.position.y + y), d = to.sub(eye).normalize(); if (!g.characters.raycast(eye, d, 50, hit)) return 'errou'; g.characters.damage(c, dmg, { part: hit.part, point: hit.point, direction: d, distance: hit.distance, weapon }); return hit.part; };
    window.cam = (k, up, look) => { const p = c.position.clone().addScaledVector(f, k).addScaledVector(side, 0.5 * k).setY(c.position.y + up); g.camera.position.copy(p); g.camera.lookAt(c.position.x, c.position.y + look, c.position.z); g.camera.updateMatrixWorld(); };
    window.shoot = shoot; g.player.state.position.copy(eye).addScaledVector(side, 3).setY(c.position.y);
    return [shoot(0.02, 1.2, 20), shoot(-0.09, 1.0, 20), shoot(0.1, 0.75, 15), shoot(0.02, 1.6, 10), shoot(-0.1, 0.35, 8)];
  }, q);
  console.log(q, r);
  const snap = async (name, k, up, look) => { await page.evaluate(([k, up, look]) => { cam(k, up, look); __game.renderer.render(__game.scene, __game.camera); }, [k, up, look]); await page.screenshot({ path: `/tmp/sangue-${q}-${name}.png` }); };
  await page.evaluate(() => { const g = __game; g.step(1 / 60); g.step(1 / 60); }); await snap('a', 3, 1.5, 1.1);
  await page.waitForTimeout(900); await page.evaluate(() => { for (let i = 0; i < 50; i++) __game.step(1 / 60); }); await snap('b', 2, 1.5, 1.2);
  await page.evaluate(() => { shoot(0, 1.62, 100); for (let i = 0; i < 4; i++) __game.step(1 / 60); }); await snap('c', 3, 1.5, 1.1);
  await page.waitForTimeout(500); await page.evaluate(() => { for (let i = 0; i < 100; i++) __game.step(1 / 60); }); await snap('d', 3, 2.2, 0.1);
}
console.log('erros', errors.length); await close();
