// node tools/skins.test.mjs [pasta dos prints] — skins das facas: quadradinhos só no inventário do menu, escolha salva, uma por faca, e a dos outros não muda.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 1600, height: 900 }), dir = process.argv[2];
let bad = 0; const ok = (c, n, i = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FALHA', n, c ? '' : JSON.stringify(i)); };
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('headshot-protocol-settings')).skins);
const shot = async (n) => { if (dir) { await page.evaluate(() => __game.render()); await page.screenshot({ path: `${dir}/${n}.png` }); } };
await page.evaluate(() => { document.body.removeAttribute('data-gate'); __game.input.capture = async () => true; document.dispatchEvent(new CustomEvent('goto', { detail: 'home' })); });
const row = page.locator('.slots .dyes'), op = () => row.evaluate((e) => +getComputedStyle(e).opacity);
await page.mouse.move(5, 5); await page.waitForTimeout(250); ok(await op() === 0, 'sem o mouse em cima, nada aparece');
await page.hover('[data-slot=knife]'); await page.waitForTimeout(250); ok(await op() === 1 && await row.locator('button').count() === 4, 'passar o mouse na faca mostra as quatro cores'); await shot('menu-passar');
await row.getByText('Pink Safira').click(); ok((await saved()).m9 === 'pinksafira' && await page.evaluate(() => document.body.dataset.screen) === 'home', 'clicar troca a cor, salva e não abre o inventário', await saved()); await page.waitForTimeout(200); await shot('menu-escolhida');
await page.click('[data-slot=knife]', { position: { x: 40, y: 15 } }); await page.hover('.items [data-id=karambit]', { position: { x: 20, y: 12 } }); await page.locator('[data-knife=karambit] [data-skin=ruby]').click(); await page.waitForTimeout(250); await shot('inventario');
let s = await saved(); ok(s.karambit === 'ruby' && s.m9 === 'pinksafira' && s.butterfly === '', 'cada faca guarda a sua', s);
ok(await page.locator('#buy [data-skin]').count() === 0, 'a loja (B) não tem as cores');
await page.reload(); await page.waitForFunction(() => window.__game); s = await saved();
const look = (id) => page.evaluate((id) => { const o = []; __game.view.models[id].root.traverse((m) => { const u = m.userData.coat; if (u?.blade) o.push(Array.isArray(m.material), m.geometry.attributes.color !== u.plain); }); return o.join(); }, id);
ok(s.m9 === 'pinksafira' && await look('m9') === 'true,true' && await look('butterfly') === 'false,false', 'depois de recarregar a página a cor continua', [s, await look('m9')]);
await page.evaluate(async () => { __game.input.capture = async () => true; await __game.play('treino'); });
await page.evaluate(() => { const v = __game.view, w = { ...__game.weapons.state, id: 'm9' }; v.act(w, __game.player.state); }); ok(await look('m9') === 'false,false', 'na mão de outra pessoa a faca é a original');
await page.evaluate(() => __game.view.act(null)); ok(await look('m9') === 'true,true', 'de volta à sua mão, a sua cor');
for (const [q, want] of [['baixo', 'false,true'], ['medio', 'true,true']]) { await page.evaluate((q) => __game.view.setQuality({ detail: q === 'baixo' ? 0 : 1 }), q); ok(await look('m9') === want, `cor no nível ${q}`, await look('m9')); }
ok(!errors.length, 'sem erros', errors); console.log(bad ? `${bad} FALHA(S)` : 'TUDO OK'); await close(); process.exitCode = bad ? 1 : 0;
