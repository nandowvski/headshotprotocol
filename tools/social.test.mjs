// Conta, amigos e sala contra o banco de verdade, com dois navegadores. Uso: node tools/social.test.mjs [prints]
// Cria no máximo 2 contas teste_*, guardadas só em /tmp/social-contas.json e reaproveitadas (apague o arquivo para criar outras; o banco aceita 12 por hora).
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { randomBytes } from 'node:crypto'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), KEEP = '/tmp/social-contas.json', shots = process.argv.includes('prints');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/tools/social.html`, proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', ...(proxy && { proxy }) });
let bad = 0; const errors = [];
const ok = (c, n) => { console.log(c ? 'ok   ' : 'FALHA', n); if (!c) bad++; };
async function person() {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] }), page = await ctx.newPage();
  page.on('pageerror', (e) => { errors.push(String(e)); console.error('PAGEERROR', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) { errors.push(m.text()); console.error('CONSOLE', m.text()); } });
  await page.goto(base); await page.waitForFunction(() => window.lobby); return page;
}
const A = await person(), B = await person();
const has = async (p, s, re, n, timeout = 12000) => { const t = Date.now(); const r = await p.waitForFunction(([s, src]) => { const e = document.querySelector(s); return e?.checkVisibility() && new RegExp(src, 'i').test(e.textContent); }, [s, re.source], { timeout }).then(() => true, () => false); ok(r, `${n}${r ? ` (${Date.now() - t} ms)` : `: "${await p.textContent(s).catch(() => '?')}"`}`); return r; };
const screen = (p) => p.evaluate(() => document.body.dataset.screen);
const layout = async (p, n) => { for (const [width, height] of [[1366, 768], [1920, 1080]]) {
  await p.setViewportSize({ width, height }); await p.waitForTimeout(60);
  const r = await p.evaluate(() => { const list = ['.brand', '#toModes', '#toOptions', '#toFriends', '#who', '#news', '.board', '#modes', '.tips', '.slots', '#menu .case', '.shut', '#options'].flatMap((s) => [...document.querySelectorAll(s)].map((e) => [s, e])).filter(([, e]) => e.checkVisibility()).map(([s, e]) => [s, e.getBoundingClientRect(), e]), out = [];
    for (const [s, a, e] of list) { if (a.left < 0 || a.top < 0 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) out.push(`${s} fora`); if (/board/.test(s) && e.scrollHeight > e.clientHeight + 1) out.push(`${s} rola ${e.scrollHeight - e.clientHeight}`); for (const [q, b, f] of list) if (e !== f && s < q && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${s} sobre ${q}`); }
    return out.join(', '); });
  ok(!r, `${n} em ${width}x${height} sem sobrepor nem rolar${r && `: ${r}`}`);
  if (shots) await p.screenshot({ path: path.join(root, `shots/social-${n}-${width}.png`) }); }
  await p.setViewportSize({ width: 1366, height: 768 }); };
const click = (p, s) => p.click(s, { timeout: 8000 });

// ---------- Conta ----------
let who; try { who = JSON.parse(fs.readFileSync(KEEP)); } catch { who = null; }
const fresh = !who;
who ??= [0, 1].map(() => ({ name: `teste_${[...randomBytes(6)].map((b) => String.fromCharCode(97 + (b % 26))).join('')}`, pass: randomBytes(12).toString('base64url') }));
fs.writeFileSync(KEEP, JSON.stringify(who), { mode: 0o600 });
const signIn = async (p, { name, pass }, up) => { await click(p, up ? '#tabUp' : '#tabIn'); await p.fill('#loginName', name); await p.fill('#loginPass', pass); await click(p, '#loginGo'); };
await layout(A, 'inicio');
await click(A, '#toModes'); await layout(A, 'modos'); await click(A, '#toMaps'); await layout(A, 'mapa');
ok(await A.isVisible('#playBomb') && await A.isVisible('input[name=level][value=medio] + span'), 'contra bots sem login');
await click(A, '#makeRoom'); ok(await screen(A) === 'login', 'online pede login');
await click(A, '#tabUp'); await layout(A, 'login');
await A.fill('#loginName', 'a!'); await A.fill('#loginPass', '123456'); await click(A, '#loginGo'); await has(A, '#loginSay', /3 a 16/, 'nome inválido recusado');
await A.fill('#loginName', who[0].name); await A.fill('#loginPass', '123'); await click(A, '#loginGo'); await has(A, '#loginSay', /6 caracteres/, 'senha curta recusada');
if (!fresh) await signIn(A, who[0]); else await signIn(A, who[0], true);
await has(A, '#whoName', new RegExp(who[0].name), fresh ? 'criou a conta e entrou' : 'entrou', 20000);
ok(await screen(A) === 'maps', 'depois do login volta para o mapa');
await click(B, '#toLogin');
if (fresh) { await signIn(B, { name: who[0].name.toUpperCase(), pass: who[1].pass }, true); await has(B, '#loginSay', /em uso/, 'nome repetido recusado', 20000); }
await signIn(B, { name: who[0].name, pass: 'errada-123' }); await has(B, '#loginSay', /senha errados/, 'senha errada recusada');
await signIn(B, who[1], fresh); await has(B, '#whoName', new RegExp(who[1].name), 'segunda conta', 20000);
await A.reload(); await A.waitForFunction(() => window.lobby); await has(A, '#whoName', new RegExp(who[0].name), 'sessão lembrada ao recarregar');
await A.waitForTimeout(4000);

