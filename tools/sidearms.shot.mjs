// Uso: node tools/sidearms.shot.mjs <arma> <hip|ads|side|reload|equip|quick|heavy|fire> ...
import { open } from './browser.mjs';
export async function bench(o = {}) {
  const b = await open({ page: 'tools/sidearms.html', width: 1280, height: 720, ...o });
  await b.page.route('**/src/view/rifles.js', (r) => r.fulfill({ body: 'export const MODELS = {};', contentType: 'text/javascript' }));
  await b.page.evaluate(() => window.boot());
  return b;
}
if (process.argv[1].endsWith('sidearms.shot.mjs')) {
  const { page, close } = await bench();
  const [ids, ...kinds] = process.argv.slice(2);
  for (const kind of kinds) {
    const list = ids.split(',');
    await page.evaluate(({ list, kind }) => {
      const T = window.T, F = []; let cols = 3, w = 420, h = 236, cam;
      for (const id of list) {
        if (kind === 'hip' || kind === 'ads') { w = 800; h = 450; cols = 2; F.push({ id, ads: kind === 'ads' ? 1 : 0 }); }
        else if (kind.startsWith('side')) { w = 640; h = 400; cols = 2; cam = { p: [0.75, 0.12, -0.25], t: [0, 0.01, -0.07], nohands: kind === 'side' }; F.push({ id }); if (kind === 'sideL') cam.p[0] *= -1; if (kind === 'side3') cam.p = [-0.35, 0.3, 0.45]; }
        else if (kind === 'fire') for (const a of [0, 0.02, 0.04, 0.08, 0.12, 0.2]) F.push({ id, shotAge: a });
        else { const [act, a = 0, b = 1, n = 12] = kind.split(':'); if (n > 12) cols = 4; for (let i = 0; i < n; i++) F.push({ id, action: act.replace('B', ''), dir: act.endsWith('B') ? 1 : 0, progress: +a + (b - a) * i / (n - 1), mag: act === 'reload' ? 0 : 5 }); }
      }
      T.sheet(F, cols, w, h, cam);
    }, { list, kind });
    await page.locator('#c').screenshot({ path: `shots/sidearms-${ids.replace(/,/g, '_')}-${kind.replace(/:/g, '_')}.png` });
  }
  await close();
}
