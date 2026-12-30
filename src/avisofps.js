// Aviso discreto de FPS baixo, com o caminho para diminuir a qualidade. Só durante a partida, e nunca no Baixo, que já é a mais leve.
const LOW = 50, SETTLE = 8, WINDOW = 6, SHOW = 10, AGAIN = 180; // FPS; s de folga ao começar; s de média; s na tela; s até poder repetir

export function createSlowNotice(el, { active, quality }) {
  let playing = 0, frames = 0, sum = 0, left = 0, wait = 0, last = 0, seen = '';
  const clear = () => { frames = 0; sum = 0; };
  const show = (on) => { left = on ? SHOW : 0; el.classList.toggle('on', on); };
  return {
    /** Uma vez por quadro, com o relógio em ms. */
    frame(now) {
      const dt = (now - last) / 1000; last = now;
      if (seen !== quality()) { seen = quality(); playing = 0; clear(); if (left) show(false); } // acabou de trocar: dá tempo de preparar
      if (dt > 1 || dt <= 0) { clear(); return; } // aba escondida ou volta de uma pausa do navegador
      if (wait > 0) wait -= dt;
      if (left > 0 && (left -= dt) <= 0) show(false);
      if (!active()) { playing = 0; clear(); if (left) show(false); return; }
      playing += dt;
      if (playing < SETTLE || wait > 0 || seen === 'baixo') return;
      frames++; sum += dt;
      if (sum < WINDOW) return;
      if (frames / sum < LOW) { show(true); wait = AGAIN; }
      clear();
    },
  };
}
