// Do login à rodada, no index.html publicado, com dois navegadores e o Supabase de verdade. Contas em /tmp/social-contas.json (crie com tools/social.test.mjs).
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), who = JSON.parse(fs.readFileSync('/tmp/social-contas.json'));
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(path.join(root, 'index.html'))); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
let bad = 0; const errors = [], ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) bad++; };
const browsers = [];
async function person(w) {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', ...(proxy && { proxy }), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); browsers.push(b);
  const page = await b.newPage({ viewport: { width: 640, height: 480 } });
  page.on('pageerror', (e) => { errors.push(String(e)); console.log('PAGEERROR', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|status of 50[23]/.test(m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text()); } });
  await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: path.join(root, 'node_modules/three', r.request().url().split(/three@[^/]+\//)[1]), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  await page.addInitScript(() => localStorage.setItem('headshot-protocol-settings', JSON.stringify({ quality: 'baixo' })));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForTimeout(1500);
  const tap = (s) => page.evaluate((s) => document.querySelector(s).click(), s);
  if (await page.evaluate(() => document.body.dataset.gate !== 'login' || document.querySelector('.home .main').checkVisibility())) { bad++; console.log('FALHA o login não é a primeira tela'); } await tap('#tabIn'); await page.fill('#loginName', w.name); await page.fill('#loginPass', w.pass); await tap('#loginGo');
  await page.waitForFunction((n) => document.querySelector('#whoName')?.textContent.includes(n), w.name, { timeout: 20000 });
  return { page, tap };
}
const see = (p) => p.evaluate(() => Object.fromEntries(['mode', 'game'].map((k) => [k, document.body.dataset[k]]).concat(['clock', 'phase', 'usScore', 'themScore', 'hp', 'wname', 'fps', 'bannerTitle'].map((i) => [i, document.getElementById(i)?.textContent]), [['notice', [...document.querySelectorAll('.notice')].filter((n) => !n.hidden).map((n) => n.textContent).join('|')]])));
try {
  const [A, B] = [await person(who[0]), await person(who[1])]; ok(true, 'dois logins');
  await A.tap('#toModes'); await A.tap('#toMaps'); await A.tap('#makeRoom');
  const code = await A.page.waitForFunction(() => /^[A-Z2-9]{6}$/.exec(document.querySelector('#roomCode')?.textContent.trim())?.[0], null, { timeout: 15000 }).then((h) => h.jsonValue()); ok(true, 'sala criada');
  await B.tap('#toModes'); await B.tap('#toMaps'); await B.page.fill('#codeText', code); await B.page.evaluate(() => document.querySelector('#codeText').form.requestSubmit());
  await B.page.waitForFunction((c) => document.querySelector('#roomCode')?.textContent.trim() === c, code, { timeout: 15000 }); ok(true, 'entrou pelo código');
  await A.page.waitForFunction(() => { const b = document.querySelector('#startRoom'); return b && !b.disabled; }, null, { timeout: 15000 }); await A.page.click('#startRoom'); ok(true, 'dono começou');
  await B.page.waitForFunction(() => { return [...document.querySelectorAll('button')].some((b) => /Entrar na partida/.test(b.textContent) && b.checkVisibility()); }, null, { timeout: 15000 }).then(() => B.page.locator('button:visible', { hasText: 'Entrar na partida' }).first().click(), () => ok(false, 'botão de entrar na partida'));
  const playing = (p) => p.waitForFunction(() => document.body.dataset.mode === 'playing' && document.body.dataset.game === 'destruicao', null, { timeout: 30000 }).then(() => true, () => false);
  ok(await playing(A.page) && await playing(B.page), 'os dois na partida');
  await A.page.waitForFunction(() => /Rodada/.test(document.querySelector('#phase').textContent), null, { timeout: 45000 }).catch(() => {});
  await A.page.waitForTimeout(1500);
  const a = await see(A.page), b = await see(B.page); console.log(a, b);
  ok(a.phase === b.phase && /Rodada/.test(a.phase), 'mesma rodada valendo nos dois');
  await A.page.screenshot({ path: '/tmp/net-a.png' }); await B.page.screenshot({ path: '/tmp/net-b.png' });
  await A.page.keyboard.press('KeyT'); await A.page.waitForTimeout(600); await A.page.keyboard.type('oi'); await A.page.keyboard.press('Enter');
  ok(await B.page.waitForFunction(() => /oi/.test(document.querySelector('#chatLog').textContent), null, { timeout: 8000 }).then(() => true, () => false), 'chat chega');
} catch (e) { ok(false, e.message.split('\n')[0]); for (const x of browsers) { const p = x.contexts()[0]?.pages()[0]; if (p) console.log(await see(p).catch(() => ''), await p.evaluate(() => document.body.dataset.screen).catch(() => '')); } }
ok(!errors.length, 'console sem erros'); for (const b of browsers) await b.close(); server.close(); process.exit(bad ? 1 : 0);
