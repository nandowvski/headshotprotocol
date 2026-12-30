// node tools/kills.test.mjs [fotos]: som de kill só para quem matou, collateral shot e bonequinhos do dano (Destruição com bots e Battle Royale).
import { open } from './browser.mjs';
const SHOTS = process.argv.includes('fotos'), { page, errors, close } = await open({ width: 1366, height: 768 });
let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
await page.waitForFunction(() => window.__game);
await page.evaluate(() => {
  const g = __game, V = g.THREE.Vector3; g.input.capture = async () => true; g.input.release = () => {};
  window.voz = []; g.bus.on('voice', (e) => voz.push(e.name)); window.said = () => voz.splice(0).join(' ');
  window.go = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); };
  /** Direção com d metros livres. */
  window.clearWay = (d) => { const p = g.player.state, o = new V(p.position.x, p.position.y + 1.3, p.position.z), out = { point: new V(), normal: new V() }; for (let i = 0; i < 72; i++) { const a = i * Math.PI / 36; if (!g.world.raycast(o, new V(-Math.sin(a), 0, -Math.cos(a)), d + 1, out)) { p.yaw = a; return true; } } return false; };
  /** Fila de inimigos na frente; um tiro só de AWP na altura do peito. */
  window.line = (list) => { const p = g.player.state; list.forEach((c, i) => { const d = 5 + i * 2.2; c.position.set(p.position.x - Math.sin(p.yaw) * d, p.position.y, p.position.z - Math.cos(p.yaw) * d); c.velocity.set(0, 0, 0); c.yaw = p.yaw; c.drive.crouch = false; }); /* de costas: de frente os braços tapam o peito */ g.characters.update(0); const e = g.camera.position.y - p.position.y; p.pitch = -Math.atan2(e - 1.02, 6); };
  window.fire = () => { const dado = Math.random; Math.random = () => 0; g.input.simulate('fire', true); g.step(1 / 60); g.input.simulate('fire', false); Math.random = dado; }; // sem espalhar
});
try {
  await page.evaluate(async () => { const g = __game; await g.play('destruicao', 'tr', 'fabrica'); let n = 0; while (g.match.state.phase !== 'live' && n++ < 3000) g.step(1 / 60); g.bots.update = () => {}; for (const c of g.characters.list) { c.move.x = c.move.z = 0; c.move.gait = 'idle'; } go(0.1); });
  let r = await page.evaluate(() => { const g = __game, foes = g.characters.list.filter((c) => c.team === 'enemy'), pal = g.characters.list.find((c) => c.team === 'ally'), D = new g.THREE.Vector3(1, 0, 0), hurt = (v, n, part, by) => g.characters.damage(v, n, { part, by, weapon: 'ak47', direction: D, point: v.position.clone(), distance: 5 });
    said(); hurt(foes[4], 200, 'head', pal); go(0.1); const mate = said(), skulls = document.querySelectorAll('#skulls > *').length;
    const free = clearWay(12); g.weapons.give('awp'); g.weapons.select('awp'); foes[0].position.y -= 50; line([foes[0], foes[1]]); go(2); for (const c of g.characters.list) if (c.team === 'ally') c.position.y += 30; /* fora da linha de tiro */ line([foes[0], foes[1]]); g.step(1 / 60); line([foes[0], foes[1]]); fire(); go(0.1); const both = said(), dead = [foes[0].alive, foes[1].alive];
    g.player.damage(30, { by: foes[2], part: 'leg', weapon: 'm4', direction: D }); g.player.damage(25, { by: foes[2], part: 'arm', weapon: 'm4', direction: D }); hurt(foes[2], 20, 'arm', 'player'); hurt(foes[2], 100, 'head', 'player'); go(0.1); const one = said();
    hurt(foes[3], 200, 'torso', pal); go(0.2); const box = document.querySelector('#dano'), q = (s) => box.querySelectorAll(s).length;
    return { free, mate, skulls, both, dead, one, on: box.classList.contains('on'), green: q('.dado .tiro'), red: q('.levado .tiro') }; });
  ok(r.mate === '' && r.skulls === 0, 'Destruição: headshot do amigo não fala nada para mim', r.mate); ok(r.free && !r.dead[0] && !r.dead[1] && r.both === 'colateral', 'AWP mata dois com a mesma bala: collateral shot', JSON.stringify(r)); ok(r.one === 'headshot', 'a minha kill fala', r.one);
  ok(r.on && r.green === 4 && r.red === 2, 'bonequinhos: 4 marcas verdes e 2 vermelhas', `${r.green} ${r.red}`);
  await page.evaluate(() => { let n = 0; while (n++ < 90) __game.step(1 / 60); __game.render(); }); if (SHOTS) { await page.waitForTimeout(200); await page.screenshot({ path: '/tmp/kills-boneco.png' }); }
  r = await page.evaluate(() => { const g = __game, on = () => document.querySelector('#dano').classList.contains('on'); let n = 0; while (g.match.state.phase === 'over' && n++ < 900) g.step(1 / 60); const a = on(); go(9.5); const b = on(); go(1); return [g.match.state.phase, a, b, on()]; });
  ok(r[1] && r[2] && !r[3], 'o quadro fica 10 s da rodada nova e some', r.join(' '));

  // ---------- Battle Royale em dupla ----------
  const start = () => page.evaluate(async () => { const g = __game; g.pause(); g.exit(); await g.play('royale', 'mini:dupla'); const press = (k) => { g.input.simulate(k, true); g.step(1 / 60); g.input.simulate(k, false); g.step(1 / 60); }; press('inspect'); let c = 0; while (g.royale.warming && c++ < 3000) g.step(1 / 60); go(1); press('inspect'); c = 0; while (g.royale.mine && c++ < 5000) { g.royale.server.actors.get('eu').shield = 9; g.step(1 / 60); }
    const s = g.royale.server, me = s.actors.get('eu'); g.royale.bots.update = () => {}; me.shield = 0; const q = g.world.info.regions.find((x) => x.id === 'fazenda'), x = q.x + 4, z = q.z - 18; g.player.state.position.set(x, g.world.groundAt(x, z) + 0.02, z); go(0.3);
    g.S = s; g.me = me; g.pal = s.list.find((p) => p !== me && p.team === me.team); g.pal.state = 'play'; g.pal.shield = 0; const teams = [...new Set(s.list.filter((p) => p.team !== me.team).map((p) => p.team))].map((t) => s.list.filter((p) => p.team === t)).filter((t) => t.length === 2); for (const p of s.list) if (p !== me) { p.state = 'play'; p.shield = 0; p.hp = 100; p.device = 0; p.vest = null; p.helmet = ''; const c = g.characters.list.find((k) => k.id === p.id); c.idle = null; c.alive = true; c.health = 100; } g.teams = teams; g.hitBy = (a, b) => s.handle(a.id, { type: 'hit', to: b.id, weapon: 'awp', part: 'torso', amount: 200 }); return teams.length; });
  await start();
  r = await page.evaluate(() => { const g = __game, [[a, b], [c, d], [e, f]] = g.teams; const body = (p) => g.characters.list.find((k) => k.id === p.id); said(); g.S.handle('eu', { type: 'hit', to: a.id, weapon: 'awp', part: 'torso', amount: 200 }); go(1); const knock = said(), st = a.state, k0 = g.me.kills;
    g.hitBy(g.pal, b); a.left = 0.01; go(0.3); const wipe = said(), got = g.me.kills - k0; g.hitBy(g.pal, c); g.hitBy(g.pal, d); go(0.2); const mate = said(); return { knock, st, wipe, got, mate, e: e?.state }; });
  ok(r.st === 'down' && r.got === 1 && r.wipe === '' && r.mate === '', 'Battle Royale: o amigo acaba com a equipe que eu derrubei e nada toca para mim', JSON.stringify(r));
  r = await page.evaluate(() => { const g = __game, [e, f] = g.teams[2], body = (p) => g.characters.list.find((k) => k.id === p.id); said(); for (const p of [e, f]) p.hp = 100; const u = body(e), v = body(f); const free = clearWay(12); f.device = 0; g.weapons.give('awp', { mag: 5, reserve: 5 }); g.weapons.select('awp'); const put = () => { line([u, v]); for (const p of [e, f]) { p.pos.copy?.(body(p).position); p.state = 'play'; p.shield = 0; p.hp = 50; } }; for (let i = 0; i < 130; i++) { put(); g.step(1 / 60); } put(); const st0 = [e.state, f.state]; fire(); const st = [e.state, f.state]; go(0.1); return { free, st0, st, voz: said(), arma: g.weapons.state.id, mag: g.weapons.state.mag, acao: g.weapons.state.action, vida: [e.hp, f.hp] }; });
  ok(r.free && r.st.every((x) => x !== 'play'), 'Battle Royale: a bala da AWP vara quem caiu e pega o de trás', JSON.stringify(r));
  await start(); r = await page.evaluate(() => { const g = __game, [a, b] = g.teams[0]; said(); g.hitBy(g.pal, a); go(0.1); const x = said(); b.device = 0; g.hitBy(g.me, b); go(0.1); return [x, said()]; });
  ok(r[0] === '' && r[1] === 'first', 'partida nova: a contagem começa do zero', r.join('|'));
} catch (x) { ok(false, x.message); }
ok(!errors.length, 'sem erros', errors.join(' | ').slice(0, 300)); await close(); process.exit(fail ? 1 : 0);
