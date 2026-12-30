// Placar do Battle Royale com cursor: botão direito solta o mouse, passar no nome mostra o KD geral, clicar abre o perfil. node tools/placar.test.mjs [pasta]
import { open } from './browser.mjs';
const dir = process.argv[2]; let bad = 0; const ok = (v, what, more = '') => { console.log(v ? 'ok  ' : 'FALHA', what, v ? '' : more); if (!v) bad++; };
const { page, close, errors = [] } = await open(); page.on?.('pageerror', (e) => { ok(false, 'console limpo', e.message); });
const r = await page.evaluate(async () => {
  const G = window.__game; localStorage.setItem('headshot-protocol-br-dicas', '1'); G.input.capture = async () => true; G.input.release = () => {};
  Object.defineProperty(G.account, 'user', { configurable: true, value: { id: 'conta-1', name: 'Teste' } }); const asked = []; G.account.call = async (f, a) => { asked.push([f, a.who]); return { name: 'Teste', kills: 30, deaths: 12, matches: 4, tie: 'self' }; };
  await G.play('royale', 'mini'); for (let i = 0; i < 20; i++) G.step(1 / 60);
  const go = (n = 3) => { for (let i = 0; i < n; i++) G.step(1 / 60); }, out = {}, tip = document.getElementById('scoreTip'), table = document.getElementById('brTable');
  G.input.simulate('score', true); go(); out.held = table.classList.contains('on');
  G.bus.emit('scoreCursor'); go(); G.input.simulate('score', false); go(); out.sticky = table.classList.contains('on');
  const over = (tr) => { const b = tr.getBoundingClientRect(), c = document.getElementById('cursor').style.transform.match(/-?[\d.]+/g).map(Number); G.bus.emit('uiMove', { x: b.left + 40 - c[0], y: b.top + b.height / 2 - c[1] }); };
  over(table.querySelector('tr.me')); for (let i = 0; i < 4; i++) await Promise.resolve(); await new Promise((f) => setTimeout(f, 30)); go(40); out.tip = tip.hidden ? '' : tip.textContent; out.lit = !!table.querySelector('tr.hover');
  out.how = table.querySelector('.how').textContent; out.asked = asked; G.render?.(); return out;
});
ok(r.held, 'segurar a tecla abre o placar'); ok(r.sticky, 'botão direito prende o placar com cursor'); ok(/KD geral 2,50/.test(r.tip) && /30 kills/.test(r.tip), 'KD geral ao passar o mouse', JSON.stringify(r)); ok(r.lit, 'a linha acesa continua acesa quando o placar se refaz'); ok(r.asked.length === 1, 'lê o banco uma vez só', JSON.stringify(r.asked));
if (dir) await page.screenshot({ path: `${dir}/placar.png` });
const q = await page.evaluate(async () => {
  const G = window.__game, go = (n = 3) => { for (let i = 0; i < n; i++) G.step(1 / 60); }, out = {}, tip = document.getElementById('scoreTip'), table = document.getElementById('brTable'), card = document.getElementById('scoreCard');
  G.bus.emit('uiClick', { right: false }); go(); out.card = card.hidden ? '' : card.textContent; out.seen = card.getBoundingClientRect().height > 100;
  G.bus.emit('uiEsc', {}); go(); out.shut = !table.classList.contains('on') && card.hidden && tip.hidden;
  G.input.simulate('score', true); go(); G.bus.emit('scoreCursor'); go(); G.input.simulate('score', false); const bot = [...table.querySelectorAll('tbody tr')].find((t) => t.dataset.who === 'bot'), b = bot.getBoundingClientRect(), c = document.getElementById('cursor').style.transform.match(/-?[\d.]+/g).map(Number);
  G.bus.emit('uiMove', { x: b.left + 40 - c[0], y: b.top + b.height / 2 - c[1] }); go(); out.bot = tip.textContent; G.bus.emit('uiClick', { right: true }); go(); out.right = !table.classList.contains('on');
  G.exit(); go(); out.clean = document.getElementById('cursor').hasAttribute('hidden'); return out;
});
ok(/2,50/.test(q.card) && q.seen, 'clicar abre o perfil', q.card); ok(q.shut, 'Esc fecha tudo'); ok(/Indisponível/.test(q.bot), 'bot não tem KD', q.bot); ok(q.right, 'botão direito fecha'); ok(q.clean, 'sair limpa o cursor');
if (dir) await page.screenshot({ path: `${dir}/placar2.png` });
await close(); console.log(bad ? `${bad} falhas` : 'TUDO OK'); process.exit(bad ? 1 : 0);
