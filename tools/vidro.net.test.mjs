// node tools/vidro.net.test.mjs: duas páginas numa partida online no Paraíso; um atira na janela do meio e o vidro quebra para os dois. Depois, o mesmo na ilha.
import { open } from './browser.mjs';
const A = await open({ width: 640, height: 360 }), errors = A.errors; let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
const ctx = await A.page.context().browser().newContext({ viewport: { width: 640, height: 360 } }), url = A.page.url(); await A.page.close();
const visit = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => { errors.push(String(e)); console.error('PAGEERROR', e.message); });
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: new URL(`../node_modules/three/${r.request().url().split(/three@[^/]+\//)[1]}`, import.meta.url).pathname, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  await p.goto(url); await p.waitForFunction(() => !!window.__game); return p; };
const pages = { a: await visit(), b: await visit() };
const start = async (id, map, code) => pages[id].evaluate(async ({ id, map, code }) => {
  const g = __game, T = await import('/src/net/transport.js'), members = [{ id: 'a', name: 'Ana', side: 'tr', squad: 1 }, { id: 'b', name: 'Bia', side: 'ct', squad: 1 }]; localStorage.setItem('headshot-protocol-br-dicas', '1');
  g.input.capture = async () => true; g.input.release = () => {}; if (!g.heard) { g.heard = []; g.bus.on('glassBreak', (e) => g.heard.push({ id: e.id, quiet: e.quiet, remote: e.remote })); }
  await g.enterOnline({ code, matchNo: 1, map, self: members.find((m) => m.id === id), owner: 'a', members, opts: map === 'ilha' ? { size: 'mini', team: 'dupla' } : {}, transport: T.createLocal({ code, self: id, host: 'a', lag: 0.03, jitter: 0.01, loss: 0 }) });
  if (!g.worker) { let last = performance.now(); const w = g.worker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)']))); w.onmessage = () => { const n = performance.now(); let l = Math.min((n - last) / 1000, 0.5); last = n; while (l > 1e-6) { const d = Math.min(l, 0.05); g.step(d); l -= d; } }; }
  g.wait = async (fn, s = 20) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > s * 1000) return false; await new Promise((r) => setTimeout(r, 20)); } return true; };
}, { id, map, code });
try {
  await start('a', 'paraiso', 'V1'); await start('b', 'paraiso', 'V1');
  for (const id of ['a', 'b']) ok(await pages[id].evaluate(() => __game.wait(() => __game.online.linked && __game.world.name === 'paraiso' && __game.online.state.round > 0, 40)), `${id} entrou no Paraíso`);
  await pages.a.evaluate(() => { __game.wait(() => __game.online.server.person('b')?.in, 20); });
  // o convidado quebra; o dono vê
  await pages.b.evaluate(() => { const g = __game; g.world.smashLine(new g.THREE.Vector3(-14, 6.3, -6.1), new g.THREE.Vector3(1, 0, 0), 5); });
  ok(await pages.a.evaluate(() => __game.wait(() => __game.world.broken.has(0), 5)), 'convidado quebrou: o dono vê quebrado'); console.log(await pages.a.evaluate(() => __game.heard), await pages.b.evaluate(() => __game.heard));
  ok((await pages.a.evaluate(() => __game.heard)).filter((e) => !e.quiet).length === 1 && (await pages.b.evaluate(() => __game.heard)).length === 1, 'com cacos e som, uma vez em cada tela');
    await start('b', 'treino', 'X').catch(() => {}); // sai
  await pages.b.evaluate(() => __game.exit()); await start('b', 'paraiso', 'V1');
  ok(await pages.b.evaluate(() => __game.wait(() => __game.online.linked && __game.world.broken.has(0), 25)), 'quem volta no meio da rodada já encontra quebrado', JSON.stringify(await pages.b.evaluate(() => __game.heard.at(-1))));
  for (const id of ['a', 'b']) await pages[id].evaluate(() => __game.exit());
  await start('a', 'ilha', 'V2'); await start('b', 'ilha', 'V2');
  for (const id of ['a', 'b']) ok(await pages[id].evaluate(() => __game.wait(() => __game.royale.linked && __game.royale.server && __game.world.name === 'ilha', 60)), `${id} entrou na ilha`);
  await pages.b.evaluate(() => __game.world.breakPane(7)); ok(await pages.a.evaluate(() => __game.wait(() => __game.world.broken.has(7), 8)), 'ilha: convidado quebrou, dono vê'); ok(await pages.b.evaluate(() => __game.world.broken.has(7)), 'ilha: e o convidado continua vendo quebrado');
  await pages.a.evaluate(() => __game.world.breakPane(120)); ok(await pages.b.evaluate(() => __game.wait(() => __game.world.broken.has(120), 8)), 'ilha: dono quebrou, convidado vê');
} catch (e) { console.error(e); fail++; }
ok(!errors.length, 'sem erros', errors.join(' | ')); await A.close(); process.exit(fail ? 1 : 0);
