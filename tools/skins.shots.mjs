// As três facas com todas as skins, lado a lado: node tools/skins.shots.mjs [baixo|medio|alto] -> /tmp/f-<nível>.png
import { open } from './browser.mjs';
const q = process.argv[2]; const { page, errors, close } = await open({ width: 1920, height: 1080 });
await page.evaluate(async (q) => { const g = __game; g.input.capture = async () => true; await g.play('treino'); document.querySelector(`input[name=quality][value=${q}]`).click(); await new Promise((ok) => setTimeout(ok, q === 'alto' ? 7000 : 300));
  const C = document.createElement('canvas'); C.width = 1920; C.height = 1080; C.style = 'position:fixed;inset:0;z-index:99999;width:100vw'; const x = C.getContext('2d'), E = g.renderer.domElement;
  let r = 0; for (const id of ['butterfly', 'karambit', 'm9']) { let c = 0; g.weapons.give(id); g.weapons.select(id); for (const s of ['', 'ruby', 'emerald', 'doppler', 'pinksafira']) { document.querySelector(`[data-id=${id}]`).click(); const row = document.querySelector(`[data-knife=${id}]`); (s ? row.querySelector(`[data-skin=${s}]`) : row.querySelector('[aria-pressed=true]'))?.click(); for (let k = 0; k < 110; k++) g.step(1 / 60); g.render(); g.render(); x.drawImage(E, E.width * .42, E.height * .35, E.width * .391, E.height * .65, c * 384, r * 360, 381, 356); c++; } r++; }
  document.body.append(C); }, q);
await page.screenshot({ path: `/tmp/f-${q}.png` }); console.log(q, errors); await close();
