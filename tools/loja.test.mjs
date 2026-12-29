// node tools/loja.test.mjs [prints] — loja: Esc fecha, botão direito devolve, Ctrl joga no chão, colete; minimapa, First Blood, dano e sensibilidade.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 1366, height: 768 });
let bad = 0; const ok = (c, n, i = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FALHA', n, c ? '' : JSON.stringify(i)); };
await page.evaluate(async () => { const g = __game; g.input.capture = async () => true; g.run = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); }; g.voz = []; g.bus.on('voice', (e) => g.voz.push(e.name));
  g.no = ''; g.bus.on('noBuy', (e) => { g.no = e.reason; }); g.loja = () => { const p = g.input.pressed; g.input.pressed = (a) => a === 'buy' || p.call(g.input, a); g.step(1 / 60); g.input.pressed = p; };
  g.clica = (id, o = {}) => { const b = document.querySelector(`#shopCols [data-id=${id}]`).getBoundingClientRect(), c = document.getElementById('cursor').style.transform.match(/-?[\d.]+/g).map(Number); g.bus.emit('uiMove', { x: b.x + b.width / 2 - c[0], y: b.y + b.height / 2 - c[1] }); g.bus.emit('uiClick', { right: false, ctrl: false, ...o }); };
  g.carta = (id) => { const b = document.querySelector(`#shopCols [data-id=${id}]`); return b.className.replace('hover', '').trim() + '|' + b.querySelector('small').textContent; };
  await g.play('destruicao', 'tr'); g.run(0.5); });
let r = await page.evaluate(() => { const g = __game, s = g.match.state, o = []; s.pistol = false; s.money = 10000; g.loja();
  g.clica('ak47'); o.push([g.weapons.state.owned.primary, s.money]); g.clica('ak47', { right: true }); o.push([g.weapons.state.owned.primary, s.money]); g.clica('ak47', { right: true }); o.push([g.no, s.money]);
  g.clica('deagle'); g.run(0.2); o.push([g.weapons.state.owned.pistol, s.money]); g.run(0.8); g.clica('deagle', { right: true }); o.push([g.weapons.state.owned.pistol, s.money]);
  g.clica('flash'); g.clica('flash'); g.clica('flash', { right: true }); o.push([g.weapons.counts().flash, s.given.flash, s.money]);
  g.clica('vest'); g.clica('helmet'); o.push([s.vest, s.helmet, s.money, g.carta('vest'), g.carta('helmet')]); g.clica('helmet', { right: true }); o.push([s.vest, s.helmet, s.money]); g.clica('helmet'); g.clica('vest', { right: true }); o.push([s.vest, s.helmet, s.money]); return o; });
ok(r[0].join() === 'ak47,7300', 'compra a AK', r[0]); ok(r[1][0] === null && r[1][1] === 10000, 'botão direito devolve a AK pelo mesmo valor', r[1]); ok(r[2].join() === 'sell,10000', 'não devolve duas vezes', r[2]);
ok(r[3].join() === 'deagle,9300' && r[4].join() === 'glock,10000', 'devolve a Deagle e a Glock volta', [r[3], r[4]]); ok(r[5][0] === 1 && r[5][1] === 1, 'devolve só uma flashbang', r[5]);
ok(r[6][0] === 100 && r[6][1] && r[6][3].startsWith('have lock') && r[6][4].startsWith('have lock'), 'colete e capacete comprados ficam travados', r[6]); ok(r[7][0] === 100 && !r[7][1] && r[8][0] === 0 && !r[8][1] && r[8][2] === r[5][2], 'devolver colete e capacete zera tudo', [r[7], r[8]]);
r = await page.evaluate(() => { const g = __game, s = g.match.state, o = []; s.vest = 63; s.helmet = true; g.run(0.05); o.push(g.carta('vest'), g.carta('helmet')); g.clica('vest'); o.push(s.vest, g.carta('vest'));
  const m = s.money; g.clica('awp', { ctrl: true }); const it = g.drops.items.find((i) => i.live && i.id === 'awp'); o.push(m - s.money, g.weapons.state.owned.primary, it?.mag, it?.reserve); g.run(2); o.push(g.weapons.state.owned.primary, it.live);
  s.money = 100; g.clica('ak47', { ctrl: true }); o.push(g.no, g.drops.items.some((i) => i.live && i.id === 'ak47')); return o; });
