import * as THREE from 'three';
import { CONFIG } from './config.js';

const $ = (id) => document.getElementById(id);
const KEY = 'headshot-protocol-settings';
const PARTS = { head: 'Cabeça', torso: 'Tronco', arm: 'Braço', leg: 'Perna' };

export function createHud({ bus, camera, onPlay, onRestart, onExit, onSettings }) {
  const settings = { ...CONFIG.settings };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* sem armazenamento */ }
  if (!document.querySelector(`input[name=crossColor][value="${settings.crossColor}"]`)) settings.crossColor = CONFIG.settings.crossColor;
  if (!CONFIG.quality[settings.quality]) settings.quality = CONFIG.settings.quality;

  const fields = { sens: $('sens'), fov: $('fov'), volume: $('volume'), crossSize: $('crossSize') };
  const show = { sens: (v) => v.toFixed(1).replace('.', ','), fov: (v) => `${v}°`, volume: (v) => `${Math.round(v * 100)}%`, crossSize: (v) => `${Math.round(v * 100)}%` };
  function paintSettings() {
    for (const k in fields) { fields[k].value = settings[k]; $(`${k}Out`).textContent = show[k](Number(settings[k])); }
    document.querySelector(`input[name=quality][value=${settings.quality}]`).checked = true;
    for (const r of document.querySelectorAll('input[name=crossColor]')) r.checked = r.value === settings.crossColor;
    for (const el of document.querySelectorAll('.cross')) { el.style.setProperty('--size', settings.crossSize); el.style.setProperty('--color', settings.crossColor); }
    $('fpsToggle').checked = settings.fps;
    $('fps').hidden = !settings.fps;
  }
  function changed() {
    paintSettings();
    onSettings(settings);
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* sem armazenamento */ }
  }
  for (const k in fields) fields[k].addEventListener('input', () => { settings[k] = Number(fields[k].value); changed(); });
  document.querySelectorAll('input[name=quality]').forEach((r) => r.addEventListener('change', () => { settings.quality = r.value; changed(); }));
  document.querySelectorAll('input[name=crossColor]').forEach((r) => r.addEventListener('change', () => { settings.crossColor = r.value; changed(); }));
  $('fpsToggle').addEventListener('change', (e) => { settings.fps = e.target.checked; changed(); });
  $('play').addEventListener('click', onPlay);
  $('resume').addEventListener('click', onPlay);
  $('restart').addEventListener('click', onRestart);
  $('exit').addEventListener('click', onExit);

  // Só toca no DOM quando o valor muda.
  const shown = new Map();
  const text = (id, v) => { if (shown.get(id) !== v) { shown.set(id, v); $(id).textContent = v; } };
  const flag = (id, cls, v) => { const k = `${id}.${cls}`; if (shown.get(k) !== v) { shown.set(k, v); $(id).classList.toggle(cls, v); } };

  // Números de dano: conjunto fixo de elementos reaproveitados.
  const pops = Array.from({ length: 14 }, () => { const el = document.createElement('span'); $('pops').append(el); return { el, t: 0, at: new THREE.Vector3() }; });
  const proj = new THREE.Vector3();
  let nextPop = 0, markT = 0, nameT = 0, lastId = '', gap = -1;
  bus.on('hit', (h) => {
    const p = pops[nextPop++ % pops.length];
    p.t = 1.1;
    p.at.copy(h.point);
    p.el.textContent = `${h.character.team === 'ally' ? 'Aliado: ' : ''}${PARTS[h.part]} — ${Math.round(h.damage)}`;
    p.el.className = h.character.team === 'ally' ? 'ally' : h.part === 'head' ? 'head' : h.killed ? 'down' : '';
    $('marker').className.baseVal = p.el.className;
    markT = h.killed ? 0.28 : 0.15;
  });

  let frames = 0, busy = 0, since = 0;
  return {
    settings,
    start() { changed(); },
    setNotice(t) { document.querySelectorAll('.notice').forEach((n) => { n.textContent = t; n.hidden = !t; }); },
    setMode(mode) {
      document.body.dataset.mode = mode;
      if (mode === 'playing') document.activeElement?.blur();
      else $(mode === 'paused' ? 'resume' : 'play').focus({ preventScroll: true });
    },
    reset() { for (const p of pops) { p.t = 0; p.el.style.opacity = 0; } markT = 0; lastId = ''; },
    update(dt, w, pl) {
      if (w.id !== lastId) { lastId = w.id; nameT = 1.6; text('wname', w.name); text('bigName', w.name); }
      nameT -= dt; markT -= dt;
      flag('bigName', 'on', nameT > 0);
      flag('marker', 'on', markT > 0);
      text('hp', Math.ceil(pl.health));
      const isGun = w.kind === 'gun';
      flag('ammo', 'knife', !isGun);
      if (isGun) { text('mag', w.mag); text('reserve', w.reserve); }
      flag('ammo', 'low', isGun && w.mag <= CONFIG.weapons[w.id].mag * 0.25);
      const empty = isGun && w.mag === 0 && w.action !== 'reload';
      flag('hint', 'on', empty);
      if (empty) text('hint', w.reserve > 0 ? 'Pressione R para recarregar' : 'Sem munição');
      flag('scope', 'on', w.scoped);
      flag('cross', 'off', w.scoped || (isGun && w.ads > 0.7));
      const px = isGun ? Math.tan(w.spread) / Math.tan((camera.fov * Math.PI) / 360) * (innerHeight / 2) : 5;
      const g = Math.round(Math.min(Math.max(px, 3), innerHeight * 0.3) * 2) / 2;
      if (g !== gap) { gap = g; $('cross').style.setProperty('--gap', `${g}px`); }
      for (const p of pops) {
        if (p.t <= 0) continue;
        p.t -= dt;
        p.at.y += dt * 0.55;
        proj.copy(p.at).project(camera);
        const vis = p.t > 0 && proj.z < 1;
        p.el.style.opacity = vis ? Math.min(1, p.t * 3) : 0;
        if (vis) p.el.style.transform = `translate(${((proj.x + 1) / 2 * innerWidth + 18).toFixed(1)}px,${((1 - proj.y) / 2 * innerHeight).toFixed(1)}px)`;
      }
    },
    // Contador: quadros por segundo e quanto o jogo gasta por quadro (o navegador trava o FPS no Hz do monitor).
    frame(now, ms) {
      frames++; busy += ms;
      if (now - since < 500) return;
      if (settings.fps) text('fps', `${Math.round(frames * 1000 / (now - since))} FPS · ${(busy / frames).toFixed(1).replace('.', ',')} ms`);
      since = now; frames = 0; busy = 0;
    },
  };
}
