// Servidor local + Chromium headless. three vem de node_modules;
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
export async function open({ page: file = 'dev.html', width = 960, height = 540, query = '?test', autoplay = true, fresh = false } = {}) {
  const server = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(autoplay ? ['--autoplay-policy=no-user-gesture-required'] : ['--autoplay-policy=user-gesture-required'])] });
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(String(e)); console.error('PAGEERROR', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) { errors.push(m.text()); console.error('CONSOLE', m.text()); } });
  await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: path.join(root, 'node_modules/three', r.request().url().split(/three@[^/]+\//)[1]), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  // O jogo abre no Alto, pesado demais para a placa simulada: os testes partem do Médio. `fresh` abre como quem entra pela primeira vez.
  if (!fresh) await page.addInitScript(() => { const k = 'headshot-protocol-settings'; if (!localStorage.getItem(k)) localStorage.setItem(k, '{"quality":"medio","qualityPicked":true}'); });
  await page.goto(`http://127.0.0.1:${server.address().port}/${file}${query}`);
  return { page, errors, close: async () => { await browser.close(); server.close(); } };
}
