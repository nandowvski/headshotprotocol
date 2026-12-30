// HUD, lobby, minimapa e placar do Destruição com um match de mentira que segue o contrato (DESTRUICAO.md). Uso: node tools/tela.test.mjs [prints]
import { open } from './browser.mjs';
const shots = process.argv.includes('prints'), dir = new URL('../shots/tela-', import.meta.url).pathname;
const { page, errors, close } = await open({ width: 1366, height: 768 });
const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) process.exitCode = 1; };
const sizes = [[1366, 768], [1920, 1080]];
const shot = async (n) => { if (!shots) return; for (const [width, height] of sizes) { await page.setViewportSize({ width, height }); await page.waitForFunction((w) => innerWidth === w && document.getElementById('game').width > 0, width); await page.waitForTimeout(150); await page.evaluate(() => { __game.step(1 / 60); __game.render(); }); await page.waitForTimeout(450); await page.screenshot({ path: `${dir}${n}-${width}.png` }); } await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(150); };
const text = (s) => page.textContent(s), seen = (s) => page.isVisible(s), step = (t = 0.1) => page.evaluate((t) => { for (let i = 0; i < Math.round(t * 60); i++) __game.step(1 / 60); }, t);
const inside = (list) => page.evaluate((list) => { // quem aparece não pode sair da tela nem cobrir outro
  const r = list.map((s) => [s, document.querySelector(s)]).filter(([, e]) => e.checkVisibility()).map(([s, e]) => [s, e.getBoundingClientRect()]), bad = [];
  for (const [s, a] of r) { if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) bad.push(`${s} fora`); for (const [q, b] of r) if (s < q && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${s} sobre ${q}`); }
  return bad.join(', ');
}, list);
const PARTS = ['#match', '#feed', '#work', '#prompt', '#watch', '#c4', '#map', '#life', '#ammo', '#kills', '#fps', '#banner', '#hint', '#chat', '#cash', '#wait', '#dano'];
await page.waitForTimeout(500);

// ---------- Lobby ----------
await page.click('#toModes');
ok(await page.isEnabled('#play') && await page.isEnabled('#toMaps') && await page.locator('.mode:disabled').count() === 3 && await page.isEnabled('#toRoyale'), 'Treino, Destruição e Battle Royale jogáveis, três em breve');
await page.click('#toMaps'); await page.click('input[name=side][value=ct] + span');
ok(await page.evaluate(() => __game.hud.settings.side === 'ct' && JSON.parse(localStorage.getItem('headshot-protocol-settings')).side === 'ct'), 'lado escolhido fica salvo');
ok(!await page.evaluate(() => [...document.querySelectorAll('.modes,.mode,.mode *')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display === 'block' || (e.classList.contains('modes') && e.parentElement.scrollHeight > e.parentElement.clientHeight + 1))), 'lobby cabe sem rolar');
await shot('lobby');
await page.click('input[name=side][value=tr] + span');
await page.click('#maps [data-back]'); await page.click('#modes [data-back]'); await shot('inicio');
await page.click('#toModes'); await page.click('#play'); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 9000 });
await step(0.5);
ok(!await seen('#match') && !await seen('#map') && !await seen('#c4') && !await seen('#prompt'), 'treino sem nada da partida');
await page.evaluate(() => { __game.input.simulate('score', true); }); await step(0.3);
ok(await text('#scoreTitle') === 'Placar' && await text('#allyHead') === 'Aliados', 'placar do treino igual'); await shot('treino-placar');
await page.evaluate(() => { __game.input.simulate('score', false); }); await step(0.1);

// ---------- Match de mentira ----------
await page.evaluate(() => {
  const g = __game, V = g.THREE.Vector3, k = 0.078, P = (list) => list.map(([x, y]) => [(x - 640) * k, (y - 370) * k]), box = (x, y, w, h) => P([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), at = (x, y) => ({ x: (x - 640) * k, y: 0, z: (y - 370) * k });
  const info = {
    spawns: {}, sites: { A: { ...at(1080, 200), poly: P([[980, 85], [1090, 85], [1225, 160], [1225, 320], [1075, 320], [1075, 250], [975, 250], [935, 140]]) }, B: { ...at(170, 300), poly: P([[75, 255], [290, 215], [300, 300], [230, 385], [55, 385], [50, 300]]) } },
    rooms: [['Base CT', 655, 105], ['Base TR', 655, 660], ['Garagem', 797, 330], ['Depósito', 918, 352], ['Corredor', 1090, 420], ['Galinheiro', 384, 500], ['Duto', 770, 225], ['Céu', 160, 190]].map(([name, x, y]) => ({ name, x: at(x, y).x, z: at(x, y).z })),
    plan: {
      floor: [box(500, 40, 315, 150), box(612, 185, 95, 415), box(490, 595, 335, 105), P([[500, 120], [500, 185], [430, 260], [430, 330], [370, 330], [375, 225]]), box(345, 325, 80, 230), P([[345, 550], [425, 550], [490, 600], [490, 665], [445, 665], [345, 575]]), box(425, 435, 190, 48), box(815, 145, 125, 45), P([[935, 140], [980, 85], [1090, 85], [1225, 160], [1225, 325], [1150, 325], [1105, 525], [1040, 605], [825, 665], [825, 600], [950, 545], [1040, 475], [1075, 325], [1075, 250], [975, 250]]), box(712, 257, 165, 130), box(712, 193, 115, 60), box(877, 290, 80, 97), box(955, 255, 120, 130), P([[75, 155], [225, 155], [225, 212], [292, 212], [300, 290], [370, 340], [345, 400], [345, 505], [170, 505], [170, 418], [50, 418], [50, 300], [75, 260]])],
      solids: [box(650, 135, 118, 70), box(545, 262, 122, 88), box(660, 405, 115, 85), box(507, 550, 122, 60), box(790, 275, 75, 40), box(985, 500, 60, 60), box(1110, 195, 70, 55), box(160, 340, 45, 35)],
    },
  };
  const world = { info, bounds: {} }, list = g.characters.list; list.splice(9); g.characters.bodies.length = Math.min(g.characters.bodies.length, 9);
  const names = ['Bruno', 'Caio', 'Duda', 'Léo', 'Rafa', 'Sombra', 'Toni', 'Vítor', 'Zeca'], spots = [[700, 640], [590, 640], [660, 420], [1000, 560], [650, 230], [820, 330], [1100, 200], [200, 300], [560, 100]];
  list.forEach((c, i) => { c.name = names[i]; c.team = i < 4 ? 'ally' : 'enemy'; c.alive = true; c.kills = i % 4; c.deaths = i % 3; Object.assign(c, { assists: i % 2, money: 1000 + i * 100, ping: null }); c.route = null; Object.assign(c.position, at(...spots[i])); });
  const p = g.player.state; Object.assign(p, { alive: true }); const V0 = at(640, 560); g.fakeAt = () => { p.position.set(V0.x, 0, V0.z); };
  const s = { side: 'tr', phase: 'freeze', time: 7.4, round: 3, score: { tr: 2, ct: 0 }, need: 7, canBuy: true, winner: null, reason: null, bomb: { state: 'carried', carrier: 'player', position: new V(), site: null, left: 0 }, action: null, hint: null, watching: null, me: { kills: 4, deaths: 1, assists: 2, ping: null }, money: 800, kit: false, vest: 0, helmet: false, given: { he: 0, flash: 0 }, pistol: false, buy: { phase: 'open', left: 7.4 }, online: false, waiting: '', selfName: '', prices: { he: 400, flash: 400, kit: 400 } };
  const m = g.fake = { active: true, state: s }; const set = (o, b) => { Object.assign(s, o); Object.assign(s.bomb, b); };
  // mapa real por perto: o jogador fica no treino, só o minimapa usa o de mentira
  const pl = { state: { position: new V(V0.x, 0, V0.z), get yaw() { return p.yaw; }, get alive() { return p.alive; }, get health() { return p.health; } } };
  g.set = set; g.at = at; g.pl = pl; g.hud.setMatch(m, world, g.characters, pl); g.overlays.setMatch(m, pl);
  g.bus.emit('roundStart', { round: 3 });
});
// Bots de mentira não se mexem durante os testes.
await page.evaluate(() => { __game.characters.update = () => {}; });
await step();
ok(await seen('#match') && await text('#clock') === '0:08' && await text('#phase') === 'Preparação', 'preparação: ' + await text('#clock'));
ok(await text('#usScore') === '2' && await text('#usSide') === 'TR' && await text('#themSide') === 'CT', 'placar no topo');
ok(await text('#c4Who') === 'Você está com a C4' && await text('#promptKey') === 'B', 'quem carrega a C4 e aviso de compra');
ok((await text('#bannerTitle')) === 'Rodada 3', 'faixa de começo'); ok(!await inside(PARTS), 'nada se cobre: ' + await inside(PARTS));
await shot('preparacao');
await page.evaluate(() => { __game.input.simulate('buy', true); __game.step(1 / 60); __game.input.simulate('buy', false); __game.step(1 / 60); });
ok(await seen('#buy') && await text('#shopState') === 'Aberta: a rodada começa em 8 s' && await text('#money') === '$ 800' && await text('#shopCols [data-id=he] b') === '$ 400', 'loja: ' + await text('#shopState')); await shot('compra');
// Loja: só armas do lado, recusas com motivo, números, dinheiro descontado, e nada sai da tela.
const wares = () => page.evaluate(() => [...document.querySelectorAll('#shopCols section')].filter((e) => !e.hidden).map((g) => [g.querySelector('h3').lastChild.textContent, [...g.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.dataset.id)]));
const digit = (...l) => page.evaluate((l) => { for (const n of l) __game.bus.emit('uiDigit', { n }); __game.step(0.02); }, l), card = (id) => page.evaluate((id) => { const b = document.querySelector(`#shopCols [data-id=${id}]`); return [b.className.replace(/hover|no|\s/g, ''), b.querySelector('small').textContent]; }, id);
await page.evaluate(async () => { const g = __game, s = g.fake.state, { refusal, priceOf } = await import('/src/economy.js'); g.weapons.setInventory({ pistol: 'glock', knife: 'm9' }); g.weapons.setRules({ nades: 1, pay: (id) => { const why = refusal(id, s, s.pistol); if (why) return why; s.money -= priceOf(id, s); if (id === 'vest') s.vest = 100; if (id === 'helmet') { s.vest = 100; s.helmet = true; } if (id in s.given) s.given[id]++; return ''; } }); }); await step();
ok(JSON.stringify(await wares()) === JSON.stringify([['Submetralhadoras', ['mac10']], ['Rifles', ['ak47', 'galil', 'sg553']], ['Snipers', ['scout', 'awp']], ['Pistolas', ['glock', 'r9', 'deagle', 'python']], ['Facas', ['m9', 'karambit', 'butterfly']], ['Granadas', ['he', 'flash', 'smoke']], ['Equipamento', ['vest', 'helmet']]]), 'loja TR por tipo, só do lado');
ok((await card('ak47')).join() === 'off,faltam $ 1.900' && (await card('glock')).join() === 'have,você já tem' && (await card('vest')).join() === ',', 'apagado o que não dá para pagar: ' + await card('ak47'));
await digit(2, 1); ok(await page.evaluate(() => __game.weapons.state.id === 'glock' && __game.fake.state.money === 800) && await seen('#buy') && await text('#hint') === 'Dinheiro insuficiente.', 'sem dinheiro não compra e diz por quê');
await digit(7, 1); ok(await page.evaluate(() => __game.fake.state.vest === 100) && await text('#money') === '$ 150' && await text('#vest') === '100' && (await card('vest'))[0].startsWith('have'), 'números 7 e 1: colete, e a loja continua aberta: ' + [await text('#money'), await text('#vest'), await card('vest')]);
await page.evaluate(() => __game.set({ money: 5000, pistol: true, round: 1 })); await step(0.2); ok((await card('helmet')).join() === 'off,libera na 2ª rodada' && (await card('ak47')).join() === 'off,libera na 2ª rodada', 'rodada de pistola: ' + await card('helmet'));
await page.evaluate(() => __game.set({ pistol: false, round: 3 })); await digit(1); ok(await page.evaluate(() => __game.weapons.state.id) === 'mac10', 'tipo com uma arma só compra direto'); await digit(2, 1); ok(await page.evaluate(() => __game.weapons.state.id === 'ak47' && __game.fake.state.money === 5000 - 1050 - 2700 && __game.drops.items.some((i) => i.live && i.id === 'mac10')), 'AK comprada, a MAC-10 cai no chão');
await digit(7, 2); ok(await page.evaluate(() => __game.fake.state.helmet && __game.fake.state.money === 800), 'capacete com colete inteiro: só a diferença, $ 450');
for (const [width, height] of sizes) for (const side of ['tr', 'ct']) { // cada ficha, nos dois tamanhos: nada rola nem sai da tela
  await page.setViewportSize({ width, height }); await page.waitForFunction((w) => innerWidth === w, width);
  const bad = await page.evaluate((side) => { const g = __game, out = []; g.set({ side }); for (let i = 0; i < 12; i++) g.step(1 / 60); const buy = document.getElementById('buy'); for (const b of document.querySelectorAll('#shopCols button')) { if (b.hidden) continue; const r = b.getBoundingClientRect(), c = document.getElementById('cursor').getBoundingClientRect(); g.bus.emit('uiMove', { x: r.x + 20 - c.x, y: r.y + 20 - c.y }); const q = buy.getBoundingClientRect(); if (q.top < 0 || q.bottom > innerHeight || buy.scrollHeight > buy.clientHeight + 1 || [...buy.querySelectorAll('.sheet,.wares button')].some((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) out.push(b.dataset.id); } return out; }, side);
  ok(!bad.length, `loja ${side} inteira em ${width}x${height} ${bad}`);
}
await page.setViewportSize({ width: 1366, height: 768 }); ok((await wares()).flatMap((g) => g[1]).join() === 'mp8,m4,parafal,aug,scout,awp,usp,r9,fiveseven,deagle,python,m9,karambit,butterfly,he,flash,smoke,vest,helmet,kit', 'loja CT com kit e armas do CT');
await page.evaluate(() => { __game.set({ side: 'tr', money: 800, phase: 'live', buy: { phase: 'late', left: 4.2 } }); }); await step(0.2); ok((await text('#shopState')).includes('fecha em 5 s') && await text('#shopTime') === 'Loja fecha em 5 s', 'tolerância: ' + await text('#shopState'));
await page.evaluate(() => __game.set({ canBuy: false, phase: 'live', time: 88.2, buy: { phase: 'closed', left: 0 } })); await step(); ok(!await seen('#buy') && await text('#shopTime') === 'Loja fechada', 'loja fecha sozinha');
await page.evaluate(() => { __game.fake.state.money += 300; }); await step(0.3); ok(await text('#cashNow') === '$ 1.100' && await text('#cashUp') === '+300' && await page.evaluate(() => document.getElementById('cashUp').classList.contains('go')), 'dinheiro no HUD com +300'); ok(await seen('#vestOn') && await seen('#helmetOn'), 'colete e capacete junto da vida'); await shot('dinheiro');
await page.evaluate(() => { __game.input.simulate('buy', true); __game.step(1 / 60); __game.input.simulate('buy', false); __game.step(1 / 60); }); ok(!await seen('#buy') && (await text('#hint')).startsWith('A loja só abre'), 'compra fora de hora avisa');
await step(4); ok(['1:28', '1:29'].includes(await text('#clock')) && await text('#phase') === 'Rodada 3' && !await seen('#banner'), 'relógio da rodada');

// Só mortes e acertos do jogador contam; lista de mortes com todos.
await page.evaluate(() => {
  const g = __game, l = g.characters.list, D = new g.THREE.Vector3(0, 0, -1), at = () => g.camera.position.clone().add(new g.THREE.Vector3(0, 0, -8).applyQuaternion(g.camera.quaternion));
  g.bus.emit('hit', { character: l[5], by: l[0], part: 'head', damage: 100, killed: true, point: at(), direction: D, distance: 5 }); g.bus.emit('kill', { killer: l[0], victim: l[5], weapon: 'ak47', head: true }); l[5].alive = false;
});
await step(); ok(await text('#killCount') === '0' && !await page.evaluate(() => document.getElementById('headshot').classList.contains('go') || document.getElementById('marker').classList.contains('on')), 'kill de bot não vira aviso do jogador');
await page.evaluate(() => {
  const g = __game, l = g.characters.list, D = new g.THREE.Vector3(0, 0, -1), at = () => g.camera.position.clone().add(new g.THREE.Vector3(0, 0, -8).applyQuaternion(g.camera.quaternion));
  g.bus.emit('kill', { killer: l[6], victim: l[1], weapon: 'awp', head: false }); l[1].alive = false; l[4].seen = true;
  g.bus.emit('hit', { character: l[4], by: 'player', part: 'head', damage: 100, killed: true, point: at(), direction: D, distance: 5 }); g.bus.emit('kill', { killer: 'player', victim: l[4], weapon: 'deagle', head: true }); l[4].alive = false; l[7].seen = true; Object.assign(l[7].position, g.at(655, 380));
});
await step(); ok(await text('#killCount') === '1' && await page.locator('#feed li:visible').count() === 3, 'kill do jogador conta, três na lista');
ok(await page.evaluate(() => document.getElementById('usAlive').dataset.n + document.getElementById('themAlive').dataset.n) === '43', 'vivos dos dois lados');

// Tiro vindo da direita: arco à direita, e gira com a câmera.
const arc = () => page.evaluate(() => Math.max(...[...document.querySelectorAll('#hurt i')].filter((e) => e.style.opacity > 0).map((e) => Number(/-?\d+/.exec(e.style.transform)[0]))));
await page.evaluate(() => { const g = __game; g.player.state.yaw = 0; g.player.state.health = 28; g.bus.emit('playerHurt', { amount: 40, health: 28, direction: new g.THREE.Vector3(-1, 0, 0), by: g.characters.list[6], part: 'torso' }); });
await step(0.05); ok(await arc() === 90, 'tiro da direita em 90°: ' + await arc()); ok(!await inside(PARTS), 'nada se cobre com kills: ' + await inside(PARTS)); await shot('ferido');
await page.evaluate(() => { __game.player.state.yaw = -Math.PI / 2; }); await step(0.03); ok(await arc() === 0, 'virou para o tiro: arco na frente');
await page.evaluate(() => { __game.player.state.yaw = 0; __game.player.state.health = 100; }); await step(1.8);

// Plantar
await page.evaluate(() => { __game.set({ hint: 'plant' }); }); await step(); ok(await text('#promptKey') === 'E' && await text('#promptText') === 'Segure para plantar a C4', 'dica de plantar');
await page.evaluate(() => { __game.hud.settings.keys.use = 'KeyJ'; __game.hud.showScreen('home'); }); await step(); ok(await text('#promptKey') === 'J', 'dica segue a tecla escolhida'); await page.evaluate(() => { __game.hud.settings.keys.use = 'KeyE'; }); await shot('dica');
await page.evaluate(() => __game.set({ action: { kind: 'plant', who: 'player', progress: 0.4 } })); await step(); ok(await seen('#work') && await text('#workTime') === '2,4 s' && !await seen('#prompt'), 'barra: ' + await text('#workTime')); await shot('plantando');
await page.evaluate(() => { const g = __game; g.set({ action: null, hint: null, phase: 'planted' }, { state: 'planted', carrier: null, site: 'A', left: 23.6 }); g.set({}, { position: Object.assign(new g.THREE.Vector3(), g.at(1090, 170)) }); g.bus.emit('planted', { who: 'player', site: 'A' }); });
await step(); ok(!await seen('#work') && await text('#clock') === '0:24' && await text('#phase') === 'C4 plantada' && await text('#bannerTitle') === 'C4 plantada', 'relógio vira o da C4, sem dizer a bomb'); await shot('plantada');
// CT desarma
await page.evaluate(() => { __game.set({ side: 'ct', hint: 'defuse' }, { left: 8.2 }); }); await step(4); ok(await text('#promptText') === 'Segure para desarmar a C4' && !await seen('#c4') && await text('#usSide') === 'CT', 'CT: dica de desarmar, sem saber da C4');
await page.evaluate(() => __game.set({ action: { kind: 'defuse', who: 'player', progress: 0.5 } })); await step(); ok(await text('#workTime') === '4,0 s', 'desarmando'); await shot('desarmando');
// Morto, assistindo
await page.evaluate(() => { const g = __game, l = g.characters.list; g.player.state.alive = false; l[2].health = 64; g.bus.emit('playerDeath', { by: l[6], part: 'head', weapon: 'awp' }); g.bus.emit('kill', { killer: l[6], victim: 'player', weapon: 'awp', head: true }); g.set({ action: null, hint: null, watching: l[2] }); });
await step(); ok(await text('#watchName') === 'Duda' && await text('#watchHp') === '64' && (await text('#watchWhy')).startsWith('Abatido por Toni, AWP') && !await seen('#life') && !await seen('#ammo'), 'assistindo: ' + await text('#watchWhy')); ok(!await inside(PARTS), 'nada se cobre morto: ' + await inside(PARTS)); await shot('assistindo');
await page.evaluate(() => { __game.set({ watching: null }); }); await step(); ok(await text('#watchName') === '', 'logo depois de cair, com aliado vivo, não diz que acabou'); await page.evaluate(() => { __game.characters.list.forEach((c) => { if (c.team === 'ally') c.alive = false; }); }); await step(); ok(await text('#watchName') === 'Nenhum aliado vivo', 'sem aliado vivo');
// Fim de rodada, troca de lado, Tab
await page.evaluate(() => { const g = __game; g.set({ phase: 'over', winner: 'ct', reason: 'defuse', score: { tr: 2, ct: 1 } }, { state: 'defused' }); g.bus.emit('roundEnd', { winner: 'ct', reason: 'defuse', won: true }); }); await step(); ok(await text('#bannerTitle') === 'Rodada vencida' && await text('#bannerSub') === 'A C4 foi desarmada.', 'vitória na rodada'); await shot('rodada-vencida');
await page.evaluate(() => { const g = __game; g.player.state.alive = true; g.characters.list.forEach((c) => { c.alive = true; c.seen = false; }); g.set({ side: 'tr', phase: 'freeze', time: 8, round: 7, canBuy: true }, { state: 'carried', carrier: g.characters.list[1] }); g.bus.emit('sideSwap', { side: 'tr' }); g.bus.emit('roundStart', { round: 7 }); }); await step(); ok((await text('#bannerSub')).startsWith('Troca de lado. Agora você é TR') && await text('#c4Who') === 'Caio' && await text('#killCount') === '0' && !await seen('#watch'), 'troca de lado');
await page.evaluate(() => { __game.characters.list[6].alive = false; __game.input.simulate('score', true); }); await step(0.3); ok(await page.locator('#scoreTables tbody tr').count() === 10 && await text('#scoreAlly tr.me') === 'Você421$ 1.100–' && (await text('#scoreAlly')).includes('bot') && (await text('#scoreEnemy')).includes('oculto') && !(await text('#scoreEnemy')).includes('$') && await page.evaluate(() => __game.overlays.me.kills) === 1, 'placar com os 10'); await shot('placar');
await page.evaluate(() => { __game.set({ phase: 'over' }); }); await step(0.4); ok((await text('#scoreEnemy')).includes('$ 1.500') && !(await text('#scoreEnemy')).includes('oculto'), 'no fim da rodada o dinheiro do inimigo aparece');
await page.evaluate(() => { const g = __game, c = g.characters.list[0]; g.nome = c.name; c.name = '<img src=x onerror=alert(1)>'; c.ping = 42; g.set({ phase: 'freeze', selfName: 'Nando' }); g.fake.state.me.ping = 31; }); await step(0.4); ok(await page.locator('#score img').count() === 0 && (await text('#scoreAlly')).includes('<img src=x') && (await text('#scoreAlly')).includes('42 ms') && (await text('#scoreAlly tr.me')).startsWith('Nando (você)'), 'nome de estranho é só texto, e o ping de gente aparece');
await page.evaluate(() => { const g = __game; g.characters.list[0].name = g.nome; g.characters.list[0].ping = null; g.set({ selfName: '' }); g.input.simulate('score', false); });
// Chat: o que chega é texto, e o que sai leva o texto
await page.evaluate(() => { const g = __game; g.sent = []; g.bus.on('chat', (e) => g.sent.push({ ...e })); g.bus.emit('chatIn', { name: '<b>Ana</b>', text: '<img src=x> bora A', team: true, side: 'tr' }); }); ok(await page.locator('#chatLog img').count() === 0 && await text('#chatLog li:last-child') === '[Equipe] <b>Ana</b>: <img src=x> bora A', 'chat de fora: ' + await text('#chatLog li:last-child'));
await page.evaluate(() => { const g = __game; g.input.simulate('chatAll', true); g.step(0.02); g.input.simulate('chatAll', false); }); await page.fill('#chatText', 'oi'); await page.press('#chatText', 'Enter'); ok(JSON.stringify(await page.evaluate(() => __game.sent)) === '[{"text":"oi","team":false}]', 'chat sai com o texto');
await page.evaluate(() => __game.set({ waiting: 'spectate' })); await step(); ok(await seen('#wait') && await text('#wait') === 'Você entra na próxima rodada', 'entrou no meio: espera'); await page.evaluate(() => __game.set({ waiting: '' })); await step(); ok(!await seen('#wait'), 'aviso some');
await page.evaluate(() => { const g = __game; g.weapons.give('galil'); g.weapons.select('galil'); g.weapons.setScopeToggle(false); g.input.simulate('alt', true); }); await step(1.4); ok(await seen('#lens') && !await seen('#scope') && await page.evaluate(() => document.getElementById('cross').classList.contains('off')), 'luneta leve com retículo próprio'); await shot('luneta'); await page.evaluate(() => { const g = __game; g.weapons.select('awp'); g.weapons.give('awp'); g.weapons.select('awp'); }); await step(1.6); ok(!await seen('#lens') && await seen('#scope'), 'AWP com a forte'); await page.evaluate(() => { const g = __game; g.input.simulate('alt', false); g.weapons.select('m9'); g.weapons.setScopeToggle(true); }); await step(0.5);
// Zoom do minimapa
await page.evaluate(() => { const e = document.getElementById('mapZoom'); for (const v of [0.5, 2]) { e.value = v; e.dispatchEvent(new Event('input')); __game.step(0.05); } }); ok(await text('#mapZoomOut') === '200%' && await page.evaluate(() => __game.hud.settings.mapZoom) === 2, 'zoom do minimapa'); await shot('zoom2');
await page.evaluate(() => { const e = document.getElementById('mapZoom'); e.value = 0.5; e.dispatchEvent(new Event('input')); }); await shot('zoom05'); await page.evaluate(() => { const e = document.getElementById('mapZoom'); e.value = 1; e.dispatchEvent(new Event('input')); });
// Quanto custa por quadro, e se escreve no DOM sem nada mudar
const cost = await page.evaluate(async () => { const g = __game; for (let i = 0; i < 400; i++) g.step(1 / 60); let n = 0; const o = new MutationObserver((l) => { n += l.length; }); o.observe(document.getElementById('hud'), { subtree: true, childList: true, characterData: true, attributes: true }); const t = performance.now(); for (let i = 0; i < 600; i++) g.hud.update(1 / 240, g.weapons.state, g.player.state); const ms = (performance.now() - t) / 600; await new Promise((r) => setTimeout(r)); o.disconnect(); return { ms, n }; });
ok(cost.n === 0 && cost.ms < 0.5, `parado não toca no DOM (${cost.n}), ${cost.ms.toFixed(3)} ms por quadro com o minimapa`);
// Fim de partida
await page.evaluate(() => { const g = __game; g.set({ phase: 'end', score: { tr: 7, ct: 4 }, canBuy: false }); g.bus.emit('matchEnd', { won: true, score: g.fake.state.score }); }); await step(); ok(await seen('#end') && await text('#endTitle') === 'Vitória' && await text('#endScore') === '7 a 4' && await page.locator('#end tbody tr').count() === 10, 'tela de fim'); await shot('fim');
await page.evaluate(() => { const g = __game; g.fake.state.online = true; g.fake.active = false; g.step(0.02); g.fake.active = true; g.step(0.02); }); ok(await seen('#backRoom') && !await seen('#again') && !await seen('#leave'), 'online: só "Voltar para a sala"');
await page.evaluate(() => __game.pause()); ok(!await seen('#restart') && await seen('#exit'), 'online: pausa sem Reiniciar'); await page.evaluate(() => __game.play()); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 9000 });
await page.evaluate(() => { const g = __game; g.fake.state.online = false; g.fake.active = false; g.step(0.02); g.fake.active = true; g.step(0.02); }); ok(await seen('#again') && !await seen('#backRoom'), 'contra bots: jogar de novo');
ok(await page.evaluate(() => { const r = document.getElementById('end').getBoundingClientRect(); return r.top >= 0 && document.getElementById('end').scrollHeight <= document.getElementById('end').clientHeight; }), 'fim cabe na tela');
// Pausa por cima do fim e volta
await page.evaluate(() => __game.pause()); ok(!await seen('#end') && await seen('#pause'), 'pausa esconde o fim'); await shot('pausa');
await page.evaluate(() => __game.play()); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 9000 }); await step(); ok(await seen('#end'), 'fim volta depois da pausa');
await page.evaluate(() => { const g = __game, r = document.getElementById('again').getBoundingClientRect(), c = document.getElementById('cursor').getBoundingClientRect(); g.bus.emit('uiMove', { x: r.x + 40 - c.x, y: r.y + 20 - c.y }); g.fake.active = false; g.bus.emit('uiClick'); }); await step(0.2);
ok(!await seen('#end') && !await seen('#match') && !await seen('#map') && await seen('#life'), 'volta ao treino sem sobra da partida');
ok(!errors.length, 'erros ' + errors.slice(0, 3)); await close();
