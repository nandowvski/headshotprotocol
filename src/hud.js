import * as THREE from 'three';
import { CONFIG } from './config.js';
import { ACTIONS, DEFAULTS, allowed, assign, cleanKeys, keyName } from './keys.js';

const $ = (id) => document.getElementById(id);
const KEY = 'headshot-protocol-settings';
const PARTS = { head: 'Cabeça', torso: 'Tronco', thigh: 'Coxa', arm: 'Braço', leg: 'Perna' };

export function createHud({ bus, camera, onPlay, onRestart, onExit, onSettings }) {
  const settings = { ...CONFIG.settings };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* sem armazenamento */ }
  if (!document.querySelector(`input[name=crossColor][value="${settings.crossColor}"]`)) settings.crossColor = CONFIG.settings.crossColor;
  if (!['cruz', 'ambos', 'ponto'].includes(settings.crossStyle)) settings.crossStyle = CONFIG.settings.crossStyle;
  if (!CONFIG.quality[settings.quality]) settings.quality = CONFIG.settings.quality;

  if (settings.crossSize) { // versão antiga: um tamanho só para tudo
    const k = settings.crossSize; delete settings.crossSize;
    settings.crossW = settings.crossH = Math.round(9 * k); settings.crossThick = Math.max(1, Math.round(1 + k)); settings.crossGap = Math.min(k, 1);
  }
  settings.keys = cleanKeys(settings.keys);
  let gap = -1; // abertura da mira já aplicada
  const fields = { sens: $('sens'), fov: $('fov'), volume: $('volume'), crossW: $('crossW'), crossH: $('crossH'), crossThick: $('crossThick'), crossGap: $('crossGap') };
  const checks = { fps: $('fpsToggle'), autoReload: $('autoReload'), crouchToggle: $('crouchToggle'), scopeToggle: $('scopeToggle'), crossEdge: $('crossEdge') };
  const show = { sens: (v) => v.toFixed(1).replace('.', ','), fov: (v) => `${v}°`, volume: (v) => `${Math.round(v * 100)}%`, crossW: (v) => `${v} px`, crossH: (v) => `${v} px`, crossThick: (v) => `${v} px`, crossGap: (v) => `${Math.round(v * 100)}%` };
  function paintSettings() {
    for (const k in fields) { fields[k].value = settings[k]; $(`${k}Out`).textContent = show[k](Number(settings[k])); }
    document.querySelector(`input[name=quality][value=${settings.quality}]`).checked = true;
    for (const r of document.querySelectorAll('input[name=crossColor]')) r.checked = r.value === settings.crossColor;
    for (const el of document.querySelectorAll('.cross')) { const t = settings.crossThick; el.style.setProperty('--w', `${settings.crossW}px`); el.style.setProperty('--h', `${settings.crossH}px`); el.style.setProperty('--t', `${t}px`); el.style.setProperty('--o', `${-Math.floor(t / 2)}px`); el.style.setProperty('--odd', `${t % 2}px`); el.style.setProperty('--gap', `${Math.round(5 * settings.crossGap)}px`); el.dataset.w = settings.crossW; el.dataset.h = settings.crossH; el.classList.toggle('plain', !settings.crossEdge); el.style.setProperty('--color', settings.crossColor); el.dataset.style = settings.crossStyle; }
    document.querySelector(`input[name=crossStyle][value=${settings.crossStyle}]`).checked = true;
    gap = -1; paintKeys();
    for (const k in checks) checks[k].checked = settings[k];
    $('fps').hidden = !settings.fps;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* sem armazenamento */ } }
  function changed() {
    paintSettings();
    onSettings(settings);
    save();
  }
  for (const k in fields) fields[k].addEventListener('input', () => { settings[k] = Number(fields[k].value); changed(); });
  document.querySelectorAll('input[name=quality]').forEach((r) => r.addEventListener('change', () => { settings.quality = r.value; changed(); }));
  document.querySelectorAll('input[name=crossColor]').forEach((r) => r.addEventListener('change', () => { settings.crossColor = r.value; changed(); }));
  document.querySelectorAll('input[name=crossStyle]').forEach((r) => r.addEventListener('change', () => { settings.crossStyle = r.value; changed(); }));
  for (const k in checks) checks[k].addEventListener('change', () => { settings[k] = checks[k].checked; changed(); });
  // ---------- Troca de teclas ----------
  const keyButtons = {};
  let waiting = null; // ação esperando a tecla nova
  for (const a in ACTIONS) {
    const row = document.createElement('p'), b = document.createElement('button');
    b.type = 'button'; keyButtons[a] = b;
    row.append(ACTIONS[a][0], b); $('keyList').append(row);
    b.addEventListener('click', () => { waiting = a; paintKeys(); });
  }
  function paintKeys() {
    for (const a in keyButtons) { const b = keyButtons[a], w = waiting === a; b.textContent = w ? 'Aperte...' : keyName(settings.keys[a]); b.classList.toggle('wait', w); b.setAttribute('aria-label', `${ACTIONS[a][0]}: ${b.textContent}`); }
    for (const k of document.querySelectorAll('[data-key]')) k.textContent = keyName(settings.keys[k.dataset.key]);
  }
  function take(e, code) {
    if (!waiting) return;
    e.preventDefault(); e.stopPropagation();
    if (code !== 'Escape' && !allowed(code)) return; // continua esperando uma tecla que possa ser usada
    if (code !== 'Escape') assign(settings.keys, waiting, code);
    waiting = null;
    changed();
  }
  addEventListener('keydown', (e) => take(e, e.code), true);
  let swallow = false; // o clique que escolheu um botão do mouse não pode apertar mais nada na tela
  addEventListener('mousedown', (e) => { swallow = !!waiting; take(e, `Mouse${e.button}`); }, true);
  for (const n of ['mouseup', 'click', 'auxclick', 'contextmenu']) addEventListener(n, (e) => { if (!swallow) return; e.preventDefault(); e.stopPropagation(); if (n === 'click' || n === 'auxclick') swallow = false; }, true);
  $('keysReset').addEventListener('click', () => { settings.keys = { ...DEFAULTS }; changed(); });
  /** Telas do menu: home, gear (equipamento), modes (lobby) e options. */
  function showScreen(name) {
    const back = document.body.dataset.screen === 'modes' && name === 'home';
    document.body.dataset.screen = name;
    $('toOptions').setAttribute('aria-expanded', name === 'options');
    if (name === 'modes') $('play').focus({ preventScroll: true }); else if (back) $('toModes').focus({ preventScroll: true });
  }
  $('toOptions').addEventListener('click', () => showScreen(document.body.dataset.screen === 'options' ? 'home' : 'options'));
  $('toModes').addEventListener('click', () => showScreen('modes'));
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => showScreen('home'));
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && !waiting && document.body.dataset.mode === 'menu') showScreen('home'); });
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
  let nextPop = 0, markT = 0, nameT = 0, lastId = '';
  bus.on('hit', (h) => {
    const p = pops[nextPop++ % pops.length];
    p.t = 1.1;
    p.at.copy(h.point);
    p.el.textContent = `${h.character.team === 'ally' ? 'Aliado: ' : ''}${h.blast ? 'Explosão' : PARTS[h.part]} — ${Math.round(h.damage)}${h.walls || h.moving ? ` (${[h.walls && 'varado', h.moving && 'em movimento'].filter(Boolean).join(', ')})` : ''}`;
    p.el.className = h.character.team === 'ally' ? 'ally' : h.part === 'head' ? 'head' : h.killed ? 'down' : '';
    $('marker').className.baseVal = p.el.className;
    markT = h.part === 'head' ? 0.42 : h.killed ? 0.28 : 0.15;
    if (h.character.team === 'ally') return;
    if (!h.killed) return; // aviso só para quem morreu: acertar a cabeça sem matar não é headshot
    if (h.part === 'head' && !h.blast) { heads++; $('headshotText').textContent = heads > 1 ? `Headshot x${heads}` : 'Headshot'; notice(true); }
    else { downs++; if (!heads) { $('headshotText').textContent = downs > 1 ? `Kill x${downs}` : 'Kill'; notice(false); } }
    countKill(h.part === 'head' && !h.blast);
  });

  // ---------- Caveiras: uma por inimigo abatido, vermelha quando foi na cabeça ----------
  let heads = 0; // mortos na cabeça neste quadro: uma bala pode atravessar mais de uma
  let downs = 0; // abatidos sem ser na cabeça neste quadro: a granada pega vários
  function notice(head) { $('headshot').classList.toggle('kill', !head); replay($('headshot')); }
  let kills = 0, killAge = 99;
  function replay(el) { el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
  function countKill(head) {
    kills++; killAge = 0;
    const s = $('skull').content.firstElementChild.cloneNode(true);
    if (head) s.classList.add('head');
    $('skulls').append(s);
    if ($('skulls').childElementCount > 5) $('skulls').firstElementChild.remove();
    text('killCount', kills); flag('kills', 'any', true); flag('kills', 'dim', false);
    bus.emit('streak', { count: kills });
  }

  // ---------- Clarão da flashbang ----------
  let white = 0, whiteFor = 0, whiteMax = 0;
  bus.on('flash', ({ blind, time }) => { if (blind > 0.05 && time > white) { white = whiteFor = time; whiteMax = Math.min(1, blind * 1.25); } });
  let warnT = 0;
  bus.on('noGrenade', () => { warnT = 1.8; });

  let frames = 0, busy = 0, since = 0;
  return {
    settings, save, showScreen,
    start() { changed(); },
    setNotice(t) { document.querySelectorAll('.notice').forEach((n) => { n.textContent = t; n.hidden = !t; }); },
    setMode(mode) {
      document.body.dataset.mode = mode;
      waiting = null; showScreen('home'); paintKeys();
      if (mode !== 'playing') $(mode === 'paused' ? 'pause' : 'menu').append($('options'));
      if (mode === 'playing') document.activeElement?.blur();
      else if (mode === 'paused') $('resume').focus({ preventScroll: true });
    },
    reset() { for (const p of pops) { p.t = 0; p.el.style.opacity = 0; } markT = warnT = white = kills = 0; lastId = ''; $('skulls').replaceChildren(); $('headshot').classList.remove('go'); flag('kills', 'any', false); text('killCount', 0); $('white').style.opacity = 0; },
    update(dt, w, pl) {
      if (w.id !== lastId) { lastId = w.id; nameT = 1.6; text('wname', w.name); text('bigName', w.name); }
      nameT -= dt; markT -= dt;
      heads = downs = 0; killAge += dt; warnT -= dt;
      if (killAge > 5) flag('kills', 'dim', true);
      if (white > 0) {
        white = Math.max(0, white - dt);
        const k = Math.min(1, white / (whiteFor * 0.6)); // cheio no começo, some aos poucos no fim
        $('white').style.opacity = (whiteMax * k * k * (3 - 2 * k)).toFixed(3);
      }
      flag('bigName', 'on', nameT > 0);
      flag('marker', 'on', markT > 0);
      text('hp', Math.ceil(pl.health));
      const isGun = w.kind === 'gun';
      flag('ammo', 'knife', w.kind === 'knife'); flag('ammo', 'single', w.kind === 'grenade');
      if (w.kind !== 'knife') { text('mag', w.infinite && w.kind === 'grenade' ? '∞' : w.mag); text('reserve', w.infinite ? '∞' : w.reserve); }
      flag('ammo', 'low', isGun && w.mag <= CONFIG.weapons[w.id].mag * 0.25);
      const empty = isGun && w.mag === 0 && w.action !== 'reload' && !(settings.autoReload && w.reserve > 0);
      flag('hint', 'on', empty || warnT > 0);
      if (warnT > 0) text('hint', `Acabou. Aperte ${keyName(settings.keys.buy)} para pegar mais.`);
      else if (empty) text('hint', w.reserve > 0 ? `Pressione ${keyName(settings.keys.reload)} para recarregar` : 'Sem munição');
      flag('scope', 'on', w.scoped);
      flag('cross', 'off', w.scoped || (isGun && w.ads > 0.7));
      const px = isGun ? Math.tan(w.spread) / Math.tan((camera.fov * Math.PI) / 360) * (innerHeight / 2) : 5;
      const g = Math.round(Math.min(Math.max(px, 3) * settings.crossGap, innerHeight * 0.3)); // pixel inteiro: linha sempre nítida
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
