// Sala do Battle Royale (criar, código, equipes, começar), no index.html publicado, com dois navegadores e o Supabase de verdade. Contas em /tmp/social-contas.json (crie com tools/social.test.mjs).
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), who = JSON.parse(fs.readFileSync('/tmp/social-contas.json'));
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(path.join(root, 'index.html'))); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
let bad = 0; const errors = [], ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) bad++; };
const browsers = [];
async function person(w) {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', ...(proxy && { proxy }), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); browsers.push(b);
  const page = await b.newPage({ viewport: { width: 1100, height: 700 } });
  page.on('pageerror', (e) => { errors.push(String(e)); console.log('PAGEERROR', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|status of 50[23]/.test(m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text()); } });
  await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: path.join(root, 'node_modules/three', r.request().url().split(/three@[^/]+\//)[1]), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  await page.addInitScript(() => localStorage.setItem('headshot-protocol-settings', JSON.stringify({ quality: 'baixo' })));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForTimeout(1500);
  await page.mouse.click(320, 240); await page.waitForTimeout(700);
  const tap = (s) => page.evaluate((s) => document.querySelector(s).click(), s);
  if (await page.evaluate(() => document.body.dataset.gate !== 'login' || document.querySelector('.home .main').checkVisibility())) { bad++; console.log('FALHA o login não é a primeira tela'); } await tap('#tabIn'); await page.fill('#loginName', w.name); await page.fill('#loginPass', w.pass); await tap('#loginGo');
  await page.waitForFunction((n) => document.querySelector('#whoName')?.textContent.includes(n), w.name.slice(6), { timeout: 20000 });
  if (await page.waitForFunction(() => document.body.dataset.gate === 'nick', null, { timeout: 3500 }).then(() => true, () => false)) { await tap('#leaveRoom'); await page.waitForTimeout(1500); await page.fill('#nickName', `Robo_${w.name.slice(6)}`); await tap('#nickGo'); await page.waitForFunction(() => !document.body.dataset.gate, null, { timeout: 15000 }).catch(async (e) => { console.log('nick:', await page.textContent('#nickSay')); throw e; }); }
  return { page, tap };
}
const see = (p) => p.evaluate(() => Object.fromEntries(['mode', 'game'].map((k) => [k, document.body.dataset[k]]).concat(['clock', 'phase', 'usScore', 'themScore', 'hp', 'wname', 'fps', 'bannerTitle'].map((i) => [i, document.getElementById(i)?.textContent]), [['notice', [...document.querySelectorAll('.notice')].filter((n) => !n.hidden).map((n) => n.textContent).join('|')]])));
try {
  const [A, B] = [await person(who[0]), await person(who[1])]; ok(true, 'dois logins');
  await A.tap('#toModes'); await A.tap('#toRoyale'); await A.page.waitForTimeout(300); ok(await A.page.evaluate(() => document.querySelector('#makeRoyale').checkVisibility()), 'botão de criar sala aparece'); await A.tap('#makeRoyale');
  const code = await A.page.waitForFunction(() => /^[A-Z2-9]{6}$/.exec(document.querySelector('#roomCode')?.textContent.trim())?.[0], null, { timeout: 15000 }).then((h) => h.jsonValue()); ok(true, 'sala criada');
  await B.tap('#toModes'); await B.tap('#toRoyale'); await B.page.fill('#codeTextBR', code); await B.page.evaluate(() => document.querySelector('#codeTextBR').form.requestSubmit());
  await B.page.waitForFunction((c) => document.querySelector('#roomCode')?.textContent.trim() === c, code, { timeout: 15000 }); ok(true, 'entrou pelo código');
  await A.tap('input[name=roomTeam][value=dupla]'); await A.tap('input[name=roomGames][value="2"]');
  ok(await B.page.waitForFunction(() => document.querySelector('input[name=roomTeam][value=dupla]').checked && document.querySelector('input[name=roomGames][value="2"]').checked, null, { timeout: 15000 }).then(() => true, () => false), 'dupla e 2 partidas chegam ao convidado');
  await A.page.waitForSelector('[data-k=sq1]'); await A.tap('[data-k=sq1]'); await B.page.waitForSelector('[data-k=sq1]'); await B.tap('[data-k=sq1]');
  for (const p of [A, B]) ok(await p.page.waitForFunction(() => document.querySelector('#squads section.mine')?.querySelectorAll('li').length >= 2 && [...document.querySelectorAll('#squads section.mine li')].filter((l) => l.textContent.trim() && !/vaga|livre|vazio/i.test(l.textContent)).length === 2, null, { timeout: 15000 }).then(() => true, () => false), 'os dois na equipe 1');
  await A.page.screenshot({ path: '/tmp/br-sala.png' });
  await A.page.waitForFunction(() => { const b = document.querySelector('#startRoom'); return b && !b.disabled; }, null, { timeout: 15000 }); await A.page.click('#startRoom'); ok(true, 'dono começou');
  await B.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /Entrar na partida/.test(b.textContent) && b.checkVisibility()), null, { timeout: 15000 }).then(() => B.page.locator('button:visible', { hasText: 'Entrar na partida' }).first().click(), () => ok(false, 'botão de entrar na partida'));
  const playing = (p) => p.waitForFunction(() => document.body.dataset.mode === 'playing' && document.body.dataset.game === 'royale', null, { timeout: 40000 }).then(() => true, () => false);
  ok(await playing(A.page), 'dono na partida'); if (await playing(B.page)) ok(true, 'convidado na partida'); else if (/Conectando com o dono/.test((await see(B.page)).notice + await B.page.evaluate(() => document.body.innerText))) console.log('NÃO CONFERIDO: convidado parado em "Conectando" (sem UDP para a Cloudflare, como no contêiner, a mídia não passa)'); else ok(false, 'convidado na partida');
  await A.page.waitForTimeout(3000); const a = await see(A.page), b = await see(B.page); console.log(a, b);
  await A.page.screenshot({ path: '/tmp/net-a.png' }); await B.page.screenshot({ path: '/tmp/net-b.png' });
} catch (e) { ok(false, e.message.split('\n')[0]); for (const x of browsers) { const p = x.contexts()[0]?.pages()[0]; if (p) console.log(await see(p).catch(() => ''), await p.evaluate(() => document.body.dataset.screen).catch(() => '')); } }
for (const x of browsers) { const p = x.contexts()[0]?.pages()[0]; await p?.evaluate(() => document.querySelector('#leaveRoom').click()).catch(() => {}); } await new Promise((r) => setTimeout(r, 2000)); // não deixa sala de teste no banco
ok(!errors.length, 'console sem erros'); for (const b of browsers) await b.close(); server.close(); process.exit(bad ? 1 : 0);
