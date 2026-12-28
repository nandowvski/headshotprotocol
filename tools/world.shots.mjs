// Fotos do mapa: node tools/world.shots.mjs [nomes...]
import { open } from './browser.mjs';
const S = {
  top: [[0, 62, 0.01], [0, 0, 0], 45, [0, 0, -1]], menu: [[-26.6, 4.6, 7.5], [-10, 0.6, -3.2]], over: [[-34, 24, 26], [0, 0, 0]],
  spawn: [[-23, 1.66, 0], [0, 1.4, 0]], sniper: [[-21, 1.66, 0], [24, 1, 0], 14], left: [[-23, 1.66, 0], [-16, 1.4, -16]], right: [[-23, 1.66, 0], [-14, 1.2, 14]], back: [[24, 1.66, 0], [0, 1.4, 0]],
  crates: [[-19.5, 1.66, 9], [-18, 0.6, 13]], cover: [[-10.5, 1.66, 10], [-4, 1, 12.6]], platform: [[1, 1.8, 10], [10, 0.6, 15.5]], steps: [[17.5, 1.66, 11.5], [12, 0.6, 15.5]],
  container: [[11, 1.66, -12.5], [17, 1.2, -17.5]], spray: [[-20, 1.66, -11], [-20, 1.75, -20]], wall: [[-15, 1.66, -17], [-10, 1.4, -20]], ground: [[-13, 1.66, 5], [-11, 0, 1.5]],
  low: [[-23, 1.66, 0], [0, 1.4, 0]],
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(S);
const { page, errors, close } = await open({ page: 'tools/world.html' });
try {
  await page.waitForFunction('window.T');
  for (const n of names) {
    if (n === 'low') await page.evaluate(() => { const { renderer, world, scene } = T; renderer.shadowMap.enabled = false; world.setQuality({ shadows: false, shadowSize: 512 }); scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); });
    const info = await page.evaluate((a) => window.shot(...a), S[n]);
    console.log(n, info.calls, info.triangles);
    await page.screenshot({ path: `shots/world-${n}.png` });
  }
} finally { await close(); }
console.log('erros', errors.length);
