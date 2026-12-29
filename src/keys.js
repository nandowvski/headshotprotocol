// Ações do jogo e as teclas de cada uma. O jogador troca a principal nas configurações; as extras valem enquanto ninguém usar a mesma tecla.
export const ACTIONS = {
  forward: ['Frente', 'KeyW', 'ArrowUp'], back: ['Trás', 'KeyS', 'ArrowDown'], left: ['Esquerda', 'KeyA', 'ArrowLeft'], right: ['Direita', 'KeyD', 'ArrowRight'],
  jump: ['Pular', 'Space'], crouch: ['Agachar', 'ControlLeft', 'ControlRight', 'KeyC'], walk: ['Andar sem barulho', 'ShiftLeft', 'ShiftRight'],
  fire: ['Atirar', 'Mouse0'], alt: ['Mirar / golpe forte', 'Mouse2'], reload: ['Recarregar', 'KeyR'], inspect: ['Inspecionar a arma', 'KeyF'],
  slot1: ['Arma principal', 'Digit1', 'Numpad1'], slot2: ['Pistola', 'Digit2', 'Numpad2'], slot3: ['Faca', 'Digit3', 'Numpad3'],
  slot4: ['Granadas (de novo troca)', 'Digit4', 'Numpad4'], slot5: ['Flashbang direto', 'Digit5', 'Numpad5'], slot6: ['C4', 'Digit6', 'Numpad6'], slot7: ['Smoke direto', 'Digit7', 'Numpad7'], last: ['Arma anterior', 'KeyQ'],
  use: ['Plantar, desarmar, trocar arma', 'KeyE'], drop: ['Soltar o que está na mão', 'KeyG'],
  free: ['Olhar em volta (Battle Royale)', 'AltLeft'], ping: ['Marcar para a equipe (Battle Royale)', 'KeyZ'], map: ['Mapa grande (Battle Royale)', 'KeyM'],
  buy: ['Comprar armas', 'KeyB'], score: ['Placar', 'Tab'], chatTeam: ['Chat da equipe', 'KeyY'], chatAll: ['Chat geral', 'KeyT'],
};
export const DEFAULTS = Object.fromEntries(Object.entries(ACTIONS).map(([a, v]) => [a, v[1]]));

/** Completa e limpa o que veio do navegador. Tecla repetida ou desconhecida volta ao padrão. */
export function cleanKeys(saved) {
  const keys = { ...DEFAULTS };
  for (const a in keys) if (allowed(saved?.[a])) keys[a] = saved[a];
  // Ação nova cuja tecla padrão a pessoa já usa em outra coisa: vai para uma tecla livre, sem mexer no que ela escolheu.
  const used = () => Object.values(keys);
  for (const a in keys) if (saved && !(a in saved) && used().filter((k) => k === keys[a]).length > 1) keys[a] = [...'GHJKLZXVNMUIOP'].map((c) => `Key${c}`).find((k) => !used().includes(k)) ?? keys[a];
  return new Set(Object.values(keys)).size === Object.keys(keys).length ? keys : { ...DEFAULTS };
}
/** Esc sempre pausa, e as teclas do sistema e do navegador não podem virar controle. */
export const allowed = (code) => typeof code === 'string' && /^[A-Z][A-Za-z]*\d*$/.test(code) && !/^(Escape|Meta.*|F\d+|Unidentified|PrintScreen|ContextMenu|Alt.*)$/.test(code);

/** Troca a tecla de uma ação; se já era de outra, as duas se invertem. */
export function assign(keys, action, code) {
  for (const a in keys) if (a !== action && keys[a] === code) keys[a] = keys[action];
  keys[action] = code;
}
/** Tabela tecla -> ação usada pelo jogo. */
export function table(keys) {
  const map = {};
  for (const a in ACTIONS) for (const extra of ACTIONS[a].slice(2)) map[extra] = a;
  for (const a in keys) map[keys[a]] = a;
  return map;
}

const NAMES = {
  Space: 'Espaço', ControlLeft: 'Ctrl', ControlRight: 'Ctrl direito', ShiftLeft: 'Shift', ShiftRight: 'Shift direito', Tab: 'Tab', CapsLock: 'Caps', Enter: 'Enter', Backspace: 'Apagar',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Botão esquerdo', Mouse1: 'Botão do meio', Mouse2: 'Botão direito', Mouse3: 'Lateral 1', Mouse4: 'Lateral 2',
  Comma: ',', Period: '.', Semicolon: 'Ç', Quote: '~', Slash: ';', Backquote: "'", BracketLeft: '´', BracketRight: '[', Backslash: ']', IntlBackslash: '\\', IntlRo: '/', Minus: '-', Equal: '=',
};
export const keyName = (code) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
