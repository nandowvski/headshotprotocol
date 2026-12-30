// Dificuldade dos bots do Battle Royale: a escolha fica guardada neste computador e vale na partida contra bots e na sala que a pessoa cria (os bots rodam em quem é o dono).
const KEY = 'headshot-protocol-br-bots';
/** aim: pontaria contra pessoas; far: quanto a distância atrapalha; react: demora para reagir e pausa entre rajadas; head: chance de ser na cabeça; sight: m que enxerga. */
export const LEVELS = {
  facil: { aim: 1, far: 130, react: 1, head: 0.06, sight: 62 }, medio: { aim: 1.3, far: 165, react: 0.74, head: 0.09, sight: 74 },
  dificil: { aim: 1.65, far: 210, react: 0.5, head: 0.13, sight: 88 }, tryhard: { aim: 2.05, far: 280, react: 0.3, head: 0.19, sight: 102 },
};
let now = 'facil'; try { const v = localStorage.getItem(KEY); if (Object.hasOwn(LEVELS, v)) now = v; } catch { /* sem armazenamento */ }
export const botLevel = () => LEVELS[now];
/** Liga os botões do menu e da sala: um acompanha o outro. */
export function wireLevel() {
  const all = [...document.querySelectorAll('input[name=brLevel],input[name=roomBrLevel]')], show = () => { for (const e of all) e.checked = e.value === now; };
  for (const e of all) e.addEventListener('change', () => { if (!e.checked || !Object.hasOwn(LEVELS, e.value)) return; now = e.value; try { localStorage.setItem(KEY, now); } catch { /* sem armazenamento */ } show(); });
  show();
}
