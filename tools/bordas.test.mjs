// Trocar para o Baixo reabre a página ao voltar ao menu (bordas sem suavização) e voltar ao Médio reabre de novo, uma vez só.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ query: '' }); let bad = 0, loads = 0; const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) bad++; };
page.on('load', () => loads++);
const smooth = () => page.evaluate(() => document.getElementById('game').getContext('webgl2').getContextAttributes().antialias), go = (s) => page.evaluate((s) => { document.body.removeAttribute('data-gate'); document.dispatchEvent(new CustomEvent('goto', { detail: s })); }, s);
const pick = async (q) => { await page.waitForTimeout(1500); await go('options'); await page.evaluate((q) => document.querySelector(`input[name=quality][value=${q}]`).click(), q); await page.waitForTimeout(500); };
ok(await smooth(), 'abre com bordas suaves');
await pick('baixo'); ok(loads === 0, 'não reabre dentro das configurações'); await go('home'); await page.waitForTimeout(3500); ok(loads === 1 && !(await smooth()), 'Baixo: reabre sem suavização');
await pick('medio'); await go('home'); await page.waitForTimeout(3500); ok(loads === 2 && await smooth(), 'Médio: reabre com suavização'); await go('options'); await go('home'); await page.waitForTimeout(1500); ok(loads === 2, 'não entra em laço');
ok(!errors.length, 'sem erros no console'); await close(); console.log(bad ? `${bad} falha(s)` : 'tudo certo'); process.exit(bad ? 1 : 0);
