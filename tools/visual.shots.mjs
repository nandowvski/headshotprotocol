// Prints das telas: node tools/visual.shots.mjs <pasta> [qualidade] [nomes...]
import { open } from './browser.mjs'; import fs from 'node:fs';
// MAPA=paraiso troca o mapa da partida.
const [dir = '/tmp/v', q = 'alto', ...only] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
const { page, errors, close } = await open({ width: +(process.env.W ?? 1600), height: +(process.env.H ?? 900) });
const want = (n) => !only.length || only.includes(n);
const shot = async (n) => { if (!want(n)) return; await page.evaluate(() => { __game.render(); __game.hud.frame(performance.now(), 5); }); await page.waitForTimeout(350); await page.screenshot({ path: `${dir}/${n}.png` }); console.log(n); };
const go = (n) => page.evaluate((s) => { document.dispatchEvent(new CustomEvent('goto', { detail: s })); }, n);
await page.evaluate(async (v) => { const g = __game; g.input.capture = async () => true; g.run = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); }; g.quando = (n) => { const t = performance.now(); return new Promise((ok) => { const f = () => (n() || performance.now() - t > 40000 ? ok() : setTimeout(f, 100)); f(); }); };
  document.querySelector(`input[name=quality][value=${v}]`).click(); document.body.removeAttribute('data-gate'); g.run(0.3); }, q);
await page.waitForTimeout(q === 'alto' ? 9000 : 300);
for (const s of ['home', 'modes', 'maps', 'royale', 'gear', 'options', 'friends', 'login']) { await go(s); await shot(`menu-${s}`); }
await go('home');
if (want('treino')) { await page.evaluate(async () => { const g = __game; await g.play('treino'); g.run(1.2); }); await shot('treino'); await page.evaluate(() => __game.exit()); }
await page.evaluate(async (m) => { const g = __game; await g.play('destruicao', 'tr', m); g.run(0.5); const s = g.match.state; s.pistol = false; s.money = 7400; s.vest = 100; s.helmet = true;
  g.loja = () => { const p = g.input.pressed; g.input.pressed = (a) => a === 'buy' || p.call(g.input, a); g.step(1 / 60); g.input.pressed = p; };
  g.weapons.give?.('ak47'); g.loja(); }, process.env.MAPA ?? 'fabrica');
await shot('loja');
await page.evaluate(() => { const g = __game; g.loja(); g.run(0.2); const s = g.match.state; s.time = Math.min(s.time, 0.05); g.run(0.4);
  const foe = g.characters.list.filter((c) => c.team !== 'ally'), al = g.characters.list.filter((c) => c.team === 'ally');
  g.bus.emit('kill', { killer: foe[0], victim: al[0], weapon: 'awp', part: 'torso', how: 0 }); g.bus.emit('kill', { killer: al[1], victim: foe[1], weapon: 'm4', part: 'head', how: 3 });
  for (const f of foe.slice(2, 4)) g.characters.damage(f, 300, { by: 'player', part: 'head', weapon: g.weapons.state.id, point: f.position.clone(), direction: new g.THREE.Vector3(0, 0, -1) }); g.run(3.4); });
await shot('partida');
await page.evaluate(() => { __game.input.simulate('score', true); __game.run(0.4); }); await shot('placar');
await page.evaluate(() => { __game.input.simulate('score', false); __game.run(0.1); __game.pause(); }); await shot('pausa');
console.log('erros', errors.length); await close();
