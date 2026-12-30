// node tools/nomes.test.mjs [fotos]: nome do inimigo na mira, nome dos aliados, cantos vermelhos, mira estática e resumo do dano, nos três modos.
import { open } from './browser.mjs';
const SHOTS = process.argv.includes('fotos'), { page, errors, close } = await open({ width: 1366, height: 768 });
let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
const snap = async (n) => { if (!SHOTS) return; await page.evaluate(() => __game.render()); await page.waitForTimeout(200); await page.screenshot({ path: `/tmp/nomes-${n}.png` }); };
await page.waitForFunction(() => window.__game);
await page.evaluate(() => {
  const g = __game, V = g.THREE.Vector3; g.input.capture = async () => true; g.input.release = () => {};
  window.go = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); };
  window.aimed = () => (document.querySelector('#aimName').classList.contains('on') ? document.querySelector('#aimName').textContent : '');
  window.tags = () => [...document.querySelectorAll('#allyNames span')].filter((e) => !e.hidden).map((e) => e.textContent);
  /** Põe o corpo c a d metros do jogador, na direção em que ele olha, e mira no peito. */
  window.face = (c, d) => { const p = g.player.state, x = p.position.x - Math.sin(p.yaw) * d, z = p.position.z - Math.cos(p.yaw) * d; c.position.set(x, p.position.y, z); c.velocity.set(0, 0, 0); g.characters.update(0); const e = g.camera.position; p.pitch = Math.atan2(p.position.y + 1.2 - e.y, d); };
  /** Direção livre em volta do jogador. */
  window.open_ = (d) => { const p = g.player.state, o = new V(p.position.x, p.position.y + 1.2, p.position.z), out = { point: new V(), normal: new V() }; for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24, v = new V(-Math.sin(a), 0, -Math.cos(a)); if (!g.world.raycast(o, v, d + 1, out)) { p.yaw = a; return true; } } return false; };
});
try {
  // ---------- Treino ----------
  await page.evaluate(async () => { await __game.play('treino'); go(0.5); });
  let r = await page.evaluate(() => { const g = __game, foe = g.characters.list.find((c) => c.team === 'enemy' && !c.route), pal = g.characters.list.find((c) => c.team === 'ally'); const free = open_(8); face(foe, 7); go(0.1); const on = aimed(); const p = g.player.state; p.yaw += 0.6; go(0.4); const off = aimed(); p.yaw -= 0.6; face(pal, 7); foe.position.x += 30; go(0.1); return { free, on, foe: foe.name, off, ally: aimed(), tags: tags(), pal: pal.name }; });
  ok(r.free && r.on === r.foe, 'treino: nome do inimigo com a mira em cima', r.on); ok(r.off === '', 'tirou a mira: some'); ok(r.ally === '' && r.tags.includes(r.pal), 'aliado: nome na cabeça, não na mira', r.tags.join());
  r = await page.evaluate(() => { const g = __game, foe = g.characters.list.find((c) => c.team === 'enemy' && !c.route); face(foe, 7); go(0.1); const a = aimed(), ray = g.world.raycast; g.world.raycast = (o, d, m, out, clear) => { if (clear && m < 20 && m > 5) { out.distance = 3; return true; } return ray(o, d, m, out, clear); }; go(0.4); const b = aimed(); g.world.raycast = ray; face(foe, 7); go(0.1); return [a, b, aimed()]; });
  ok(r[0] && !r[1] && r[2], 'parede no meio esconde o nome do inimigo', r.join('|'));
  r = await page.evaluate(() => { const g = __game, gap = () => document.querySelector('#cross').style.getPropertyValue('--gap'), set = (v) => document.querySelector(`input[name=crossMove][value=${v}]`).click(); g.weapons.select('ak47'); go(1.2); const run = () => { g.input.simulate('forward', true); go(0.6); const v = gap(); g.input.simulate('forward', false); go(0.6); return [gap(), v]; }; set('abre'); const a = run(); set('fixa'); const b = run(); const saved = JSON.parse(localStorage.getItem('headshot-protocol-settings')).crossMove; set('abre'); return { a, b, saved }; });
  ok(parseInt(r.a[1]) > parseInt(r.a[0]) + 3, 'mira que abre: cresce correndo', r.a.join(' → ')); ok(r.b[0] === r.b[1] && r.saved === 'fixa', 'mira estática: não muda, e fica salva', r.b.join(' → '));
  r = await page.evaluate(() => { const g = __game, o = () => Number(document.querySelector('#lowLife').style.opacity || 0), at = (h) => { g.player.state.health = h; go(0.05); return o(); }; const v = [100, 36, 35, 10].map(at); g.player.state.health = 100; go(0.05); return [...v, o()]; });
  ok(r[0] === 0 && r[1] === 0 && r[2] > 0 && r[3] > r[2] && r[4] === 0, 'cantos vermelhos só com pouca vida', r.join(' '));
  // ---------- Destruição ----------
  await page.evaluate(async () => { const g = __game; g.pause(); g.exit(); await g.play('destruicao', 'tr', 'fabrica'); let n = 0; while (g.match.state.phase !== 'live' && n++ < 3000) g.step(1 / 60); g.bots.update = () => {}; go(0.1); });
  await page.evaluate(() => { const g = __game; for (const c of g.characters.list) { c.move.x = c.move.z = 0; c.move.gait = 'idle'; } g.foes = g.characters.list.filter((c) => c.team === 'enemy'); open_(9); face(g.foes[0], 8); g.player.state.health = 22; go(0.1); });
  r = await page.evaluate(() => ({ n: aimed(), foe: __game.foes[0].name, tags: tags().length })); ok(r.n === r.foe, 'Destruição: nome na mira', r.n); await snap('mira');
  r = await page.evaluate(() => { const g = __game, [a, b, c] = g.foes, D = new g.THREE.Vector3(1, 0, 0), hurt = (who, n, part, weapon = 'ak47', by = 'player') => g.characters.damage(who, n, { part, weapon, by, direction: D, point: who.position.clone(), distance: 5 });
    g.player.state.health = 100; hurt(a, 30, 'torso'); hurt(a, 30, 'torso'); hurt(a, 100, 'head'); hurt(b, 17, 'leg'); hurt(c, 50, 'torso', 'ak47', g.characters.list[0]); const before = document.querySelector('#dano').classList.contains('on');
    g.player.damage(40, { by: b, part: 'arm', weapon: 'm4', direction: D }); g.player.damage(90, { by: c, part: 'head', weapon: 'm4', direction: D });
    for (const f of g.foes) if (f.alive) hurt(f, 200, 'torso', 'ak47', g.characters.list[0]); go(0.2); return { before, on: document.querySelector('#dano').classList.contains('on'), phase: g.match.state.phase, text: [...document.querySelectorAll('#dano h4,#dano p')].map((e) => [...e.children].map((q) => q.textContent).join('/')), a: a.name, b: b.name, c: c.name }; });
  ok(!r.before && r.on && r.phase === 'over', 'resumo do dano só aparece no fim da rodada'); ok(r.text.join('|') === `Dano causado/117|${r.a}/tronco x2, cabeça/100|${r.b}/perna/17|Dano recebido/100|${r.c}/cabeça/60|${r.b}/braço/40`, 'quem, onde e quanto, sem contar além da vida', r.text.join(' | '));
  await page.evaluate(() => { let n = 0; while (__game.killcam.on || n < 200) { __game.step(1 / 60); if (n++ > 280) break; } }); await snap('resumo');
  r = await page.evaluate(() => { const g = __game; let n = 0; while (g.match.state.phase === 'over' && n++ < 600) g.step(1 / 60); go(10.2); return document.querySelector('#dano').classList.contains('on'); }); ok(!r, '10 s depois da rodada nova: resumo some');
  // ---------- Battle Royale ----------
  await page.evaluate(async () => { const g = __game; g.pause(); g.exit(); await g.play('royale', 'mini:dupla'); g.press = (k) => { g.input.simulate(k, true); g.step(1 / 60); g.input.simulate(k, false); g.step(1 / 60); }; g.press('inspect'); let c = 0; while (g.royale.warming && c++ < 3000) g.step(1 / 60); go(1); g.press('inspect'); c = 0; while (g.royale.mine && c++ < 5000) { g.royale.server.actors.get('eu').shield = 9; g.step(1 / 60); } });
  r = await page.evaluate(() => { const g = __game, s = g.royale.server, me = s.actors.get('eu'), p = g.player.state, q = g.world.info.regions.find((x) => x.id === 'fazenda'), x = q.x + 4, z = q.z - 18; g.royale.bots.update = () => {}; p.position.set(x, g.world.groundAt(x, z) + 0.02, z); me.shield = 0; go(0.3); const foe = g.characters.list.find((c) => c.team === 'enemy' && s.actors.get(c.id).state !== 'out'), f = s.actors.get(foe.id); f.state = 'play'; f.shield = 0; foe.idle = null; foe.alive = true; foe.rig.root.visible = true; open_(7); face(foe, 6); g.step(1 / 60); face(foe, 6); g.step(1 / 60); let got = ''; for (let i = 0; i < 12 && !got; i++) { face(foe, 6); g.step(1 / 60); got = aimed(); } 
    const kill = (a, b) => s.handle(a, { type: 'hit', to: b, weapon: 'awp', part: 'head', amount: 200 }); f.helmet = ''; me.helmet = ''; me.hp = 100; kill('eu', foe.id); const down = f.state; kill(foe.id, 'eu'); return { got, foe: foe.name, down, hp: me.hp, mark: document.querySelectorAll('#brMarks .aliado').length, tags: tags().length }; });
  ok(r.got === r.foe, 'Battle Royale: nome na mira', r.got); ok(r.down !== 'play' && r.hp === 100, 'Battle Royale: quem caiu primeiro não mata de volta', `${r.down} ${r.hp}`); ok(!r.tags, 'Battle Royale: o nome do aliado é o que já existia, sem repetir');
} catch (x) { ok(false, x.message); }
ok(!errors.length, 'sem erros', errors.join(' | ').slice(0, 300)); await close(); process.exit(fail ? 1 : 0);