// ---------- Amizade e conversa ----------
const idOf = (p) => p.evaluate(() => account.user.id), aId = await idOf(A), bId = await idOf(B);
await A.evaluate(async (id) => { await account.call('leave_room'); await account.call('answer_friend', { friend: id, accept: false }); await account.pulse(); }, bId); await B.evaluate(() => account.call('leave_room'));
await click(A, '#toFriends'); await A.fill('#addName', 'nao_existe_xyz'); await A.press('#addName', 'Enter'); await has(A, '#friendsSay', /Não existe jogador/, 'nome que não existe');
await A.fill('#addName', who[1].name); await A.press('#addName', 'Enter'); await has(A, '#friendsSay', /Pedido enviado/, 'pedido de amizade');
await has(B, '#palCount', /1/, 'pedido chega na hora');
await click(B, '#toFriends'); await click(B, '#palList .ask button.go'); await has(B, '#palList .pal', new RegExp(who[0].name), 'pedido aceito'); ok(await B.locator('#palCount').isHidden(), 'etiqueta some ao aceitar');
await has(A, '#palList .pal.on', new RegExp(who[1].name), 'aceite chega na hora, online');
await click(A, '#palList .pal'); await A.fill('#talkText', '<img src=x onerror=alert(1)> oi'); await A.press('#talkText', 'Enter'); await has(A, '#talkLog', /oi/, 'mensagem enviada');
await has(B, '#palList .pal em', /^1$/, 'mensagem não lida chega na hora');
await click(B, '#palList .pal'); await has(B, '#talkLog', /<img src=x/, 'mensagem é texto puro'); ok(await B.locator('#talkLog img').count() === 0 && !(await B.isVisible('#palCount')), 'lida ao abrir');
await B.fill('#talkText', 'bora jogar?'); await B.press('#talkText', 'Enter'); await has(A, '#talkLog', /bora jogar/, 'resposta aparece na conversa aberta');
await layout(A, 'amigos');
await click(A, '#talkDo [data-k=end]'); ok(/Desfazer a amizade/.test(await A.textContent('#talkDo')), 'desfazer pede confirmação'); await click(A, '#talkDo [data-k=no]');

// ---------- Sala ----------
await click(A, '#friendsBack'); await click(A, '#toModes'); await click(A, '#toMaps'); await click(A, '#makeRoom'); await has(A, '#roomCode', /^[A-Z2-9]{6}$/, 'sala criada');
const code = await A.textContent('#roomCode');
await A.waitForTimeout(3000);
ok(await A.isDisabled('#startRoom') && /falta pelo menos 1 jogador no CT/.test(await A.textContent('#startWhy')), 'não começa sem ninguém no CT, com motivo');
await click(A, '#copyCode'); ok(await A.evaluate(() => navigator.clipboard.readText()) === code, 'copiar código');
await click(B, '#friendsBack'); await click(B, '#toModes'); await click(B, '#toMaps');
await B.fill('#codeText', 'ZZZZZ9'); await B.press('#codeText', 'Enter'); await has(B, '#mapsSay', /Não achei/, 'código errado');
await B.fill('#codeText', code.toLowerCase()); await B.press('#codeText', 'Enter'); await has(B, '#roomCode', new RegExp(code), 'código certo');
await has(A, '#ctList', new RegExp(who[1].name), 'entrada aparece para o dono');
await click(B, '#leaveRoom'); await has(A, '#ctList', new RegExp(`^(?!.*${who[1].name})`), 'saída aparece para o dono');
await click(A, '#callList button'); await has(A, '#roomSay', /Convite enviado/, 'convite enviado');
await click(B, '#toModes'); await has(B, '#newsText', /chamou você/, 'convite aparece no menu'); await layout(B, 'convite'); await click(B, '#newsNo'); await B.waitForTimeout(800); ok(!(await B.isVisible('#news')), 'convite recusado');
await click(A, '#callList button'); await has(B, '#newsText', /chamou você/, 'segundo convite'); await click(B, '#newsYes'); await has(B, '#roomCode', new RegExp(code), 'convite aceito'); ok(!(await B.isVisible('#news')), 'convite some');
await B.waitForTimeout(3000);
ok(await B.isDisabled('#roomPrivate') && !(await B.isVisible('#startRoom')), 'só o dono mexe na sala');
await click(A, '.team.ct button'); await has(B, '#ctList', new RegExp(who[0].name), 'troca de lado ao vivo'); await has(A, '#ctList', new RegExp(who[0].name), 'dono vê a troca'); ok(await A.isDisabled('#startRoom'), 'dois no mesmo lado não começa'); await click(A, '.team.tr button'); await has(A, '#trList', new RegExp(who[0].name), 'volta para o TR');
await click(A, 'input[value=paraiso][name=roomPlace] + span'); ok(await B.waitForFunction(() => document.querySelector('input[name=roomPlace]:checked')?.value === 'paraiso' && document.querySelector('input[name=roomPlace]').disabled, null, { timeout: 9000 }).then(() => true, () => false), 'mapa trocado pelo dono aparece ao vivo e só ele troca');
await click(A, '#roomPrivate'); await has(B, '#privateRule', /qualquer um da sala/, 'sala aberta ao vivo');
await click(B, '#ready'); await has(A, '#ctList', /Pronto/, 'pronto ao vivo'); await layout(A, 'sala');
await click(A, '#startRoom');
const match = (p) => p.waitForFunction(() => log.find((x) => x[0] === 'match')?.[1], null, { timeout: 8000 }).then((h) => h.jsonValue(), () => null);
const [ma, mb] = await Promise.all([match(A), match(B)]);
ok(ma && mb && ma.map === 'paraiso' && mb.map === 'paraiso' && ma.matchNo === mb.matchNo && ma.owner === aId && ma.members.length === 2 && ma.client && mb.self.id === bId, 'onMatch nos dois com os mesmos dados'); console.log(JSON.stringify({ ...mb, self: '-', members: mb?.members.map((m) => m.side) }));
await has(B, '#newsText', /já começou/, 'aviso de partida começada'); await click(B, '#newsYes'); ok(await B.evaluate(() => log.filter((x) => x[0] === 'match').at(-1)[1].clicked === true), 'Entrar na partida chama onMatch com clicked');
await layout(B, 'partida');

