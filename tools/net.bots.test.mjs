// [MAPA=paraiso] node tools/net.bots.test.mjs [amigos|sozinho] : sala completada com bots. Duas pessoas no mesmo time contra bots; as duas telas têm de concordar, e o dono pode sair no meio.
import { open } from './browser.mjs';
const A = await open({ width: 640, height: 360 }), errors = A.errors, url = A.page.url();
const ok = (c, name, extra = '') => { console.log(c ? 'ok   ' : 'FALHA', name, extra); if (!c) process.exitCode = 1; };
const PART = process.argv[2];
const ctx = await A.page.context().browser().newContext({ viewport: { width: 640, height: 360 } }); await A.page.close();
const visit = async (who) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { errors.push(String(e)); console.error('PAGEERROR', who, e.stack); }); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) { errors.push(m.text()); console.error('CONSOLE', who, m.text()); } else if (/Rede:/.test(m.text())) { errors.push(m.text()); console.log(who, m.text()); } });
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: new URL(`../node_modules/three/${r.request().url().split(/three@[^/]+\//)[1]}`, import.meta.url).pathname, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  await p.goto(url); await p.waitForFunction(() => !!window.__game, null, { timeout: 30000 }); return p;
};
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const enter = (page, id, owner, members, level = 'medio') => page.evaluate(async ({ id, owner, members, level, map }) => {
  const g = __game, T = await import('/src/net/transport.js');
  g.n = {}; g.ends = []; for (const e of ['kill', 'planted', 'defused', 'bombExplode', 'botShot', 'playerHurt', 'bombPick', 'roundEnd', 'botReload']) g.bus.on(e, (d) => { g.n[e] = (g.n[e] ?? 0) + 1; if (e === 'roundEnd') g.ends.push(`${d.winner} ${d.reason}`); });
  await g.enterOnline({ code: 'BB', matchNo: 1, map, opts: { bots: level }, self: members.find((m) => m.id === id), owner, members, transport: T.createLocal({ code: 'BB', self: id, host: owner, lag: 0.02 }) });
  g.cost = []; let last = performance.now();
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)']))); w.onmessage = () => { const now = performance.now(); let left = Math.min((now - last) / 1000, 0.2) * (g.fast ?? 1); last = now; while (left > 1e-6) { const dt = Math.min(left, 0.05), t0 = performance.now(); g.step(dt); g.cost.push(performance.now() - t0); left -= dt; } };
  g.wait = async (fn, s = 20) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > s * 1000) return false; await new Promise((r) => setTimeout(r, 15)); } return true; };
  g.snap = () => { const s = g.online.state; return { phase: s.phase, round: s.round, score: { ...s.score }, team: g.characters.list.filter((c) => c.team === 'ally' && c.alive).length, foes: g.characters.list.filter((c) => c.team === 'enemy' && c.alive).length, bots: g.characters.list.filter((c) => c.bot && c.alive).length, kills: Object.fromEntries(g.characters.list.map((c) => [c.name, [c.kills, c.deaths]])), at: Object.fromEntries(g.characters.list.filter((c) => c.alive).map((c) => [c.name, c.position.toArray()])), guns: [...new Set(g.characters.list.map((c) => c.weapon))], me: { ...s.me }, waiting: s.waiting, hosting: g.online.hosting, n: g.n, ends: g.ends, bad: g.online.stats.bad }; };
}, { id, owner, members, level, map: process.env.MAPA });
const fast = (list, k) => Promise.all(list.map((p) => p.evaluate((v) => { __game.fast = v; }, k)));
try {
  if (PART !== 'sozinho') {
  const two = [{ id: 'a', name: 'Ana', side: 'tr' }, { id: 'b', name: 'Bia', side: 'tr' }];
  const a = await visit('A'), b = await visit('B'); await Promise.all([enter(a, 'a', 'a', two), enter(b, 'b', 'a', two)]);
  await Promise.all([a, b].map((p) => p.evaluate(() => __game.wait(() => __game.online.linked && __game.characters.list.length === 9, 20))));
  let [x, y] = await Promise.all([a, b].map((p) => p.evaluate(() => __game.snap())));
  ok(x.team === 4 && x.foes === 5 && x.bots === 8 && y.team === 4 && y.foes === 5 && y.bots === 8, 'dois amigos no TR: 3 bots com eles e 5 contra, nas duas telas', JSON.stringify([x.team, x.foes, x.bots, y.team, y.foes, y.bots]));
  await fast([a, b], 3); await Promise.all([a, b].map((p) => p.evaluate(() => __game.wait(() => __game.online.state.phase === 'live', 40)))); await fast([a, b], 1); await rest(5000);
  [x, y] = await Promise.all([a, b].map((p) => p.evaluate(() => __game.snap())));
  const gaps = Object.keys(x.at).filter((k) => y.at[k]).map((k) => Math.hypot(...x.at[k].map((v, i) => v - y.at[k][i]))); ok(gaps.length > 5 && Math.max(...gaps) < 1.6, 'cada bot está no mesmo lugar nas duas telas', `pior ${Math.max(...gaps).toFixed(2)} m`);
  const cost = await a.evaluate(async () => { const g = __game; g.cost = []; await new Promise((r) => setTimeout(r, 4000)); const s = g.cost.sort((p, q) => p - q); return [s[s.length >> 1], s[Math.floor(s.length * 0.99)]].map((v) => +v.toFixed(2)); }); ok(cost[0] < 4, 'cabe no quadro do dono', cost.join(' / '));
  // três rodadas aceleradas: os bots se matam, plantam, e o placar anda igual
  await fast([a, b], 10); const go = await Promise.all([a, b].map((p) => p.evaluate(() => __game.wait(() => __game.online.state.round >= 5 && __game.online.state.phase === 'live', 220)))); await fast([a, b], 1); await rest(700);
  [x, y] = await Promise.all([a, b].map((p) => p.evaluate(() => __game.snap())));
  ok(go.every(Boolean) && x.score.tr + x.score.ct === 4 && JSON.stringify([x.score, x.kills['Lobo']]) === JSON.stringify([y.score, y.kills['Lobo']]), 'quatro rodadas inteiras, placar igual', JSON.stringify([x.score, x.ends, x.n, y.n]));
  ok(x.n.kill > 8 && y.n.kill > 8 && x.n.botShot > 50 && y.n.botShot > 50 && x.bad === 0 && y.bad === 0, 'bots atiram e matam nas duas telas', JSON.stringify(x.kills)); ok(x.guns.some((g) => !['glock', 'usp', 'r9', 'p250', 'fiveseven', 'deagle', 'python'].includes(g)) && x.guns.slice().sort().join() === y.guns.slice().sort().join(), 'compram armas, e as duas telas veem as mesmas', x.guns.join());
  // o dono fecha a aba: a outra pessoa assume com os bots
  const score = JSON.stringify(y.score); await a.close(); await b.evaluate(() => __game.wait(() => !__game.online.linked, 12)); await b.evaluate(() => __game.online.room({ members: [{ id: 'b', name: 'Bia', side: 'tr' }], owner: 'b' })); await rest(1500);
  y = await b.evaluate(() => __game.snap()); ok(y.hosting && JSON.stringify(y.score) === score && y.bots === 8, 'dono sai: o amigo assume com o placar e os bots', JSON.stringify([y.score, y.team, y.foes, y.bots]));
  await fast([b], 10); await b.evaluate((r) => __game.wait(() => __game.online.state.round > r && __game.online.state.phase === 'freeze', 90), y.round); await fast([b], 1); y = await b.evaluate(() => __game.snap()); ok(y.team === 4 && y.foes === 5 && y.bots === 9, 'na rodada seguinte outro bot entra no lugar de quem saiu', JSON.stringify([y.team, y.foes, y.bots]));
  // entra gente nova no CT no meio: assiste, e na próxima rodada um bot sai
  const three = [{ id: 'b', name: 'Bia', side: 'tr' }, { id: 'c', name: 'Caio', side: 'ct' }]; await b.evaluate((m) => __game.online.room({ members: m, owner: 'b' }), three);
  const c = await visit('C'); await enter(c, 'c', 'b', three); await c.evaluate(() => __game.wait(() => __game.online.linked, 15)); await fast([b, c], 10); const r = await b.evaluate(() => __game.online.state.round);
  await Promise.all([b, c].map((p) => p.evaluate((n) => __game.wait(() => __game.online.state.round > n && __game.online.state.phase === 'freeze' && __game.player.state.alive, 90), r))); await fast([b, c], 1); await rest(600);
  [x, y] = await Promise.all([b, c].map((p) => p.evaluate(() => __game.snap()))); ok(x.team === 4 && x.foes === 5 && x.bots === 8 && y.team === 4 && y.foes === 5 && y.bots === 8, 'quem entrou no meio joga no lugar de um bot', JSON.stringify([x.team, x.foes, x.bots, y.team, y.foes, y.bots]));
  await fast([b, c], 10); const more = await Promise.all([b, c].map((p) => p.evaluate((n) => __game.wait(() => __game.online.state.round > n + 2 || __game.online.state.phase === 'end', 150), r))); [x, y] = await Promise.all([b, c].map((p) => p.evaluate(() => __game.snap()))); ok(more.every(Boolean) && x.bad === 0 && y.bad === 0, 'a partida segue', JSON.stringify([x.score, x.ends]));
  }
  if (PART !== 'amigos') { // sozinho na sala: as rodadas acabam de jeitos diferentes; e depois a partida contra bots de sempre continua funcionando
  const d = await visit('D'); await enter(d, 'd', 'd', [{ id: 'd', name: 'Davi', side: 'ct' }], 'tryhard'); await fast([d], 10); const solo = await d.evaluate(() => __game.wait(() => __game.online.state.round === 7 || __game.online.state.phase === 'end', 150)); const s = await d.evaluate(() => ({ ...__game.snap(), level: __game.netBots.CONFIG.headChance }));
  ok(solo && s.level === 0.42 && s.n.planted > 0 && new Set(s.ends).size > 1, 'sozinho com 9 bots, na dificuldade escolhida; plantam e disputam', JSON.stringify([s.score, s.ends, s.n]));
  const off = await d.evaluate(() => { const g = __game; g.fast = 0; g.exit(); g.bots.setLevel('medio'); g.match.start('tr'); const before = g.n.botShot; for (let i = 0; i < 3000; i++) { const dt = 1 / 30; g.player.update(dt); g.bots.update(dt); g.characters.update(dt); g.weapons.update(dt); g.grenades.update(dt); g.drops.update(dt); g.match.update(dt); } return [g.match.state.phase, g.match.state.round, g.n.botShot - before, g.characters.list.some((c) => c.crew || c.held || c.net)]; }); ok(off[2] > 0 && !off[3], 'Destruição sem internet segue igual', String(off));
  }
} catch (e) { process.exitCode = 1; console.log('FALHA', e.stack); } finally { await A.close(); }
if (errors.length) { console.log('FALHA erros no console', errors.slice(0, 5)); process.exitCode = 1; }
console.log(process.exitCode ? 'COM FALHAS' : 'TUDO OK'); process.exit();
