// Jogo de verdade, com o laço automático ligado: teclado e mouse reais do navegador, Esc e Continuar.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: process.argv[2] || 'index.html', query: '' });
const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) process.exitCode = 1; };
const mode = () => page.evaluate(() => document.body.dataset.mode);
await page.waitForTimeout(1500);
ok(await mode() === 'menu', 'tela inicial');
await page.click('#toModes'); await page.click('#play');
await page.waitForFunction(() => document.body.dataset.mode === 'playing', null, { timeout: 8000 }).catch(() => {});
ok(await mode() === 'playing' && await page.evaluate(() => document.pointerLockElement?.id === 'game' && !!document.fullscreenElement), 'mouse capturado e tela cheia');
await page.keyboard.down('KeyW'); await page.mouse.move(500, 300); await page.mouse.move(700, 280, { steps: 5 }); await page.waitForTimeout(700);
await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); await page.keyboard.up('KeyW');
ok(Number(await page.textContent('#mag')) < 30, 'atirou: ' + await page.textContent('#mag'));
await page.keyboard.press('Digit2'); await page.waitForTimeout(400); ok(await page.textContent('#wname') === 'Glock', 'tecla 2');
await page.evaluate(() => document.exitPointerLock()); await page.waitForTimeout(300); // o Esc de verdade é tratado pelo navegador; o efeito é este
ok(await mode() === 'paused', 'pausa');
await page.click('#resume'); await page.waitForFunction(() => document.body.dataset.mode === 'playing', null, { timeout: 8000 }).catch(() => {});
ok(await mode() === 'playing', 'continuar');
ok(/FPS/.test(await page.textContent('#fps')), await page.textContent('#fps') + ' (sem placa de vídeo)');
ok(errors.length === 0, 'console sem erros ' + errors.slice(0, 2));
await close();
