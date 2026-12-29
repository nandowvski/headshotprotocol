// [MAPA=paraiso] node tools/net.host.test.mjs : o dono some no meio da partida e o outro assume; o antigo volta como convidado; queda e volta; custo de um 5x5 no computador do dono.
import { open } from './browser.mjs';
const A = await open({ width: 640, height: 360 }), errors = A.errors, url = A.page.url();
const ok = (c, name, extra = '') => { console.log(c ? 'ok   ' : 'FALHA', name, extra); if (!c) process.exitCode = 1; };
const ctx = await A.page.context().browser().newContext({ viewport: { width: 640, height: 360 } }); await A.page.close();
const visit = async (who) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { errors.push(String(e)); console.error('PAGEERROR', who, e.message); }); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) { errors.push(m.text()); console.error('CONSOLE', who, m.text()); } });
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: new URL(`../node_modules/three/${r.request().url().split(/three@[^/]+\//)[1]}`, import.meta.url).pathname, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  await p.route(/net\.rig\.mjs/, async (r) => r.fulfill({ path: new URL('./net.rig.mjs', import.meta.url).pathname, contentType: 'text/javascript' }));
  await p.goto(url); await p.waitForFunction(() => !!window.__game, null, { timeout: 30000 }); return p;
};
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const enter = (page, id, owner, code, size = 1) => page.evaluate(async ({ id, owner, code, size, map }) => {
  const g = __game, T = await import('/src/net/transport.js'), members = size === 1 ? [{ id: 'a', name: 'Ana', side: 'tr' }, { id: 'b', name: 'Bia', side: 'ct' }] : Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `Jogador${i}`, side: i % 2 ? 'ct' : 'tr' }));
  g.net = []; g.bus.on('net', (e) => g.net.push(e.kind)); g.members = members;
  await g.enterOnline({ code, matchNo: 1, map, self: members.find((m) => m.id === id), owner, members, transport: T.createLocal({ code, self: id, host: owner, lag: 0.02 }) });
  g.cost = []; let last = performance.now();
  g.loop = () => { const now = performance.now(); let left = Math.min((now - last) / 1000, 0.5) * (g.fast ?? 1); last = now; while (left > 1e-6) { const dt = Math.min(left, 0.05), t0 = performance.now(); g.step(dt); g.cost.push(performance.now() - t0); left -= dt; } };
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)']))); w.onmessage = () => { if (!g.hang) g.loop(); };
  g.wait = async (fn, s = 20) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > s * 1000) return false; await new Promise((r) => setTimeout(r, 15)); } return true; };
  g.snap = () => { const s = g.online.state; return { phase: s.phase, round: s.round, score: { ...s.score }, money: s.money, me: { ...s.me }, waiting: s.waiting, linked: g.online.linked, hosting: g.online.hosting, foe: g.characters.list[0] && [g.characters.list[0].name, g.characters.list[0].alive], net: g.net.slice(), carrier: s.bomb.carrier?.name ?? s.bomb.carrier, bad: g.online.stats.bad }; };
}, { id, owner, code, size, map: process.env.MAPA });
try {
  let a = await visit('A'); const b = await visit('B');
  await Promise.all([enter(a, 'a', 'a', 'H1'), enter(b, 'b', 'a', 'H1')]);
  await Promise.all([a, b].map((p) => p.evaluate(() => __game.wait(() => __game.online.state.phase === 'live', 40))));
  // o tempo da rodada 1 acaba: ponto do CT
  for (const p of [a, b]) await p.evaluate(() => { __game.fast = 6; });
  await Promise.all([a, b].map((p) => p.evaluate(() => __game.wait(() => __game.online.state.round === 2 && __game.online.state.phase === 'live', 60)))); for (const p of [a, b]) await p.evaluate(() => { __game.fast = 1; });
  await rest(300); const before = await b.evaluate(() => __game.snap()); ok(before.score.tr + before.score.ct === 1 && before.round === 2, 'rodada 2 com placar', JSON.stringify(before.score));
  const up = () => Promise.all([a, b].map((p) => p.evaluate(() => __game.wait(() => __game.online.linked && __game.online.transport.peers.length === 1, 15))));
  // a rede de B cai de verdade dos dois lados por 8 s
  const cut = (on) => Promise.all([a, b].map((p) => p.evaluate((v) => { const t = __game.online.transport; t.real ??= t.arrive; t.arrive = v ? () => {} : t.real; }, on)));
  await cut(true); await rest(8000); const lost = await b.evaluate(() => [__game.net.includes('lost'), document.getElementById('wire').textContent, __game.online.state.waiting]); await cut(false); const again = await up(); await rest(700);
  const c = await b.evaluate(() => __game.snap()), d = await a.evaluate(() => __game.snap()), con = await a.evaluate(() => __game.online.server.connected('b')); ok(again.every(Boolean) && con && lost[0] && c.net.includes('back') && JSON.stringify(c.score) === JSON.stringify(d.score), 'rede de B cai, a tela avisa, volta sozinha e o placar bate', JSON.stringify([lost, c.net, c.score, con]));
  const score = await b.evaluate(() => ({ ...__game.online.state.score, round: __game.online.state.round }));
  // o dono fecha a aba; a sala avisa B que ele é o novo dono
  await a.close({ runBeforeUnload: false }); await b.evaluate(() => __game.wait(() => __game.net.filter((x) => x === 'lost').length > 1, 12)); await b.evaluate(() => __game.online.room({ members: __game.members, owner: 'b' }));
  await rest(800); const h = await b.evaluate(() => __game.snap()); ok(h.hosting && h.linked && h.net.includes('host') && h.score.tr === score.tr && h.score.ct === score.ct, 'B assume com o placar guardado', JSON.stringify(h));
  a = await visit('A2'); await enter(a, 'a', 'b', 'H1'); const inn = await a.evaluate(() => __game.wait(() => __game.online.linked, 15)); await rest(500);
  const e = await a.evaluate(() => __game.snap()), f = await b.evaluate(() => __game.snap()); ok(inn && !e.hosting && JSON.stringify(e.score) === JSON.stringify(f.score) && e.round === f.round, 'o antigo dono volta como convidado, com o mesmo placar', JSON.stringify([e, f]));
  for (const p of [a, b]) await p.evaluate(() => { __game.fast = 6; }); const next = await Promise.all([a, b].map((p) => p.evaluate((r) => __game.wait(() => __game.online.state.round > r && __game.online.state.phase === 'live' && __game.characters.list[0]?.alive && __game.player.state.alive, 90), e.round))); const z = await Promise.all([a, b].map((p) => p.evaluate(() => __game.snap())));
  ok(next.every(Boolean) && JSON.stringify(z[0].score) === JSON.stringify(z[1].score) && z.every((q) => q.bad === 0), 'a partida segue: rodada seguinte com os dois vivos', JSON.stringify(z.map((q) => [q.round, q.score, q.carrier])));
  await a.close(); await b.close();
  // 5x5: uma página é o dono; outra finge ser os outros nove
  const o = await visit('dono'), x = await visit('nove'); await enter(o, 'p0', 'p0', 'H5', 5);
  await x.evaluate(async () => {
    const T = await import('/src/net/transport.js'), R = await import('/tools/net.rig.mjs'), W = Array.from({ length: 9 }, (_, i) => { const t = T.createLocal({ code: 'H5', self: `p${i + 1}`, host: 'p0' }), q = { t, rd: 0, play: R.fakePlayer(i + 1, 30), hits: 0 }; t.on('message', (_, m) => { if (m.k === 'round') q.rd = m.rd ?? m.r ?? q.rd; if (m.k === 's' && Number.isInteger(m.rd)) q.rd = m.rd; }); t.send('p0', { k: 'hi', s: `s${i}` }); return q; });
    let last = performance.now(); const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)']))); w.onmessage = () => { const n = performance.now(), dt = Math.min((n - last) / 1000, 0.1); last = n; for (const q of W) { const p = q.play(dt, q.rd); if (p) q.t.send('p0', p, true); q.t.tick(dt); } };
  });
  await o.evaluate(() => __game.wait(() => __game.online.state.phase === 'live' && __game.characters.list.length === 9, 40)); await rest(1000);
  const cost = await o.evaluate(async () => {
    const g = __game, sum = (l) => { const s = l.slice().sort((p, q) => p - q); return [s[s.length >> 1], s[Math.floor(s.length * 0.99)]].map((v) => +v.toFixed(2)); }, spot = g.characters.list.map((c) => c.position.x);
    g.cost = []; await new Promise((r) => setTimeout(r, 6000)); const net = sum(g.cost), moved = g.characters.list.filter((c, i) => Math.abs(c.position.x - spot[i]) > 0.05).length, phase = g.online.state.phase, bad = g.online.stats.bad;
    g.hang = true; g.exit(); // o mesmo quadro contra 9 bots, sem as telas
    g.match.start('tr'); const one = (dt) => { g.player.update(dt); g.bots.update(dt); g.characters.update(dt); g.weapons.update(dt); g.grenades.update(dt); g.drops.update(dt); g.match.update(dt); g.view.update(dt); g.effects.update(dt); g.camera.updateMatrixWorld(); g.audio.update(dt); g.hud.update(dt, g.weapons.state, g.player.state); };
    while (g.match.state.phase === 'freeze') one(1 / 60); const list = []; for (let i = 0; i < 360; i++) { const t0 = performance.now(); one(1 / 60); list.push(performance.now() - t0); }
    return { net, moved, phase, bad, bots: sum(list) };
  });
  ok(cost.moved === 9 && cost.bad === 0, '5x5 no computador do dono: os 9 se mexem', `quadro online ${cost.net[0]} ms (1% pior ${cost.net[1]}); contra 9 bots ${cost.bots[0]} ms (1% pior ${cost.bots[1]}); fase ${cost.phase}`); ok(cost.net[0] < 4, 'cabe no quadro');
} catch (e) { process.exitCode = 1; console.log('FALHA', e.stack); } finally { await A.close(); }
if (errors.length) { console.log('FALHA erros no console', errors.slice(0, 5)); process.exitCode = 1; }
console.log(process.exitCode ? 'COM FALHAS' : 'TUDO OK'); process.exit();
