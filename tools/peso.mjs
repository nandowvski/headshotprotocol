// Peso de desenhar cada qualidade (placa simulada, só serve para comparar versões): node tools/peso.mjs [fabrica|paraiso] [baixo]
// 'baixo' abre a página já nessa qualidade, como quem joga nela (sem suavização de bordas).
import { open } from './browser.mjs';
const { page, close } = await open({ width: 960, height: 540 });
const only = process.argv[3];
if (only) { await page.evaluate((q) => localStorage.setItem('headshot-protocol-settings', JSON.stringify({ quality: q })), only); await page.reload(); await page.waitForFunction(() => window.__game); }
console.log(process.argv[2] ?? 'fabrica', JSON.stringify(await page.evaluate(async ([m, only]) => { const g = __game, out = {}, gl = g.renderer.getContext(), px = new Uint8Array(4); g.input.capture = async () => true; await g.play('destruicao', 'tr', m);
  for (let i = 0; i < 40; i++) g.step(1 / 60);
  for (const q of only ? [only] : ['baixo', 'medio', 'alto']) { document.querySelector(`input[name=quality][value=${q}]`).click(); await new Promise((ok) => setTimeout(ok, q === 'alto' ? 6000 : 300));
    const draw = () => { g.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; for (let i = 0; i < 3; i++) draw(); const t = []; for (let i = 0; i < 12; i++) { const a = performance.now(); draw(); t.push(performance.now() - a); } out[q] = +t.sort((a, b) => a - b)[4].toFixed(1); out[`${q}Desenhos`] = g.renderer.info.render.calls; }
  return out; }, [process.argv[2] ?? 'fabrica', only]))); await close();
