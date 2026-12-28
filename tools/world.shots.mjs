// Fotos do mapa: node tools/world.shots.mjs [nomes...]
import { open } from './browser.mjs';
const S = {
  top: [[0, 62, 0.01], [0, 0, 0], 45, [0, 0, -1]], menu: [[-26.5, 9.5, 18], [0, 0.5, -1]], spawn: [[-26, 1.66, 1], [0, 1.5, 1]],
  overA: [[-34, 24, 26], [0, 0, 0]], overB: [[34, 22, -26], [0, 0, 0]],
  mid: [[-9, 1.66, 2], [6, 1.6, -2.5]], balcony: [[-3, 4.06, -4], [14, 1.4, 2]], tunnelIn: [[-15, 1.66, -15.5], [0, 1.5, -14.6]], tunnel: [[-4, 1.66, -14.5], [8, 1.5, -15]],
  south: [[-15, 1.66, 15], [4, 1.2, 15.5]], platform: [[-3, 2.66, 18.5], [14, 1, 14]], baseB: [[17, 1.66, 0], [28, 2, 3]], baseA: [[-19, 1.66, 4], [-28, 2, -4]], canopy: [[-20, 1.66, 13], [-28, 1.2, 16]], conn: [[7.5, 1.66, 4], [7.5, 1.2, 12]], eastyard: [[16.5, 1.66, -13.5], [8, 1, -17]],
  high: [[-24, 4, 8], [-10, 0, -3]], gateA: [[-26, 1.66, 17], [-17, 1.6, 18]], gateB: [[26, 1.66, -10.5], [17, 1.5, -14]], alcove: [[2.6, 1.66, -13.2], [-1, 1.2, -17.4]], mouth: [[8.5, 1.66, -7], [8.5, 1.3, -18]],
  sniper: [[-26, 1.66, 2], [23.5, 1.2, 2], 12],
  low: [[-26, 1.66, 1], [0, 1.5, 1]],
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
