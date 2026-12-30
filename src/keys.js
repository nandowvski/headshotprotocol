// Ações do jogo e as teclas de cada uma. O jogador troca a principal nas configurações; as extras valem enquanto ninguém usar a mesma tecla.
export const ACTIONS = {
  forward: ['Frente', 'KeyW', 'ArrowUp'], back: ['Trás', 'KeyS', 'ArrowDown'], left: ['Esquerda', 'KeyA', 'ArrowLeft'], right: ['Direita', 'KeyD', 'ArrowRight'],
  jump: ['Pular', 'Space'], crouch: ['Agachar', 'ControlLeft', 'ControlRight', 'KeyC'], walk: ['Andar sem barulho', 'ShiftLeft', 'ShiftRight'],
  fire: ['Atirar', 'Mouse0'], alt: ['Mirar / golpe forte', 'Mouse2'], reload: ['Recarregar', 'KeyR'], inspect: ['Inspecionar a arma', 'KeyF'],
  slot1: ['Arma principal', 'Digit1', 'Numpad1'], slot2: ['Pistola', 'Digit2', 'Numpad2'], slot3: ['Faca', 'Digit3', 'Numpad3'],
  slot4: ['Lançar granada (de novo troca)', 'Digit4', 'Numpad4'], slot5: ['Flashbang direto', 'Digit5', 'Numpad5'], slot6: ['C4', 'Digit6', 'Numpad6'], slot7: ['Smoke direto', 'Digit7', 'Numpad7'], last: ['Arma anterior', 'KeyQ'],
  use: ['Plantar, desarmar, trocar arma', 'KeyE'], drop: ['Soltar o que está na mão', 'KeyG'],
  buy: ['Comprar armas', 'KeyB'], score: ['Placar', 'Tab'], chatTeam: ['Chat da equipe', 'KeyY'], chatAll: ['Chat geral', 'KeyT'],
};
/** Teclas do Battle Royale: um conjunto à parte, com a própria guia nas configurações. */
const same = (...l) => Object.fromEntries(l.map((a) => [a, ACTIONS[a]]));
export const ACTIONS_BR = {
  ...same('forward', 'back', 'left', 'right', 'jump', 'crouch', 'walk', 'fire', 'alt', 'reload'), use: ['Pegar, abrir, levantar aliado', 'KeyE'], bag: ['Mochila', 'Tab'], map: ['Mapa grande', 'KeyM'], prone: ['Deitar e levantar', 'KeyZ'], inspect: ['Pular, paraquedas, aparelho de ressurreição', 'KeyF'], free: ['Olhar em volta', 'AltLeft'],
  slot1: ['Arma 1', 'Digit1', 'Numpad1'], slot2: ['Arma 2', 'Digit2', 'Numpad2'], slot3: ['Faca ou punhos', 'Digit3', 'Numpad3'], last: ['Arma anterior', 'KeyQ'], drop: ['Soltar a arma da mão', 'KeyG'],
  nade: ['Lançar granada (de novo troca)', 'Digit4', 'Numpad4'], heal: ['Bandagens (usa a melhor para a hora)', 'Digit5', 'Numpad5'], boost: ['Energético', 'Digit6', 'Numpad6'], slot7: ['Kit médico', 'Digit7', 'Numpad7'], score: ['Placar', 'KeyL'], ping: ['Marcar lugar ou inimigo', 'Mouse1'], chatAll: ['Chat', 'KeyT'],
};
export const DEFAULTS_BR = Object.fromEntries(Object.entries(ACTIONS_BR).map(([a, v]) => [a, v[1]]));
export const DEFAULTS = Object.fromEntries(Object.entries(ACTIONS).map(([a, v]) => [a, v[1]]));

/** Até 29/12 o Battle Royale usava 4 energético, 5 bandagem e 6 avançada: quem tinha escolhido outra tecla para eles continua com ela. */
export function moveKeysBR(s) {
  if (!s || typeof s !== 'object' || 'boost' in s || !('slot4' in s)) return s;
  const { slot4, slot5, slot6, ...rest } = s; if (slot4 !== 'Digit4') rest.boost = slot4; if (slot5 !== 'Digit5') rest.heal = slot5; return rest;
}
/** Completa e limpa o que veio do navegador. Tecla repetida ou desconhecida volta ao padrão. */
export function cleanKeys(saved, base = DEFAULTS) {
  const keys = { ...base };
  for (const a in keys) if (allowed(saved?.[a])) keys[a] = saved[a];
  // Ação nova cuja tecla padrão a pessoa já usa em outra coisa: vai para uma tecla livre, sem mexer no que ela escolheu.
  const used = () => Object.values(keys);
  for (const a in keys) if (saved && !(a in saved) && used().filter((k) => k === keys[a]).length > 1) keys[a] = [...'GHJKLZXVNMUIOP'].map((c) => `Key${c}`).find((k) => !used().includes(k)) ?? keys[a];
  return new Set(Object.values(keys)).size === Object.keys(keys).length ? keys : { ...base };
}
/** Esc sempre pausa, e as teclas do sistema e do navegador não podem virar controle. */
export const allowed = (code) => typeof code === 'string' && /^[A-Z][A-Za-z]*\d*$/.test(code) && !/^(Escape|Meta.*|F\d+|Unidentified|PrintScreen|ContextMenu|Alt.*)$/.test(code);

/** Troca a tecla de uma ação; se já era de outra, as duas se invertem. */
export function assign(keys, action, code) {
  for (const a in keys) if (a !== action && keys[a] === code) keys[a] = keys[action];
  keys[action] = code;
}
/** Tabela tecla -> ação usada pelo jogo. */
export function table(keys, actions = ACTIONS) {
  const map = {};
  for (const a in actions) for (const extra of actions[a].slice(2)) map[extra] = a;
  for (const a in keys) map[keys[a]] = a;
  return map;
}

const NAMES = {
  Space: 'Espaço', ControlLeft: 'Ctrl', ControlRight: 'Ctrl direito', ShiftLeft: 'Shift', ShiftRight: 'Shift direito', Tab: 'Tab', AltLeft: 'Alt', CapsLock: 'Caps', Enter: 'Enter', Backspace: 'Apagar',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Botão esquerdo', Mouse1: 'Botão do meio', Mouse2: 'Botão direito', Mouse3: 'Lateral 1', Mouse4: 'Lateral 2',
  Comma: ',', Period: '.', Semicolon: 'Ç', Quote: '~', Slash: ';', Backquote: "'", BracketLeft: '´', BracketRight: '[', Backslash: ']', IntlBackslash: '\\', IntlRo: '/', Minus: '-', Equal: '=',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num ,',
};
export const keyName = (code) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
