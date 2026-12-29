// Primeira tela com o som preso pelo navegador, narrador, lista de mortes e minimapa. Uso: node tools/ajustes.test.mjs [prints]
import { open } from './browser.mjs';
const shots = process.argv.includes('prints'), only = process.argv.find((a) => ['entrada', 'jogo'].includes(a));
const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) process.exitCode = 1; };
async function entrada() {
  for (const way of ['clique', 'tecla']) {
    const { page, errors, close } = await open({ autoplay: false, width: 1366, height: 768 });
    const until = (fn, ms = 15000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);
    ok(await until(() => !document.getElementById('enter').hidden), 'navegador segurou o som: aparece a tela de entrada');
    if (shots && way === 'clique') await page.screenshot({ path: 'shots/entrada.png' });
    if (way === 'clique') await page.mouse.click(683, 500); else await page.keyboard.press('Enter');
    ok(await until(() => __game.music.state().playing && __game.music.state().volume > 0.1) && await page.isHidden('#enter') && await page.evaluate(() => document.body.dataset.mode === 'menu'), `${way}: a música começa e o menu aparece, sem entrar em partida`);
    ok(!errors.length, 'console limpo'); await close();
  }
}
async function jogo() {
  const { page, errors, close } = await open({ width: 1366, height: 768 });
  const until = (fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  await until(() => window.__game?.audio.stats().supply === 'gravado');
  // configurações
  await page.evaluate(() => { document.body.dataset.gate = ''; document.getElementById('toOptions').click(); }); await page.waitForTimeout(300); await page.evaluate(() => __game.hud.frame(1000, 1));
  const demo = () => page.evaluate(() => { __game.hud.frame(9000, 1); const c = document.getElementById('mapDemo'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i]) | 0; return h; });
  const slide = (v) => page.evaluate((v) => { const e = document.getElementById('mapZoom'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  if (shots) await page.screenshot({ path: 'shots/ajustes-config.png' });
  await page.click('#mapTurn'); await slide(0.5); const far = await demo(); if (shots) await page.locator('.mapSet').screenshot({ path: 'shots/ajustes-zoom-50.png' });
  await slide(2); ok(far !== await demo(), 'o mini mapa de exemplo muda com o zoom'); if (shots) await page.locator('.mapSet').screenshot({ path: 'shots/ajustes-zoom-200.png' });
  await slide(1); ok(await page.evaluate(() => Object.values(localStorage).some((v) => v.includes('"mapTurn":false'))), 'mapa parado fica salvo');
  await page.evaluate(() => document.getElementById('toOptions').click());
  // narrador e lista de mortes
  await page.evaluate(() => { __voz = []; __game.bus.on('voice', (e) => __voz.push(e.name)); });
  await page.evaluate(() => document.getElementById('playBomb').click()); ok(await until(() => __game.mode === 'playing' && __game.match.active), 'partida aberta');
  const play = (list) => page.evaluate(async (list) => {
    const G = __game, foe = G.characters.list.filter((c) => c.team === 'enemy'), pal = G.characters.list.find((c) => c.team === 'ally'); __voz.length = 0; G.bus.emit('roundStart', { round: 1 }); const wait = () => G.step(1 / 60);
    const base = { damage: 100, killed: true, weapon: 'ak47', walls: 0, point: foe[0].position.clone(), direction: foe[0].position.clone(), distance: 9, helmet: false, moving: false };
    let i = 0; for (const k of list) { const v = foe[i++ % foe.length], by = k.by === 'pal' ? pal : 'player'; if (by === 'player') G.bus.emit('hit', { ...base, character: v, by, part: k.part || 'torso', blast: !!k.blast }); G.bus.emit('kill', { killer: by, victim: v, weapon: k.w || 'ak47', head: k.part === 'head', part: k.part || 'torso', how: k.how || 0, blast: !!k.blast }); await wait(); }
    return __voz.join(' ');
  }, list);
  const H = { part: 'head' }, T = {}, say = async (list, want, name) => { const got = await play(list); ok(got === want, `${name}: ${got}`); };
  await say([H, H, T, T], 'first headshot 3 4', 'primeira na cabeça fala só First Blood; depois Headshot e a contagem');
  await say([{ by: 'pal' }, H, T], 'headshot 2', 'First Blood de outro jogador fica calado; a minha na cabeça fala Headshot');
  await say([T, T, T, T, T, T, T, T, T, H, T], 'first 2 3 4 ace 6 7 8 9 headshot 9', 'double até octa, com Ace no quinto do 5x5, depois Monster Kill, e Headshot ganha dele');
  const heard = await page.evaluate(async () => { const G = __game; G.bus.emit('voice', { name: 'headshot' }); return G.audio.stats().heard; }); ok(heard === 'voz.headshot', `som da voz existe (${heard})`);
  await play([{ part: 'head', w: 'awp', how: 7 }, { part: 'torso', w: 'ak47' }, { part: 'leg', w: 'deagle', how: 2 }, { part: 'arm', w: 'usp', how: 1, by: 'pal' }, { w: 'he', blast: true }]);
  const icons = await page.evaluate(() => [...document.querySelectorAll('#feed li:not([hidden])')].map((li) => [...li.querySelectorAll('svg')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.getAttribute('class').slice(2)).join('+')));
  ok(icons.join(' ') === 'skull+air+wall+noscope body+ground body+ground+wall body+air ', `ícones: ${icons.join(' | ')}`);
  if (shots) { await page.evaluate(() => { document.querySelector('#buy').hidden = true; __game.step(1 / 60); __game.render(); }); await page.screenshot({ path: 'shots/ajustes-partida.png' }); await page.setViewportSize({ width: 700, height: 400 }); }
  // como de verdade: o tiro diz se foi no ar, varado e sem luneta
  const how = await page.evaluate(() => { const G = __game, c = G.characters.list.find((x) => x.team === 'enemy' && x.alive), got = []; G.bus.on('kill', (e) => got.push([e.part, e.how, e.blast])); G.characters.damage(c, 999, { by: 'player', part: 'torso', weapon: 'awp', how: 5 }); return JSON.stringify(got); });
  ok(how === '[["torso",5,false]]', `a morte leva o jeito do tiro: ${how}`);
  ok(!errors.length, 'console limpo'); await close();
}
async function tiro() { // tiro de verdade, pela entrada: parado e no ar, com e sem luneta
  const { page, errors, close } = await open(); await page.waitForTimeout(300); await page.click('#toModes'); await page.click('#play'); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 9000 });
  const got = await page.evaluate(() => {
    const g = __game, p = g.player.state, out = [], run = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); }; g.weapons.setScopeToggle(false); let last = null; g.bus.on('death', (e) => { last = [e.part, e.how, e.blast]; });
    for (const [air, scope] of [[0, 0], [1, 0], [0, 1]]) {
      for (let tries = 0, hit = false; !hit && tries < 14; tries++) {
      g.characters.reset(); g.weapons.reset(); g.weapons.select('awp'); g.input.simulate('alt', !!scope); run(1.6); const b = g.characters.list.find((c) => c.team === 'enemy' && c.alive); last = null;
      b.health = 10; const a = b.yaw; p.position.set(b.position.x - Math.sin(a) * 1.4, 0, b.position.z - Math.cos(a) * 1.1); p.velocity.set(0, 0, 0); p.yaw = Math.atan2(p.position.x - b.position.x, p.position.z - b.position.z); p.pitch = -0.3; g.step(1 / 240); p.pitch = Math.atan2(b.position.y + 1.2 - g.camera.position.y, 1.1); g.player.update(1e-4); if (air) p.onGround = false;
      g.input.simulate('fire', true); g.weapons.update(1e-4); g.input.simulate('fire', false); g.input.simulate('alt', false); hit = !!last; }
      out.push(last && last[1]);
    } return JSON.stringify(out); });
  ok(got === '[4,5,0]', `AWP: sem luneta, no ar sem luneta, com luneta: ${got}`); ok(!errors.length, 'console limpo'); await close();
}
await Promise.all([!only && tiro(), only !== 'jogo' && entrada(), only !== 'entrada' && jogo()]);
