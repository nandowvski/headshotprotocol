// node tools/player.input.test.mjs   -> regras de entrada: primeiro com a captura real do Chrome, depois com captura simulada
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: 'tools/player.html' });
let fails = 0; const ok = (c, n, i = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n} ${i}`); };
try {
  await page.waitForFunction(() => window.ready);
  // --- captura real, eventos reais
  await page.click('#go'); await page.waitForFunction(() => 'result' in window, null, { timeout: 6000 });
  const real = await page.evaluate(() => ({ r: result, l: document.pointerLockElement === canvas, f: !!document.fullscreenElement, fire: input.isDown('fire') || input.pressed('fire') }));
  ok(real.r && real.l && real.f, 'captura real no Chrome (mouse + tela cheia)', JSON.stringify(real)); ok(!real.fire, 'clique em Jogar não atira');
  if (real.l) {
    const st = (a) => page.evaluate((x) => [input.isDown(x), input.pressed(x)], a);
    await page.keyboard.down('w'); await page.keyboard.down('Shift'); await page.keyboard.down('Control'); await page.keyboard.press('c');
    ok((await st('forward'))[0] && (await st('walk'))[0] && (await st('crouch'))[0], 'W + Shift + Ctrl + C juntos');
    await page.keyboard.up('Control'); await page.keyboard.up('Shift'); ok(!(await st('crouch'))[0] && !(await st('walk'))[0] && (await st('forward'))[0], 'soltar modificadores mantém W'); await page.keyboard.up('w');
    await page.mouse.down({ button: 'right' }); await page.mouse.down(); ok((await st('fire'))[0] && (await st('alt'))[0], 'dois botões juntos'); await page.mouse.up(); await page.mouse.up({ button: 'right' }); ok(!(await st('fire'))[0] && !(await st('alt'))[0], 'soltos');
    await page.keyboard.down('w'); await page.evaluate(() => document.exitPointerLock()); await page.waitForFunction(() => window.lost > 0, null, { timeout: 2000 }); ok(await page.evaluate(() => lost === 1 && !input.isDown('forward') && input.move.y === 0), 'perda da captura avisa uma vez e solta tudo'); await page.keyboard.up('w');
    await page.evaluate(() => { delete window.result; }); await page.click('#go'); await page.waitForFunction(() => 'result' in window, null, { timeout: 6000 }); ok(await page.evaluate(() => result && document.pointerLockElement === canvas), 'recaptura real');
    await page.evaluate(() => { lost = 0; return document.exitFullscreen(); }); await page.waitForTimeout(300); ok(await page.evaluate(() => lost === 1 && !document.pointerLockElement), 'sair da tela cheia pausa e libera o mouse');
  }
  // --- captura simulada
  const out = await page.evaluate(async () => {
    const T = [], t = (n, c, i = '') => T.push([n, !!c, String(i)]), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let lock = null, full = null, plan = [], calls = [], keysLocked = null;
    const change = (el) => { lock = el; document.dispatchEvent(new Event('pointerlockchange')); };
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => lock }); Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => full });
    document.exitPointerLock = () => { if (lock) setTimeout(() => change(null), 1); }; document.exitFullscreen = async () => { full = null; document.dispatchEvent(new Event('fullscreenchange')); };
    let fsFail = false; document.documentElement.requestFullscreen = async () => { if (fsFail) throw new TypeError('não'); full = document.documentElement; document.dispatchEvent(new Event('fullscreenchange')); };
    canvas.requestPointerLock = (o) => { calls.push(!!o?.unadjustedMovement); const p = plan.shift() || 'ok'; if (p === 'old') { setTimeout(() => change(canvas), 5); return undefined; } if (p === 'olderr') { setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 5); return undefined; }
      return new Promise((res, rej) => setTimeout(() => { if (p === 'ok') { change(canvas); res(); } else { document.dispatchEvent(new Event('pointerlockerror')); rej(new DOMException('x', p)); } }, 5)); };
    Object.defineProperty(navigator, 'keyboard', { configurable: true, value: { lock: async (k) => { keysLocked = k; }, unlock: () => { keysLocked = null; } } });
    const { createInput } = await import('/src/input.js'); const { createBus } = await import('/src/bus.js'); const bus = createBus(); let lost = 0; bus.on('releaseInput', () => { lost++; input.release(); });
    const input = createInput({ canvas, bus }); input.setSensitivity(2);
    const send = (type, C, o, el = document.body) => { const e = new C(type, { bubbles: true, cancelable: true, ...o }); el.dispatchEvent(e); return e; };
    const kd = (code, o) => send('keydown', KeyboardEvent, { code, ...o }), ku = (code, o) => send('keyup', KeyboardEvent, { code, ...o });
    const mm = (x, y, buttons = 0) => send('mousemove', MouseEvent, { movementX: x, movementY: y, buttons });
    const K = 0.0022;

    kd('KeyW'); mm(50, 0); t('solto: teclas e mouse ignorados', !input.isDown('forward') && input.consumeLook().x === 0); t('solto: não bloqueia o navegador', !kd('Tab').defaultPrevented);
    plan = ['NotSupportedError', 'ok']; t('sem leitura crua cai para a normal', await input.capture() && calls.join() === 'true,false', calls); t('Esc na trava de teclado (fecha a loja) e Tab fora', keysLocked && keysLocked.includes('Escape') && keysLocked.includes('KeyW') && !keysLocked.includes('Tab'));
    mm(500, 300); let l = input.consumeLook(); t('primeiro evento descartado', l.x === 0 && l.y === 0); mm(10, -4); l = input.consumeLook(); t('mouse vira radianos', Math.abs(l.x - 10 * K) < 1e-12 && Math.abs(l.y + 4 * K) < 1e-12); l = input.consumeLook(); t('consumeLook zera', l.x === 0);
    mm(900, 0); mm(10, 0); l = input.consumeLook(); t('salto isolado descartado', Math.abs(l.x - 10 * K) < 1e-12); mm(900, 0); mm(950, 0); l = input.consumeLook(); t('giro rápido de verdade passa', l.x > 940 * K); mm(20000, 0); t('absurdo descartado', input.consumeLook().x === 0);
    input.setSensitivity(4); mm(10, 0); t('sensibilidade', Math.abs(input.consumeLook().x - 0.044) < 1e-12); input.setSensitivity(2);

    kd('KeyR'); ku('KeyR'); t('apertar e soltar no mesmo quadro conta', input.pressed('reload') && !input.isDown('reload')); input.endFrame(); t('pressed só vale um quadro', !input.pressed('reload'));
    kd('KeyR'); input.endFrame(); kd('KeyR', { repeat: true }); t('repetição não reaperta', !input.pressed('reload') && input.isDown('reload')); ku('KeyR');
    kd('KeyW'); kd('ArrowUp'); ku('KeyW'); t('duas teclas, mesma ação', input.isDown('forward') && input.move.y === 1); kd('KeyS'); t('opostas se anulam', input.move.y === 0); ku('ArrowUp'); t('sobra a outra', input.move.y === -1); kd('KeyD'); t('diagonal normalizada', Math.abs(Math.hypot(input.move.x, input.move.y) - 1) < 1e-12); ku('KeyS'); ku('KeyD');
    const codes = ['Tab', 'AltLeft', 'F1', 'F3', 'F5', 'F10', 'Quote', 'Slash', 'KeyW', 'Space']; t('atalhos bloqueados', codes.every((c) => kd(c, { ctrlKey: c === 'KeyW' }).defaultPrevented && ku(c).defaultPrevented));
    t('menu, roda, clique, arraste bloqueados', send('contextmenu', MouseEvent, {}).defaultPrevented && send('wheel', WheelEvent, { deltaY: 1, ctrlKey: true }).defaultPrevented && send('auxclick', MouseEvent, { button: 3 }).defaultPrevented && send('mouseup', MouseEvent, { button: 3 }).defaultPrevented && send('dragstart', Event, {}).defaultPrevented);
    kd('ShiftLeft', { shiftKey: true }); kd('ControlLeft', { shiftKey: true, ctrlKey: true }); kd('KeyC', { shiftKey: true, ctrlKey: true }); t('Shift+Ctrl+C', input.isDown('walk') && input.isDown('crouch')); ku('ControlLeft', { shiftKey: true }); t('C mantém agachado', input.isDown('crouch')); ku('KeyC', { shiftKey: true }); kd('KeyW'); t('Shift perdido é solto no próximo evento', !input.isDown('walk') && !input.isDown('crouch') && input.isDown('forward')); ku('KeyW');
    kd('ControlLeft', { ctrlKey: true }); kd('AltRight', { ctrlKey: true, modifierAltGraph: true }); t('AltGr não agacha', !input.isDown('crouch')); ku('AltRight'); ku('ControlLeft');
    kd('KeyW'); kd('MetaLeft'); ku('MetaLeft'); t('Cmd/Win não prende tecla', !input.isDown('forward'));
    send('mousedown', MouseEvent, { button: 0, buttons: 1 }); t('tiro', input.isDown('fire') && input.pressed('fire')); mm(1, 0, 1); t('arrastar mantém', input.isDown('fire')); mm(1, 0, 0); t('soltar perdido é corrigido', !input.isDown('fire')); input.endFrame();
    send('wheel', WheelEvent, { deltaY: -100 }); t('roda para cima', input.pressed('wheelUp')); input.endFrame(); await sleep(70); send('wheel', WheelEvent, { deltaX: 100, shiftKey: true }); t('roda com Shift', input.pressed('wheelDown')); input.endFrame(); await sleep(70); for (let i = 0; i < 5; i++) send('wheel', WheelEvent, { deltaY: 3, deltaMode: 1 }); t('roda rápida: um passo por vez', input.pressed('wheelDown'));

    const lose = async (n, fn) => { if (!lock) { full = document.documentElement; await input.capture(); } lost = 0; kd('KeyW'); mm(5, 0); mm(5, 0); fn(); await sleep(10); t(`${n}: avisa uma vez, solta tudo`, lost === 1 && !lock && !input.isDown('forward') && input.consumeLook().x === 0 && keysLocked === null, `avisos=${lost}`); };
    await lose('perda da captura', () => change(null)); await lose('blur', () => window.dispatchEvent(new Event('blur'))); await lose('Escape entregue à página', () => kd('Escape')); await lose('saída da tela cheia', () => document.exitFullscreen());
    await lose('aba escondida', () => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; });
    let ev; await lose('fechar a aba', () => { ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); }); t('fechar a aba pede confirmação', ev.defaultPrevented); ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); t('pausado, fecha sem perguntar', !ev.defaultPrevented);
    lost = 0; await input.capture(); input.release(); await sleep(10); t('release não avisa de volta', lost === 0 && !lock);

    calls = []; plan = Array(6).fill('NotAllowedError'); let t0 = performance.now(); t('insiste durante a espera do Chrome', await input.capture() && calls.length === 7, `${Math.round(performance.now() - t0)} ms`); input.release(); await sleep(5);
    plan = Array(99).fill('NotAllowedError'); t0 = performance.now(); t('recusado de vez devolve false', (await input.capture()) === false && !lock, `${Math.round(performance.now() - t0)} ms`);
    plan = Array(99).fill('NotAllowedError'); const a = input.capture(), b = input.capture(); t('dois cliques, um pedido', a === b); await sleep(200); input.release(); plan = []; t('cancelar no meio devolve false', (await a) === false && !lock); t('volta a capturar depois', await input.capture()); input.release(); await sleep(5);
    full = null; fsFail = true; t('sem tela cheia ainda joga', await input.capture() && !full); input.release(); await sleep(5); fsFail = false;
    plan = ['old']; t('navegador antigo sem Promise', await input.capture()); input.release(); await sleep(5); plan = ['olderr', 'old']; t('antigo com erro e nova tentativa', await input.capture()); input.release(); await sleep(5);
    canvas.requestPointerLock = undefined; t('sem suporte devolve false', (await input.capture()) === false);
    input.simulate('fire', true); t('simulate', input.isDown('fire') && input.pressed('fire')); input.simulate('fire', false); input.simulateLook(10, 0); t('simulateLook', Math.abs(input.consumeLook().x - 0.022) < 1e-12);
    return T;
  });
  for (const [n, c, i] of out) ok(c, n, i);
  ok(!errors.length, 'sem erro no console', errors.join(' | '));
} finally { await close(); }
console.log(fails ? `${fails} FALHAS` : 'tudo certo'); process.exit(fails ? 1 : 0);
