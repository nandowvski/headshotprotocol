// Desenho do teclado e do mouse nas configurações: mostra o que cada tecla faz e deixa escolher com um clique.
import { keyName } from './keys.js';
const L = (s) => [...s].map((c) => (/\d/.test(c) ? `Digit${c}` : `Key${c}`));
// Cada item: código, ou [código, largura, texto]. Código começando com "-" é tecla que o jogo não pode usar.
const ROWS = [
  ['Backquote', ...L('1234567890'), 'Minus', 'Equal', ['Backspace', 2]],
  [['Tab', 1.5], ...L('QWERTYUIOP'), 'BracketLeft', 'BracketRight', ['Enter', 1.5]],
  [['CapsLock', 1.75], ...L('ASDFGHJKL'), 'Semicolon', 'Quote', 'Backslash', ['Enter', 1.25, '']],
  [['ShiftLeft', 1.25], 'IntlBackslash', ...L('ZXCVBNM'), 'Comma', 'Period', 'Slash', 'IntlRo', ['ShiftRight', 1.75, 'Shift']],
  [['ControlLeft', 1.5], ['-Win', 1.25, 'Win'], ['AltLeft', 1.25], ['Space', 6.75], ['-AltGr', 1.25, 'AltGr'], ['-Menu', 1.25, 'Menu'], ['ControlRight', 1.75, 'Ctrl']],
];
const ARROWS = [['', 'ArrowUp', ''], ['ArrowLeft', 'ArrowDown', 'ArrowRight']];
const PAD = [['Numpad7', 'Numpad8', 'Numpad9', 'NumpadDivide'], ['Numpad4', 'Numpad5', 'Numpad6', 'NumpadMultiply'], ['Numpad1', 'Numpad2', 'Numpad3', 'NumpadSubtract'], [['Numpad0', 2], 'NumpadDecimal', 'NumpadAdd']];
const MOUSE = [['Mouse0', 'Esquerdo'], ['Mouse1', 'Meio'], ['Mouse2', 'Direito'], ['Mouse4', 'Lateral 2'], ['Mouse3', 'Lateral 1']];

/** pick(code): clicaram numa tecla do desenho. text(code): frase do que ela faz, para a linha de baixo. */
export function createKeymap(root, { pick, text }) {
  const keys = [], el = (cls, ...kids) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };
  const say = document.createElement('p'); say.className = 'kbSay'; say.setAttribute('role', 'status');
  let rest = '';
  function key(k) {
    const [raw, size = 1, label] = Array.isArray(k) ? k : [k]; if (!raw) return el('gap');
    const off = raw[0] === '-', code = off ? raw.slice(1) : raw, b = document.createElement('button'); b.type = 'button'; b.dataset.code = code; b.style.flexGrow = size; b.disabled = off;
    b.textContent = label ?? keyName(code).replace(/^Num /, ''); if (off) return b;
    b.addEventListener('click', () => pick(code)); b.addEventListener('pointerenter', () => { say.textContent = text(code); }); b.addEventListener('pointerleave', () => { say.textContent = rest; });
    b.addEventListener('focus', () => { say.textContent = text(code); }); keys.push({ code, b }); return b;
  }
  const block = (cls, rows) => el(cls, ...rows.map((r) => el('kbRow', ...r.map(key))));
  const mouse = el('kbMouse', ...MOUSE.map(([c, n]) => { const b = key([c, 1, n]); b.classList.add(c); return b; }));
  root.append(block('kbMain', ROWS), el('kbUnder', mouse, block('kbArrows', ARROWS), block('kbPad', PAD)), say);
  return {
    /** main: tecla principal de cada ação em uso; map: tudo o que faz alguma coisa; chosen: tecla da ação escolhida; can: se pode ser usada. */
    paint({ main, map, chosen, waiting, can, line }) {
      rest = line; say.textContent = line; root.classList.toggle('pick', waiting);
      for (const { code, b } of keys) { b.classList.toggle('used', main.has(code)); b.classList.toggle('extra', !main.has(code) && code in map); b.classList.toggle('chosen', code === chosen); b.disabled = !can(code); b.setAttribute('aria-label', text(code)); }
    },
  };
}
