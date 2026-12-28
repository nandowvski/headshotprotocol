// Som na página de verdade: gravações carregadas, som de cada botão, música do menu e o volume dela. Uso: node tools/som.test.mjs [prints]
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: process.argv.includes('publicado') ? 'index.html' : 'dev.html', width: 1366, height: 768 }), shots = process.argv.includes('prints');
const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) process.exitCode = 1; };
const audio = () => page.evaluate(() => __game.audio.stats()), music = () => page.evaluate(() => __game.music.state());
const until = (fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
ok(await until(() => window.__game?.audio.stats().supply === 'gravado'), 'gravações carregadas'); await until(() => { const s = __game.audio.stats(); return s.ready === s.total; });
ok(!(await music()).playing, 'nada toca antes do primeiro clique');
await page.mouse.click(700, 760); ok(await until(() => __game.music.state().playing && __game.music.state().volume > 0.2), `música toca depois do primeiro clique (${JSON.stringify(await music())})`);
// cada botão
const heard = {}; const hear = async (q) => { await page.mouse.move(690, 762); await page.waitForTimeout(60); await page.hover(q); await page.waitForTimeout(60); heard[q] = (await audio()).heard; };
for (const q of ['#toModes', '#toOptions', '#toFriends']) await hear(q);
await page.click('#toModes'); ok((await audio()).heard === 'menu.jogar.clica', 'clicar em Jogar tem som próprio');
await page.waitForTimeout(250); await hear('#play'); await hear('#modes [data-back]'); await page.click('#toMaps'); await page.waitForTimeout(200); await hear('#makeRoom'); await hear('#playBomb');
console.log('  ', heard); ok(new Set(Object.values(heard)).size >= 6 && Object.values(heard).every((n) => n.startsWith('menu.')), 'cada tipo de botão soa diferente');
await page.click('#maps [data-back]'); await page.click('#modes [data-back]'); await page.click('#toOptions'); await page.waitForTimeout(300);
if (shots) await page.screenshot({ path: 'shots/som-config.png' });
const slide = (v) => page.evaluate((v) => { const e = document.getElementById('music'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, v), before = (await music()).volume;
await slide(0.2); await page.waitForTimeout(900); const low = (await music()).volume; ok(low > 0 && low < before / 2, `volume da música abaixa (${before.toFixed(2)} para ${low.toFixed(2)})`);
await slide(0); ok(await until(() => !__game.music.state().playing) && await page.textContent('#musicOut') === 'desligada', 'no zero a música para'); await page.reload(); await until(() => window.__game?.audio.stats().supply === 'gravado');
await page.mouse.click(700, 760); await page.waitForTimeout(700); ok(!(await music()).playing && await page.inputValue('#music') === '0', 'continua desligada depois de recarregar a página');
await slide(0.7); ok(await until(() => __game.music.state().playing), 'e volta quando se aumenta');
await page.click('#toModes'); await page.click('#play'); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 9000 });
ok(await until(() => !__game.music.state().playing, null, 6000), 'some quando a partida começa');
await page.evaluate(() => __game.bus.emit('releaseInput', {})); await page.waitForTimeout(300); ok(!(await music()).playing, 'pausa continua sem música'); await page.click('#exit'); ok(await until(() => __game.music.state().playing), 'volta no menu');
ok(!errors.length, 'console limpo'); await close();
