// Som dos botões: que som é de cada um, ao passar o mouse e ao clicar.
const KINDS = [ // o primeiro que combinar vale
  ['#toModes, #playBomb, #startRoom, #again, #resume, #restart', 'jogar'], ['.mode', 'modo'], ['#ready', 'pronto'],
  ['#exit, #leave, #leaveRoom, #backRoom, #offlineGo', 'sair'], ['[data-back], #friendsBack, #newsNo', 'voltar'],
  ['#toFriends, #roomFriends, #friends button, #callList button', 'amigos'], ['.go, #copyCode, button[type=submit]', 'confirmar'],
  ['#toOptions, #keysReset, #keyList button, #keyListBR button, .keyTabs button', 'config'], ['.tabs button, [data-side]', 'aba'], ['[data-slot], [data-id], #kitMenu button, .gear button, #shopCols button', 'arma'],
  ['input[type=range], input[type=checkbox], input[type=radio], select', 'opcao'], ['button, summary, a[href]', 'geral'],
];
const TARGET = 'button, a[href], summary, select, label, input[type=range], input[type=checkbox], input[type=radio]';
const NOTES = [0, 2, 4, 7, 9, -3, -5]; // semitons: os vizinhos formam uma escala que combina com a música

export function soundOf(el) {
  if (el.tagName === 'LABEL') { el = el.control; if (!el || !/^(checkbox|radio)$/.test(el.type)) return null; }
  if (el.disabled) return null;
  const kind = KINDS.find(([q]) => el.matches(q))?.[1]; if (!kind) return null;
  const key = el.type === 'radio' ? [...document.getElementsByName(el.name)].indexOf(el) : [...(el.closest('li')?.parentElement ?? el.parentElement).children].indexOf(el.closest('li') ?? el);
  if (kind === 'arma') return { kind, rate: 1 }; // lista comprida: o mesmo toque curto em todas
  return { kind, rate: 2 ** (NOTES[Math.max(0, key) % NOTES.length] / 12) };
}
export function listenButtons(play, unlock) {
  let over = null, at = 0;
  function touch(el, click) {
    const s = el && soundOf(el); if (!s) return;
    if (!click && performance.now() - at < 35) return; // o mouse varrendo uma lista não vira metralhadora
    at = performance.now(); play(`menu.${s.kind}.${click ? 'clica' : 'passa'}`, s.rate);
  }
  addEventListener('pointerdown', unlock, { capture: true, passive: true }); addEventListener('keydown', unlock, { capture: true, passive: true });
  document.addEventListener('pointerover', (e) => { const el = e.target.closest?.(TARGET) ?? null; if (el === over) return; over = el; if (el && e.pointerType !== 'touch') touch(el, false); }, { passive: true });
  document.addEventListener('click', (e) => { const el = e.target.closest?.(TARGET); if (el && el.tagName !== 'LABEL' && el.type !== 'range') touch(el, true); }, { capture: true, passive: true }); // o rótulo repete o clique na própria caixa
  return { touch };
}
