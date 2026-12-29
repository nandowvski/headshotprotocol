// Teclado e mouse: captura do mouse, tela cheia e estado das ações.
// Convenção de consumeLook(): x positivo = mouse para a direita, y positivo = mouse para baixo (radianos).
import { CONFIG } from './config.js';
import { DEFAULTS, table } from './keys.js';

const BUTTON_CODES = ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4'];
const BUTTON_MASKS = [1, 4, 2, 8, 16]; // bits de event.buttons
const MOVES = new Set(['forward', 'back', 'left', 'right']);
// Teclas presas ao jogo em tela cheia: Ctrl (agachar) + vizinha não pode virar atalho do navegador.
// Com o Escape preso, um toque chega ao jogo (fecha a loja ou abre a pausa) e segurar sai da tela cheia. De fora, de propósito: Tab, Alt, Meta e F4 (para Alt+Tab e Alt+F4 continuarem funcionando).
const FREE = new Set(['Tab']);
const LOCKED = ['Escape', 'Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `Key${c}`),
  ...'0123456789'.split('').flatMap((n) => [`Digit${n}`, `Numpad${n}`]), 'Minus', 'Equal', 'Quote', 'Slash', 'Backquote', 'Backspace',
  'F1', 'F2', 'F3', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'];

const RETRY_FOR = 2600, RETRY_EVERY = 150; // ms: o Chrome recusa por ~1,3 s depois do Esc
const ABSURD = 6000; // contagens num único evento
const SPIKE = 400;   // salto isolado, só no modo sem leitura crua
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createInput({ canvas, bus }) {
  const doc = canvas.ownerDocument, win = doc.defaultView;
  let bind = table(DEFAULTS); // tecla ou botão -> ação
  const down = new Map();    // origem física (tecla/botão/simulação) -> ação
  const counts = Object.create(null); // ação -> quantas origens a seguram
  const edges = new Set();   // apertadas neste quadro
  const move = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  let lookX = 0, lookY = 0, scaleX = CONFIG.mouse.radPerCount * CONFIG.settings.sens, scaleY = scaleX;
  let captured = false, wasFullscreen = false, token = 0, pending = null;
  let raw = false, rawWorks = true, skipMoves = 0, recent = 0;
  let ui = null; // null = jogo | 'cursor' = compra aberta | 'bag' = mochila: o mouse é do cursor e o teclado continua do jogo | 'typing' = chat aberto
  const evMove = { x: 0, y: 0 }, evDigit = { n: 0, ctrl: false }, evClick = { right: false, ctrl: false }, evEsc = { handled: false };
  let soft = 0; // > 0: o Esc fechou uma tela por cima e o mouse está sendo preso de novo (até este instante, em ms)
  let crouchToggle = false, low = false; // agachar por clique: aperta uma vez abaixa, outra vez levanta
  let wheel = 0, wheelAt = 0, pulseAt = -1e9;

  const held = (a) => (counts[a] || 0) > 0;
  function refreshMove() {
    const x = (held('right') ? 1 : 0) - (held('left') ? 1 : 0), y = (held('forward') ? 1 : 0) - (held('back') ? 1 : 0);
    const k = x && y ? Math.SQRT1_2 : 1;
    move.x = x * k; move.y = y * k;
  }
  function press(source, action, edge = true) {
    if (down.has(source)) return;
    down.set(source, action);
    counts[action] = (counts[action] || 0) + 1;
    if (edge) edges.add(action);
    if (edge && action === 'crouch') low = !low;
    if (MOVES.has(action)) refreshMove();
  }
  function lift(source) {
    const action = down.get(source);
    if (!action) return;
    down.delete(source);
    counts[action]--;
    if (MOVES.has(action)) refreshMove();
  }
  function clear() {
    down.clear(); edges.clear();
    for (const a in counts) counts[a] = 0;
    lookX = lookY = wheel = 0;
    refreshMove();
  }

  // ---- Captura -------------------------------------------------------------
  const isLocked = () => doc.pointerLockElement === canvas;
  /** Um pedido de captura. Devolve 'ok', 'unsupported' (sem leitura crua) ou 'no'. */
  function attempt(useRaw) {
    return new Promise((resolve) => {
      let timer = 0, promised = false;
      const done = (v) => {
        clearTimeout(timer);
        doc.removeEventListener('pointerlockchange', change); doc.removeEventListener('pointerlockerror', error);
        resolve(v);
      };
      const change = () => { if (isLocked()) done('ok'); };
      // Navegadores com Promise dizem o motivo nela; o evento só decide nos antigos.
      const error = () => { if (!promised) done('no'); };
      doc.addEventListener('pointerlockchange', change);
      doc.addEventListener('pointerlockerror', error);
      timer = setTimeout(() => done(isLocked() ? 'ok' : 'no'), 1000);
      try {
        const p = useRaw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
        if (p && typeof p.then === 'function') {
          promised = true;
          p.then(() => { if (isLocked()) done('ok'); }, (e) => done(e && e.name === 'NotSupportedError' ? 'unsupported' : 'no'));
        }
      } catch (e) { done(useRaw && e && e.name !== 'NotAllowedError' ? 'unsupported' : 'no'); }
    });
  }
  function goFullscreen() {
    const el = doc.documentElement;
    if (doc.fullscreenElement || !el.requestFullscreen) return Promise.resolve();
    let p;
    try { p = Promise.resolve(el.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); } catch { return Promise.resolve(); }
    return Promise.race([p, wait(1500)]);
  }
  async function doCapture(mine) {
    if (typeof canvas.requestPointerLock !== 'function') return false;
    const start = performance.now();
    // Os dois pedidos saem dentro do mesmo clique; a captura primeiro, porque a tela cheia gasta o gesto do usuário.
    let first = attempt(rawWorks);
    const screen = goFullscreen();
    for (;;) {
      const useRaw = rawWorks;
      const result = await (first || attempt(useRaw));
      first = null;
      if (mine !== token) break;
      if (result === 'unsupported') { rawWorks = false; continue; }
      if (result === 'ok') {
        raw = useRaw;
        await screen; // a troca para tela cheia pode derrubar a captura: só confirma depois dela
        if (mine !== token) break;
        if (isLocked()) { begin(); return true; }
      }
      if (performance.now() - start > RETRY_FOR) return false;
      await wait(RETRY_EVERY);
      if (mine !== token) break;
    }
    if (isLocked()) doc.exitPointerLock(); // cancelado no meio do caminho
    return false;
  }
  function begin() {
    clear();
    captured = true;
    wasFullscreen = !!doc.fullscreenElement;
    skipMoves = 1; recent = 0;
    win.addEventListener('beforeunload', guard);
    try { win.navigator.keyboard?.lock?.([...new Set([...LOCKED, ...Object.keys(bind).filter((k) => !FREE.has(k) && !k.startsWith('Mouse'))])])?.catch?.(() => {}); } catch { /* opcional */ }
  }
  function capture() {
    if (captured && isLocked()) return Promise.resolve(true);
    if (pending) return pending;
    const p = doCapture(++token).catch(() => false);
    pending = p;
    p.then(() => { if (pending === p) pending = null; });
    return p;
  }
  function release() {
    token++; soft = 0; pending = null;
    captured = false; ui = null;
    clear();
    win.removeEventListener('beforeunload', guard);
    try { win.navigator.keyboard?.unlock?.(); } catch { /* opcional */ }
    if (isLocked()) doc.exitPointerLock();
  }
  function lose() {
    if (!captured) return;
    release();
    bus.emit('releaseInput');
  }
  /** Esc com a loja ou o chat aberto: só fecha a tela. Devolve false se não havia nada para fechar. */
  function closeOver() {
    if (!ui) return false;
    evEsc.handled = false; bus.emit('uiEsc', evEsc);
    return evEsc.handled;
  }
  /** O navegador soltou o mouse por causa do Esc. Se ele fechou uma tela, o jogo segue e prende o mouse de novo sozinho. */
  function dropped() {
    if (!captured || isLocked() || soft) return;
    if (!closeOver()) { lose(); return; }
    wasFullscreen = false; const until = soft = performance.now() + 5000;
    const again = () => {
      if (soft !== until || !captured) return;
      if (isLocked()) { soft = 0; skipMoves = 1; return; }
      if (performance.now() > until) { soft = 0; lose(); return; }
      attempt(raw).then(() => setTimeout(again, RETRY_EVERY));
    };
    again();
  }
  function guard(e) { e.preventDefault(); e.returnValue = ''; lose(); }

  // ---- Eventos -------------------------------------------------------------
  const listen = (target, name, fn) => target.addEventListener(name, fn, { capture: true, passive: false });
  const eat = (e) => { if (captured) { e.preventDefault(); e.stopPropagation(); } };
  const altGr = (e) => !!e.getModifierState && e.getModifierState('AltGraph');
  /** Solta modificadores e botões que o sistema diz que já não estão apertados (evento de soltar perdido). */
  function reconcileKeys(e) {
    if (!e.shiftKey) { lift('ShiftLeft'); lift('ShiftRight'); }
    if (!e.ctrlKey) { lift('ControlLeft'); lift('ControlRight'); }
  }
  function reconcileButtons(e) {
    for (let i = 0; i < 5; i++) if (!(e.buttons & BUTTON_MASKS[i])) lift(BUTTON_CODES[i]);
  }
  listen(win, 'keydown', (e) => {
    if (!captured) return;
    if (e.code === 'Escape') { eat(e); if (!e.repeat && !closeOver()) lose(); return; }
    if (soft) attempt(raw);
    if (ui === 'typing') {
      // Enquanto escreve, nenhum atalho do navegador; copiar, colar e afins continuam.
      const shortcut = (e.ctrlKey || e.metaKey) && !altGr(e) && !/^Key[ACVXZ]$/.test(e.code);
      if (shortcut || e.code === 'Tab' || /^F\d/.test(e.code)) e.preventDefault();
      return;
    }
    eat(e);
    if (e.code !== 'ShiftLeft' && e.code !== 'ShiftRight' && e.code !== 'ControlLeft' && e.code !== 'ControlRight') reconcileKeys(e);
    // Teclado brasileiro no Windows: AltGr chega como Ctrl esquerdo + Alt direito. Não é agachar.
    if (e.code === 'AltRight' || altGr(e)) { lift('ControlLeft'); if (e.code === 'ControlLeft') return; }
    const action = bind[e.code];
    const digit = ui === 'cursor' && /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (digit) { if (!e.repeat) { evDigit.n = Number(digit[1]); evDigit.ctrl = e.ctrlKey; bus.emit('uiDigit', evDigit); } return; }
    if (!action || (ui === 'cursor' && action === 'crouch')) return; // com a loja aberta, Ctrl é da compra
    // Repetição automática: só serve para retomar o andar de quem já segurava a tecla ao continuar.
    if (e.repeat && !MOVES.has(action)) return;
    press(e.code, action, !e.repeat);
  });
  listen(win, 'keyup', (e) => {
    if (!captured) return;
    if (ui === 'typing') { lift(e.code); return; }
    eat(e);
    lift(e.code);
    // No macOS, soltar outras teclas com Cmd apertado não gera evento.
    if (e.code === 'MetaLeft' || e.code === 'MetaRight') for (const s of [...down.keys()]) if (!s.startsWith('Mouse')) lift(s);
    reconcileKeys(e);
  });
  listen(win, 'mousedown', (e) => {
    if (!captured) return;
    eat(e);
    if (ui) { if ((ui === 'cursor' || ui === 'bag') && (e.button === 0 || e.button === 2)) { evClick.right = e.button === 2; evClick.ctrl = e.ctrlKey; bus.emit('uiClick', evClick); } return; }
    if (soft) attempt(raw);
    if (e.button === 2 && held('score')) { bus.emit('scoreCursor'); return; } // placar aberto: o botão direito solta o cursor
    const action = bind[BUTTON_CODES[e.button]];
    if (!action) return;
    lift(BUTTON_CODES[e.button]);
    press(BUTTON_CODES[e.button], action);
  });
  listen(win, 'mouseup', (e) => { if (captured) { eat(e); if (ui === 'bag' && e.button === 0) bus.emit('uiRelease', evClick); if (e.button < 5) lift(BUTTON_CODES[e.button]); } });
  listen(win, 'mousemove', (e) => {
    if (!captured || (!isLocked() && !soft)) return;
    reconcileButtons(e);
    if (skipMoves > 0) { skipMoves--; return; }
    const x = e.movementX || 0, y = e.movementY || 0, size = Math.hypot(x, y);
    const before = recent;
    recent = size;
    if (size > ABSURD) return;
    // Sem leitura crua, o Windows às vezes entrega um salto isolado. Dois grandes seguidos são movimento de verdade.
    if (!raw && size > SPIKE && size > 8 * (before + 10)) return;
    if (ui === 'cursor' || ui === 'bag') { evMove.x = x; evMove.y = y; bus.emit('uiMove', evMove); return; }
    lookX += x * scaleX; lookY += y * scaleY;
  });
  listen(win, 'wheel', (e) => {
    if (!captured) return;
    eat(e);
    if (ui) return;
    // Com Shift apertado o navegador manda a roda no eixo X.
    const d = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), now = performance.now();
    if (now - wheelAt > 250 || d * wheel < 0) wheel = 0;
    wheelAt = now; wheel += d;
    if (Math.abs(wheel) < 40 || now - pulseAt < 60) return;
    edges.add(wheel < 0 ? 'wheelUp' : 'wheelDown');
    wheel = 0; pulseAt = now;
  });
  for (const n of ['click', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'selectstart']) listen(win, n, eat);
  doc.addEventListener('pointerlockchange', () => { if (isLocked()) soft = 0; dropped(); });
  doc.addEventListener('fullscreenchange', () => {
    if (!captured) return;
    if (doc.fullscreenElement) wasFullscreen = true; else if (wasFullscreen) { if (ui) dropped(); else if (!soft) lose(); }
  });
  win.addEventListener('blur', lose);
  win.addEventListener('pagehide', lose);
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState !== 'hidden') return;
    if (captured) lose(); else if (pending) release();
  });

  return {
    move,
    isDown: (a) => (crouchToggle && a === 'crouch' ? low : held(a)),
    pressed: (a) => edges.has(a),
    consumeLook() { look.x = lookX; look.y = lookY; lookX = lookY = 0; return look; },
    setSensitivity(x, y = x) { if (x > 0) scaleX = CONFIG.mouse.radPerCount * x; if (y > 0) scaleY = CONFIG.mouse.radPerCount * y; },
    setKeys(keys, actions) { clear(); bind = table(keys, actions); },
    setCrouchToggle(on) { if (on !== crouchToggle) { crouchToggle = on; low = false; } },
    standUp() { low = false; },
    capture,
    release,
    /** Tela por cima do jogo: solta tudo que estava apertado e desvia mouse e teclado. */
    setUi(mode) { if (mode === 'bag' || (ui === 'bag' && !mode)) { for (const c of BUTTON_CODES) lift(c); lookX = lookY = 0; } else clear(); ui = mode; }, // na mochila ninguém para de andar
    exitFullscreen() { if (doc.fullscreenElement && doc.exitFullscreen) Promise.resolve(doc.exitFullscreen()).catch(() => {}); },
    endFrame() { edges.clear(); },
    simulate(action, isDown) {
      const s = `sim:${action}`;
      if (!isDown) lift(s);
      else if (action === 'wheelUp' || action === 'wheelDown') edges.add(action);
      else press(s, action);
    },
    simulateLook(x, y) { lookX += x * scaleX; lookY += y * scaleY; },
  };
}
