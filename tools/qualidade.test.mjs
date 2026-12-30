// Qualidade inicial no Alto, escolha respeitada e aviso de FPS baixo. Uso: node tools/qualidade.test.mjs [pasta dos prints]
import { open } from './browser.mjs';
let bad = 0; const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) bad++; }, dir = process.argv[2];
const { page, errors, close } = await open({ fresh: true, width: 1366, height: 768 });
const q = () => page.evaluate(() => __game.hud.settings.quality), back = async (s) => { await page.evaluate((s) => (s ? localStorage.setItem('headshot-protocol-settings', JSON.stringify(s)) : localStorage.clear()), s); await page.reload(); await page.waitForFunction(() => window.__game); return q(); };
ok(await q() === 'alto', 'primeira vez abre no Alto');
ok(await back({ quality: 'medio' }) === 'alto', 'Médio que era só o padrão antigo sobe para o Alto');
ok(await back({ quality: 'baixo' }) === 'baixo', 'Baixo já escolhido continua');
await page.evaluate(() => document.querySelector('input[name=quality][value=medio]').click()); await page.reload(); await page.waitForFunction(() => window.__game); ok(await q() === 'medio', 'Médio escolhido agora continua');
const r = await page.evaluate(async () => { const g = __game, el = document.getElementById('slow'), on = () => el.classList.contains('on'), out = {}; let t = performance.now() + 1e6; g.input.capture = async () => true;
  const run = (fps, s) => { let hit = false; for (let i = 0; i < fps * s; i++) { t += 1000 / fps; g.hud.frame(t, 5); hit ||= on(); } return hit; };
  out.menu = run(20, 30); await g.play('destruicao', 'tr', 'fabrica'); out.bom = run(60, 30); out.quase = run(52, 30); out.pausa = (run(30, 5), t += 5000, on()); out.ruim = run(40, 12); out.some = (run(40, 12), on()); out.repete = run(40, 60);
  out.depois = run(40, 150); document.querySelector('input[name=quality][value=baixo]').click(); out.trocou = on(); out.baixo = run(30, 200); document.querySelector('input[name=quality][value=medio]').click(); return out; });
ok(!r.menu, 'não aparece no menu'); ok(!r.bom && !r.quase, 'não aparece a 60 nem a 52 FPS'); ok(r.ruim, 'aparece a 40 FPS'); ok(!r.some && !r.repete, 'some sozinho e não insiste'); ok(r.depois, 'lembra de novo minutos depois'); ok(!r.trocou && !r.baixo, 'some ao trocar a qualidade e nunca aparece no Baixo');
const over = async (mode, args) => { const o = await page.evaluate(async ([mode, args]) => { const g = __game; g.exit(); if (mode === 'royale') await g.play('royale', ...args); else await g.play('destruicao', 'tr', 'fabrica'); for (let i = 0; i < 90; i++) g.step(1 / 60); g.render(); const el = document.getElementById('slow'); el.classList.add('on'); el.style.transition = 'none'; g.hud.frame(performance.now(), 5); el.classList.add('on');
    const a = el.getBoundingClientRect(), hit = []; for (const e of document.querySelectorAll('#hud *, #fps, [id^=br], [id^=br] *')) { if (el.contains(e) || e.contains(el) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const b = e.getBoundingClientRect(); if (b.width && b.width < innerWidth * 0.9 && b.right > a.left && b.left < a.right && b.bottom > a.top && b.top < a.bottom) hit.push(e.id || e.className || e.tagName); } return { hit, a: [a.left, a.top, a.right, a.bottom].map(Math.round) }; }, [mode, args]);
  if (dir) await page.screenshot({ path: `${dir}/aviso-${mode}.png` }); ok(!o.hit.length, `${mode}: não cobre nada ${JSON.stringify(o)}`); };
await over('destruicao'); await over('royale', []);
ok(!errors.length, 'sem erros no console'); await close(); console.log(bad ? `${bad} falha(s)` : 'tudo certo'); process.exit(bad ? 1 : 0);
