// node tools/computador.test.mjs : o computador nuclear surge aos 2 minutos numa casa sorteada, a ajuda do V aponta para ele.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 1280, height: 720 }); let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
await page.waitForFunction(() => window.__game);
await page.evaluate(() => { const g = __game; g.input.capture = async () => true; g.input.release = () => {}; localStorage.setItem('headshot-protocol-br-dicas', '1');
  g.begin = async (s) => { await g.play('royale', s); const tap = (k) => { g.input.simulate(k, true); g.step(1 / 60); g.input.simulate(k, false); }; tap('inspect'); let c = 0; while (g.royale.warming && c++ < 3000) g.step(1 / 60); for (let i = 0; i < 90; i++) g.step(1 / 60); tap('inspect'); c = 0; while (g.royale.mine && c++ < 4000) g.step(1 / 60); };
  g.run = (s) => { const S = g.royale.server; for (let i = 0; i < s * 60; i++) { for (const p of S.list) { p.shield = 9; if (p.bot) p.hp = 100; } g.step(1 / 60); } }; g.tag = () => { const e = document.getElementById('acha-pc'); return e.style.display === 'none' ? '' : e.textContent; }; });
const key = () => page.keyboard.press('KeyV');
await page.evaluate(() => __game.begin('big')); await key();
let r = await page.evaluate(() => { const g = __game, S = g.royale.server; g.run(0.1); const early = [S.time, S.computer, g.tag()]; S.time = 119.5; g.run(1); return [...early, S.computer, g.tag(), S.code]; });
ok(r[0] < 119 && !r[1] && /ainda não apareceu/.test(r[2]), 'antes dos 2 minutos não existe, e o V avisa', r[2].replace('\n', ' / ')); ok(r[3] && r[4].includes(r[5]) && / m/.test(r[4]), 'aos 2 minutos surge, e o V mostra distância e código', r[4].replace('\n', ' / '));
r = await page.evaluate(() => { const g = __game, S = g.royale.server, c = S.computer, V = g.THREE.Vector3, p = g.player.state; let at = null; for (let k = 0; k < 24 && !at; k++) { const q = new V(c.x + Math.cos(k * 0.262) * 1.3, c.y + 0.03, c.z + Math.sin(k * 0.262) * 1.3), h = {}; if (g.world.canStand(q) && !g.world.raycast(new V(q.x, q.y + 1.5, q.z), new V(c.x - q.x, -1.2, c.z - q.z).normalize(), 1.3, h)) at = q; } if (!at) return [];
  p.position.copy(at); p.velocity.set(0, 0, 0); g.run(0.3); const d = [c.x - p.position.x, c.z - p.position.z]; p.yaw = Math.atan2(-d[0], -d[1]); p.pitch = Math.atan2(c.y + 0.3 - g.camera.position.y, Math.hypot(...d)); g.run(0.2); return [document.body.innerText.includes('Usar o computador'), g.tag()]; }); ok(r[0], 'dá para usar de perto', r[1]?.replace('\n', ' / '));
await key(); r = await page.evaluate(() => { const g = __game; g.run(0.1); return g.tag(); }); ok(r === '', 'V de novo desliga');
r = await page.evaluate(() => { const g = __game, S = g.royale.server; S.handle('eu', { type: 'nuke', code: S.code }); g.run(0.2); return S.phase; }); ok(r === 'end', 'o código do avião lança a bomba');
ok(!errors.length, 'console limpo', errors.join(' | ')); await close(); console.log(fail ? `${fail} FALHA(S)` : 'TUDO OK'); process.exit(fail ? 1 : 0);
