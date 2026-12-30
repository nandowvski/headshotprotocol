// Fotos dos cartões do menu (img/*.webp), no Alto e sem HUD. Uso: node tools/fotos.mjs   (precisa do convert, do ImageMagick). Rodar quando um mapa mudar de cara.
import { open } from './browser.mjs'; import { execFileSync as run } from 'node:child_process';
const save = async (page, n, w = 960) => { await page.screenshot({ path: `/tmp/foto-${n}.png` }); run('convert', [`/tmp/foto-${n}.png`, '-resize', `${w}x`, '-quality', '76', new URL(`../img/${n}.webp`, import.meta.url).pathname]); console.log(n); };
const only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);
const K = 0.086, p = (x, y, h) => [(x - 638) * K, h, (y - 371) * K]; // pixels da planta da Fábrica
async function maps() {
  const { page, close } = await open({ page: 'tools/world.html', width: 1200, height: 750 }); await page.waitForFunction('window.T');
  await page.evaluate(async () => { T.dummies.visible = false; T.camera.far = 260; await window.level('alto'); });
  const shot = (map, a) => page.evaluate(([map, a]) => { T.world.load(map); T.renderer.shadowMap.needsUpdate = true; if (!a) { const i = T.world.info, b = i.sites.B; a = [[b.x + 8, 6.3, b.z + 7], [b.x, 5.4, b.z]]; } window.shot(...a); }, [map, a]);
  await shot('treino', [[-23, 1.9, 4], [-6, 1.2, -4]]); await save(page, 'treino', 720);
  await shot('fabrica', [p(1150, 315, 1.8), p(1080, 130, 1.7)]); await save(page, 'fabrica', 720);
  await shot('fabrica', [p(60, 350, 1.9), p(200, 270, 1.7)]); await save(page, 'destruicao');
  await shot('paraiso', null); await save(page, 'paraiso', 720);
  await close();
}
async function island() {
  const { page, close } = await open({ width: 1200, height: 750 });
  await page.evaluate(() => { document.querySelector('input[name=quality][value=medio]').click(); const g = __game; g.input.capture = async () => true; window.ok = g.play('royale', 'mini:solo'); });
  await page.evaluate(() => window.ok);
  await page.evaluate(() => { const g = __game; for (let i = 0; i < 1500 && g.player.state.position.y < 40; i++) g.step(1 / 60); for (let i = 0; i < 900; i++) g.step(1 / 60); document.body.insertAdjacentHTML('beforeend', '<style>#hud,#royale,#fps{display:none!important}</style>'); g.player.state.pitch = -0.32; g.step(1 / 60); g.render(); });
  await save(page, 'royale'); await close();
}
await Promise.all([want('mapas') && maps(), want('ilha') && island()]);
