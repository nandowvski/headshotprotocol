// Fotos do mapa A Fábrica: node tools/fabrica.shots.mjs [baixo medio alto] [nomes...]  (saída /tmp/fabrica-<nome>[-nivel].png)
import { open } from './browser.mjs';
const K = 0.086, p = (x, y, h = 1.66) => [(x - 638) * K, h, (y - 371) * K];
const S = {
  topo: [[0, 95, 0.01], [0, 0, 0], 40, [0, 0, -1]], aerea: [p(640, 1130, 42), p(640, 400, 0), 50],
  baseTR: [p(700, 695), p(640, 560, 1.4)], baseCT: [p(610, 60), p(700, 180, 1.4)], meioS: [p(640, 590), p(655, 440, 1.5)], meioN: [p(690, 215), p(660, 400, 1.4)],
  bombA: [p(955, 175), p(1130, 230, 1)], bombA2: [p(1150, 315), p(1080, 130, 1.4)], corredor: [p(850, 640), p(1000, 560, 1.4)], corredor2: [p(1040, 545), p(1110, 380, 1.5)],
  galinheiro: [p(384, 575), p(384, 440, 1.3)], galinhas: [p(383, 432), p(350, 432, 1.1)], squeaky: [p(350, 378), p(285, 340, 1.3)], checkers: [p(330, 405), p(220, 480, 1.2)],
  bombB: [p(240, 380), p(130, 290, 1.2)], bombB2: [p(60, 350), p(200, 270, 1.6)], ceu: [p(170, 215, 4.66), p(180, 360, 0.5)], escada: [p(110, 300), p(90, 215, 2)],
  garagem: [p(716, 340), p(850, 310, 1.2)], duto: [p(740, 185, 1.1), p(740, 225, 0.8)], deposito: [p(890, 340, 2.2), p(1000, 325, 1.8)], quad: [p(1040, 380, 2.46), p(1030, 240, 1.6)],
  highway: [p(490, 150), p(400, 260, 1.4)], beco: [p(435, 460), p(600, 460, 1.4)], ligacao: [p(820, 165), p(940, 170, 1.5)], empilhadeira: [p(1105, 262), p(1145, 235, 1)],
  placa: [p(262, 450, 2.6), p(262, 392, 3)], menu: null,
};
const args = process.argv.slice(2), LEVELS = ['baixo', 'medio', 'alto'], levels = args.filter((n) => LEVELS.includes(n)), names = args.filter((n) => n in S);
const { page, errors, close } = await open({ page: 'tools/world.html', width: 1120, height: 630 });
try {
  await page.waitForFunction('window.T', null, { timeout: 20000 });
  console.log('troca', await page.evaluate(() => { const t = performance.now(); T.world.load('fabrica'); T.dummies.visible = false; T.renderer.shadowMap.needsUpdate = true; T.camera.far = 220; return Math.round(performance.now() - t); }), 'ms');
  for (const l of levels.length ? levels : ['medio']) {
    console.log(l, JSON.stringify(await page.evaluate((v) => window.level(v), l)));
    for (const n of names.length ? names : Object.keys(S)) {
      const info = await page.evaluate((a) => { const m = T.world.menuCamera; return window.shot(...(a ?? [m.position.toArray(), m.target.toArray()])); }, S[n]);
      await page.screenshot({ path: `/tmp/fabrica-${n}${levels.length ? '-' + l : ''}.png` });
      if (n === 'topo') console.log(n, info.calls, info.triangles);
    }
  }
  console.log('erros', errors.length);
} finally { await close(); }
