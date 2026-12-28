// Música do menu: toca em volta das telas do menu, some quando a partida começa e troca de faixa sozinha.
const TRACKS = ['sons/calma-1.mp3', 'sons/calma-2.mp3'];
const PAUSE = 2.5; // segundos de silêncio entre uma faixa e outra

export function createMusic({ bus, base = '', Player = globalThis.Audio } = {}) {
  let el = null, track = 0, level = 0, gain = 0, target = 0, wanted = true, allowed = true, timer = 0, last = 0, wait = 0;
  const audible = () => allowed && wanted && level > 0 && !document.hidden;
  function load() {
    el = new Player(); el.preload = 'auto'; el.volume = 0; el.src = base + TRACKS[track];
    el.addEventListener('ended', () => { track = (track + 1) % TRACKS.length; el = null; wait = performance.now() + PAUSE * 1000; run(); });
    el.addEventListener('error', () => { el = null; allowed = false; }); // sem a faixa, o menu fica só com os botões
  }
  function run() { if (!timer) { last = performance.now(); timer = setInterval(tick, 50); } }
  function tick() {
    const now = performance.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
    target = audible() ? level : 0;
    if (target > 0 && now >= wait) {
      if (!el) load();
      if (el.paused) { const mine = el; mine.play()?.then?.(() => bus.emit('soundAllowed', {}), (e) => { if (e?.name === 'NotAllowedError' && allowed) { allowed = false; bus.emit('soundBlocked', {}); } }); }
    }
    const speed = target > gain ? 0.5 : wanted ? 2 : 1.1; // entra devagar; some em menos de um segundo quando a partida começa
    gain = target > gain ? Math.min(target, gain + speed * dt) : Math.max(target, gain - speed * dt);
    if (el) el.volume = Math.min(1, gain);
    if (gain === target && !(target > 0 && !el)) { if (!target && el && !el.paused) el.pause(); clearInterval(timer); timer = 0; }
  }
  // Tenta desde a primeira tela. Se o navegador só deixa tocar depois de um clique ou tecla, a página pede um (soundBlocked).
  const wake = () => { if (allowed) return; allowed = true; run(); };
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', run);
  bus.on('ui', ({ kind }) => { if (kind === 'start' || kind === 'resume') wanted = false; else if (kind === 'menu') wanted = true; else return; run(); });
  return {
    /** geral e musica de 0 a 1, como nas configurações. */
    setVolume(all, music) { const v = (Math.min(1, Math.max(0, all)) * Math.min(1, Math.max(0, music))) ** 1.5; if (v === level) return; level = v; run(); },
    state: () => ({ playing: !!el && !el.paused, volume: el ? el.volume : 0, track, target }),
  };
}
