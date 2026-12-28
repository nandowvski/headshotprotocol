// Fotos do mapa: node tools/world.shots.mjs [baixo medio alto] [nomes...]  (sem nível: medio; saída world-<nome>[-nivel].png)
import { open } from './browser.mjs';
const S = {
  top: [[0, 62, 0.01], [0, 0, 0], 45, [0, 0, -1]], menu: [[-26.6, 4.6, 7.5], [-10, 0.6, -3.2]], over: [[-34, 24, 26], [0, 0, 0]],
  spawn: [[-23, 1.66, 0], [0, 1.4, 0]], sniper: [[-21, 1.66, 0], [24, 1, 0], 14], left: [[-23, 1.66, 0], [-16, 1.4, -16]], right: [[-23, 1.66, 0], [-14, 1.2, 14]], back: [[24, 1.66, 0], [0, 1.4, 0]],
  crates: [[-19.5, 1.66, 9], [-18, 0.6, 13]], cover: [[-10.5, 1.66, 10], [-4, 1, 12.6]], platform: [[1, 1.8, 10], [10, 0.6, 15.5]], steps: [[17.5, 1.66, 11.5], [12, 0.6, 15.5]],
  container: [[11, 1.66, -12.5], [17, 1.2, -17.5]], spray: [[-20, 1.66, -11], [-20, 1.75, -20]], wall: [[-15, 1.66, -17], [-10, 1.4, -20]], ground: [[-13, 1.66, 5], [-11, 0, 1.5]],
  parede: [[-10.6, 1.66, -18.3], [-9, 1.5, -20]], caixa: [[-17.2, 1.66, 10.4], [-15.9, 0.8, 12.3]], chao: [[-18, 1.66, -6], [-16.6, 0, -7.2]], lata: [[14.6, 1.66, -14.2], [16.6, 1.2, -16.1]], laje: [[-18, 1.66, 0], [-16, 0, 1]],
};
const args = process.argv.slice(2), LEVELS = ['baixo', 'medio', 'alto'], levels = args.filter((n) => LEVELS.includes(n)), picked = args.filter((n) => S[n]);
const names = picked.length ? picked : Object.keys(S);
const { page, errors, close } = await open({ page: 'tools/world.html', width: 1280, height: 720 });
try {
  await page.waitForFunction('window.T', null, { timeout: 15000 });
  for (const l of levels.length ? levels : ['medio']) {
    console.log(l, JSON.stringify(await page.evaluate((v) => window.level(v), l)));
    for (const n of names) {
      const info = await page.evaluate((a) => window.shot(...a), S[n]);
      console.log(' ', n, info.calls, info.triangles);
      await page.screenshot({ path: `shots/world-${n}${levels.length ? '-' + l : ''}.png` });
    }
  }
} finally { await close(); }
console.log('erros', errors.length);