ok(r[0].includes('o seu está em 63%') && !r[0].startsWith('have') && r[1].startsWith('have lock') && r[2] === 100 && r[3].startsWith('have lock'), 'colete furado pode ser refeito; inteiro, não', r.slice(0, 4));
ok(r[4] === 4750 && r[5] === null && r[6] === 5 && r[7] === 25 && r[8] === null && r[9], 'Ctrl + clique paga e joga a AWP cheia no chão, e ela fica lá', r.slice(4, 10)); ok(r[10] === 'money' && !r[11], 'sem dinheiro não joga nada', r.slice(10));
if (process.argv[2]) { await page.evaluate(() => { __game.render(); __game.hud.frame(performance.now(), 5); }); await page.screenshot({ path: '/tmp/smoke/loja.png' }); }
r = await page.evaluate(() => { const g = __game, e = { handled: false }; const before = !document.getElementById('buy').hidden; g.bus.emit('uiEsc', e); const e2 = { handled: false }; g.bus.emit('uiEsc', e2); return [before, e.handled, document.getElementById('buy').hidden, document.body.dataset.mode, e2.handled]; });
ok(r.join() === 'true,true,true,playing,false', 'Esc fecha a loja e o jogo continua', r);
r = await page.evaluate(() => { const g = __game, foe = g.characters.list.filter((c) => c.team !== 'ally'), o = []; g.match.state.time = 0.05; g.run(0.3); g.voz.length = 0;
  g.bus.emit('kill', { killer: foe[0], victim: g.characters.list.find((c) => c.team === 'ally'), weapon: 'glock', part: 'torso', how: 0 }); o.push(g.voz.join());
  g.characters.damage(foe[1], 30, { by: 'player', part: 'torso', weapon: 'glock', point: foe[1].position.clone(), direction: new g.THREE.Vector3(0, 0, -1) }); g.step(1 / 60); o.push([...document.querySelectorAll('#pops span')].filter((e) => +getComputedStyle(e).opacity > 0 && e.textContent && !e.hidden).length);
  g.characters.damage(foe[1], 300, { by: 'player', part: 'torso', weapon: 'glock', point: foe[1].position.clone(), direction: new g.THREE.Vector3(0, 0, -1) }); g.run(0.1); o.push(g.voz.join());
  g.bus.emit('roundStart', { round: 2 }); g.voz.length = 0; g.characters.damage(foe[2], 300, { by: 'player', part: 'torso', weapon: 'glock', point: foe[2].position.clone(), direction: new g.THREE.Vector3(0, 0, -1) }); g.run(0.1); o.push(g.voz.join());
  const box = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(innerWidth - b.right)]; }; o.push(box('map'), box('feed')); return o; });
ok(r[0] === '', 'First Blood de outro não toca para mim', r[0]); ok(r[1] === 0, 'dano não aparece fora do treino', r[1]); ok(!r[2].includes('first'), 'segundo abate não é First Blood', r[2]); ok(r[3] === 'first', 'First Blood meu toca', r[3]);
ok(r[4][0] === 20 && r[4][1] === 20 && r[5][2] < 20, 'minimapa em cima à esquerda, mortes à direita', r.slice(4));
if (process.argv[2]) { await page.evaluate(() => { __game.render(); __game.hud.frame(performance.now(), 5); }); await page.screenshot({ path: '/tmp/smoke/mapa-esq.png' }); }
r = await page.evaluate(() => { const c = document.getElementById('mapRight'); c.click(); const box = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(innerWidth - b.right)]; };
  const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }; set('sens', 2); set('sensY', 0.5); __game.input.consumeLook(); __game.input.simulateLook(100, 100); const l = __game.input.consumeLook(); return [box('map'), box('feed'), l.x / l.y]; });
ok(r[0][2] === 20 && r[1][0] === 20, 'opção: minimapa à direita e mortes à esquerda', r); ok(Math.abs(r[2] - 4) < 1e-6, 'sensibilidade horizontal e vertical separadas', r[2]);
if (process.argv[2]) { await page.evaluate(() => { __game.render(); __game.hud.frame(performance.now(), 5); }); await page.screenshot({ path: '/tmp/smoke/mapa-dir.png' }); }
ok(!errors.length, 'sem erros', errors); console.log(bad ? `${bad} FALHA(S)` : 'TUDO OK'); await close(); process.exitCode = bad ? 1 : 0;