// ---------- Recarregar, reconectar, fim ----------
await B.reload(); await B.waitForFunction(() => window.lobby); await has(B, '#newsText', new RegExp(`ainda está na sala ${code}`), 'recarregou: oferece voltar', 15000);
ok(await B.evaluate(() => !log.some((x) => x[0] === 'match')), 'não entra sozinho'); await click(B, '#newsYes'); await has(B, '#roomCode', new RegExp(code), 'voltou para a sala'); ok(!!await match(B), 'e recebe a partida');
await B.waitForTimeout(3000);
await B.evaluate(() => document.body.dataset.mode = 'playing'); await A.evaluate(() => lobby.finish());
ok(await B.waitForFunction(() => lobby.room.phase === 'lobby' && log.at(-1)[0] === 'room' && log.at(-1)[1].phase === 'lobby', null, { timeout: 9000 }).then(() => true, () => false), 'finish devolve todos ao lobby, avisado durante a partida'); await B.evaluate(() => hud.setMode('menu')); ok(await screen(B) === 'room', 'sair do jogo cai na sala');
await B.evaluate(() => account.client.realtime.disconnect()); await click(A, '.team.ct button'); await A.waitForTimeout(1500); await B.evaluate(() => dispatchEvent(new Event('online')));
await has(B, '#ctList', new RegExp(who[0].name), 'relê a sala ao reconectar', 25000);
await A.waitForTimeout(3000); await click(A, '.team.tr button'); await has(B, '#trList', new RegExp(who[0].name), 'ao vivo de novo depois de reconectar');
await click(A, '#leaveRoom'); await has(B, '#newsText', /dono da sala é você/, 'novo dono avisado'); ok(await B.isVisible('#startRoom'), 'novo dono pode começar'); ok(await A.evaluate(() => log.at(-1)[0] === 'leave'), 'onLeave ao sair');
await click(B, '#newsNo'); await B.waitForTimeout(500); await click(A, '#toFriends'); await click(A, '#palList .pal'); await A.evaluate(() => account.pulse()); await click(A, '#talkDo [data-k=follow]'); await has(A, '#roomCode', new RegExp(code), 'entrar na partida do amigo');
await click(A, '#leaveRoom'); await click(B, '#leaveRoom');
await click(A, '#toFriends'); await click(A, '#palList .pal'); await click(A, '#talkDo [data-k=end]'); await click(A, '#talkDo [data-k=yes]'); await has(A, '#palList', /Nenhum amigo/, 'amizade desfeita'); await click(B, '#toFriends'); await has(B, '#palList', /Nenhum amigo/, 'some para o outro na hora');
await click(B, '#signOut'); await has(B, '#toLogin', /Entrar/, 'sair da conta'); ok(await screen(B) === 'home', 'volta ao início');
for (const p of [A, B]) await p.evaluate(() => account.signOut());
ok(!errors.length, 'sem erros no console');
await browser.close(); server.close(); console.log(bad ? `${bad} falhas` : 'tudo certo'); process.exitCode = bad ? 1 : 0;
