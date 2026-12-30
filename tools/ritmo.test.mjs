// node tools/ritmo.test.mjs : no jogo de verdade, o ritmo de cada modo (CONFIG.fast no Treino e na Destruição, PACE no Battle Royale) e a volta ao sair.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 480, height: 270 }); let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, JSON.stringify(x)); if (!c) fail++; };
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const r = await page.evaluate(async () => {
  const g = __game, { PACE, LEAP } = await import('/src/br/regras.js'), F = g.CONFIG.fast, out = {}, now = () => [g.player.limit.speed, g.player.limit.leap], bots = () => [...new Set(g.characters.list.filter((c) => c.brain && !c.net).map((c) => c.pace))];
  const run = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); };
  g.input.capture = async () => true; g.input.release = () => {}; const go = async (...a) => { if (g.mode !== 'menu') g.exit(); await g.play(...a); if (g.mode !== 'playing') throw new Error('não entrou em ' + a); };
  out.base = F.on ? [F.pace, F.leap] : [1, 0]; out.botBase = [F.on ? F.bots : 1]; out.br = [PACE, LEAP];
  await go('treino'); run(0.5); out.treino = now();
  for (const map of ['fabrica', 'paraiso']) { await go('destruicao', 'tr', map); run(1); out[map] = now(); out[map + 'Bots'] = bots(); }
  await go('royale', 'big'); run(1); out.royale = now(); await go('treino'); run(0.5); out.volta = now(); return out;
}).catch((e) => ({ erro: e.message }));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
if (r.erro) ok(false, 'rodou', r.erro); else { for (const k of ['treino', 'fabrica', 'paraiso', 'volta']) ok(same(r[k], r.base), k, r[k]); for (const k of ['fabricaBots', 'paraisoBots']) ok(same(r[k], r.botBase), k, r[k]); ok(same(r.royale, r.br), 'Battle Royale como antes', r.royale); }
ok(!errors.length, 'sem erros', errors); await close(); process.exit(fail ? 1 : 0);
