import { createSlowNotice } from './avisofps.js';
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { ACTIONS, ACTIONS_BR, DEFAULTS, DEFAULTS_BR, allowed, assign, cleanKeys, keyName, moveKeysBR, table } from './keys.js';
import { createKeymap } from './keymap.js';
import { cash } from './info.js';
import { createMapDemo, createMinimap } from './minimap.js';
import { HOW } from './ballistics.js';
import { createDamageReport } from './dano.js';
import { createCollateral } from './colateral.js';

const $ = (id) => document.getElementById(id);
const KEY = 'headshot-protocol-settings';
const PARTS = { head: 'Cabeça', torso: 'Tronco', thigh: 'Coxa', arm: 'Braço', leg: 'Perna' };

const LATER = { use: 'KeyE', drop: 'KeyG' }; // valem se keys.js ainda não tiver a ação
const LOW = 35; // vida em que os cantos da tela começam a ficar vermelhos
const SIDES = { tr: 'TR', ct: 'CT' };
const mine = (h) => h.by === undefined || h.by === 'player'; // null: a C4

export function createHud({ bus, camera, onPlay, onRestart, onExit, onSettings }) {
  const settings = { mapZoom: 1, mapTurn: true, mapRight: false, side: 'tr', level: 'medio', ...CONFIG.settings };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* sem armazenamento */ }
  if (!document.querySelector(`input[name=crossColor][value="${settings.crossColor}"]`)) settings.crossColor = CONFIG.settings.crossColor;
  if (!['cruz', 'ambos', 'ponto'].includes(settings.crossStyle)) settings.crossStyle = CONFIG.settings.crossStyle;
  if (settings.crossMove !== 'fixa') settings.crossMove = 'abre';
  if (!CONFIG.quality[settings.quality]) settings.quality = CONFIG.settings.quality;
  // Todos começam no Alto. O Médio antigo podia ser só o padrão, gravado sem a pessoa escolher: sobe uma vez. Depois vale a escolha dela.
  if (!settings.qualityPicked && settings.quality === 'medio') settings.quality = CONFIG.settings.quality;

  if (settings.crossSize) { // versão antiga: um tamanho só para tudo
    const k = settings.crossSize; delete settings.crossSize;
    settings.crossW = settings.crossH = Math.round(9 * k); settings.crossThick = Math.max(1, Math.round(1 + k)); settings.crossGap = Math.min(k, 1);
  }
  settings.mapZoom = Math.min(Math.max(Number(settings.mapZoom) || 1, 0.5), 2);
  settings.sensY = Number(settings.sensY) || settings.sens; // quem já tinha uma só fica com as duas iguais
  if (settings.hand !== 'canhoto') settings.hand = 'destro';
  if (settings.side !== 'ct') settings.side = 'tr';
  if (!(settings.place in CONFIG.modes.destruicao.maps)) settings.place = CONFIG.modes.destruicao.map;
  if (!['facil', 'medio', 'dificil', 'tryhard'].includes(settings.level)) settings.level = 'medio';
  settings.keys = cleanKeys(settings.keys); settings.keysBR = cleanKeys(moveKeysBR(settings.keysBR), DEFAULTS_BR);
  const label = (a) => keyName(settings.keys[a] ?? LATER[a] ?? '');
  const minimap = createMinimap($('map')), mapDemo = createMapDemo($('mapDemo'));
  const shown = new Map(); // último valor escrito em cada elemento
  let gap = -1; // abertura da mira já aplicada
  const fields = { sens: $('sens'), sensY: $('sensY'), fov: $('fov'), volume: $('volume'), music: $('music'), ambient: $('ambient'), mapZoom: $('mapZoom'), crossW: $('crossW'), crossH: $('crossH'), crossThick: $('crossThick'), crossGap: $('crossGap') };
  const checks = { fps: $('fpsToggle'), autoReload: $('autoReload'), crouchToggle: $('crouchToggle'), scopeToggle: $('scopeToggle'), scopeRifle: $('scopeRifle'), crossEdge: $('crossEdge'), mapTurn: $('mapTurn'), mapRight: $('mapRight') };
  const show = { sens: (v) => v.toFixed(1).replace('.', ','), sensY: (v) => v.toFixed(1).replace('.', ','), fov: (v) => `${v}°`, volume: (v) => `${Math.round(v * 100)}%`, music: (v) => (v > 0 ? `${Math.round(v * 100)}%` : 'desligada'), ambient: (v) => (v > 0 ? `${Math.round(v * 100)}%` : 'desligado'), mapZoom: (v) => `${Math.round(v * 100)}%`, crossW: (v) => `${v} px`, crossH: (v) => `${v} px`, crossThick: (v) => `${v} px`, crossGap: (v) => `${Math.round(v * 100)}%` };
  function paintSettings() {
    for (const k in fields) { fields[k].value = settings[k]; $(`${k}Out`).textContent = show[k](Number(settings[k])); }
    document.querySelector(`input[name=quality][value=${settings.quality}]`).checked = true;
    for (const r of document.querySelectorAll('input[name=crossColor]')) r.checked = r.value === settings.crossColor;
    for (const el of document.querySelectorAll('.cross')) { const t = settings.crossThick; el.style.setProperty('--w', `${settings.crossW}px`); el.style.setProperty('--h', `${settings.crossH}px`); el.style.setProperty('--t', `${t}px`); el.style.setProperty('--o', `${-Math.floor(t / 2)}px`); el.style.setProperty('--odd', `${t % 2}px`); el.style.setProperty('--gap', `${Math.round(5 * settings.crossGap)}px`); el.dataset.w = settings.crossW; el.dataset.h = settings.crossH; el.classList.toggle('plain', !settings.crossEdge); el.style.setProperty('--color', settings.crossColor); el.dataset.style = settings.crossStyle; }
    document.querySelector(`input[name=crossStyle][value=${settings.crossStyle}]`).checked = true;
    document.querySelector(`input[name=crossMove][value=${settings.crossMove}]`).checked = true;
    document.querySelector(`input[name=hand][value=${settings.hand}]`).checked = true;
    document.querySelector(`input[name=side][value=${settings.side}]`).checked = true;
    document.querySelector(`input[name=place][value=${settings.place}]`).checked = true;
    document.querySelector(`input[name=level][value=${settings.level}]`).checked = true;
    for (const m of [minimap, mapDemo]) m.setView(Number(settings.mapZoom), settings.mapTurn);
    document.body.dataset.map = settings.mapRight ? 'direita' : 'esquerda';
    gap = -1; paintKeys();
    for (const k in checks) checks[k].checked = settings[k];
    $('fps').hidden = !settings.fps;
  }
  const slow = createSlowNotice($('slow'), { active: () => document.body.dataset.mode === 'playing', quality: () => settings.quality });
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* sem armazenamento */ } }
  function changed() {
    paintSettings();
    onSettings(settings);
    save();
  }
  for (const k in fields) fields[k].addEventListener('input', () => { settings[k] = Number(fields[k].value); changed(); });
  document.querySelectorAll('input[name=quality]').forEach((r) => r.addEventListener('change', () => { settings.quality = r.value; settings.qualityPicked = true; changed(); }));
  document.querySelectorAll('input[name=crossColor]').forEach((r) => r.addEventListener('change', () => { settings.crossColor = r.value; changed(); }));
  document.querySelectorAll('input[name=crossStyle]').forEach((r) => r.addEventListener('change', () => { settings.crossStyle = r.value; changed(); }));
  document.querySelectorAll('input[name=crossMove]').forEach((r) => r.addEventListener('change', () => { settings.crossMove = r.value; changed(); }));
  document.querySelectorAll('input[name=hand]').forEach((r) => r.addEventListener('change', () => { settings.hand = r.value; changed(); }));
  for (const k in checks) checks[k].addEventListener('change', () => { settings[k] = checks[k].checked; changed(); });
  // ---------- Troca de teclas ----------
  // Duas guias: a do jogo e a do Battle Royale, cada uma com o próprio conjunto (settings.keys e settings.keysBR).
  const keyRows = [];
  let waiting = null, keySet = 'keys', swapped = ''; // linha esperando a tecla nova; guia aberta; aviso da última troca
  const canUse = (code) => allowed(code) || (keySet === 'keysBR' && code === 'AltLeft');
  const doing = () => table(settings[keySet], keySet === 'keys' ? ACTIONS : ACTIONS_BR), actName = (a) => (keySet === 'keys' ? ACTIONS : ACTIONS_BR)[a]?.[0] ?? '';
  const keyboard = createKeymap($('keyboard'), {
    text: (code) => { const a = doing()[code]; return `${keyName(code)}: ${a ? actName(a) : 'livre'}`; },
    pick(code) { if (waiting) { setKey(code); return; } const a = doing()[code]; waiting = keyRows.find((r) => r.set === keySet && r.a === a) ?? null; paintKeys(); waiting?.b.scrollIntoView({ block: 'nearest' }); }, // sem ação escolhida: escolhe a que está nessa tecla
  });
  function setKey(code) {
    const { set, a, name } = waiting, keys = settings[set], other = Object.keys(keys).find((b) => b !== a && keys[b] === code);
    assign(keys, a, code); swapped = `${name} agora é ${keyName(code)}.${other ? ` ${actName(other)} ficou em ${keyName(keys[other])}.` : ''}`; waiting = null; changed();
  }
  function showPart(part) { $('options').dataset.part = part; waiting = null; for (const b of document.querySelectorAll('[data-part]')) if (b !== $('options')) b.setAttribute('aria-pressed', b.dataset.part === part); if (part === 'teclas') paintKeys(); }
  for (const b of document.querySelectorAll('#options button[data-part]')) b.addEventListener('click', () => { swapped = ''; showPart(b.dataset.part); });
  for (const [set, actions, list] of [['keys', ACTIONS, 'keyList'], ['keysBR', ACTIONS_BR, 'keyListBR']]) for (const a in actions) {
    const row = document.createElement('p'), b = document.createElement('button'), r = { set, a, b, name: actions[a][0] };
    b.type = 'button'; keyRows.push(r);
    row.append(r.name, b); $(list).append(row);
    row.addEventListener('click', () => { waiting = waiting === r ? null : r; swapped = ''; paintKeys(); });
  }
  function showKeys(set) { keySet = set; $('keyList').hidden = set !== 'keys'; $('keyListBR').hidden = set === 'keys'; for (const b of document.querySelectorAll('[data-keys]')) b.setAttribute('aria-pressed', b.dataset.keys === set); }
  for (const b of document.querySelectorAll('[data-keys]')) b.addEventListener('click', () => { waiting = null; swapped = ''; showKeys(b.dataset.keys); paintKeys(); });
  showKeys('keys');
  function paintKeys() {
    for (const r of keyRows) { const w = waiting === r; r.b.parentNode.classList.toggle('on', w); r.b.textContent = w ? 'Escolha a tecla' : keyName(settings[r.set][r.a]); r.b.classList.toggle('wait', w); r.b.setAttribute('aria-label', `${r.name}: ${r.b.textContent}`); }
    keyboard.paint({ main: new Set(Object.values(settings[keySet])), map: doing(), chosen: waiting ? settings[waiting.set][waiting.a] : '', waiting: !!waiting, can: canUse, line: waiting ? `Agora clique na tecla para: ${waiting.name}` : swapped || 'Passe o mouse numa tecla para ver o que ela faz.' });
    for (const k of document.querySelectorAll('[data-key]')) k.textContent = k.closest('#royaleMenu') ? keyName(settings.keysBR[k.dataset.key]) : label(k.dataset.key);
    shown.delete('hint');
  }
  function take(e, code) {
    if (!waiting) return;
    e.preventDefault(); e.stopPropagation();
    if (code !== 'Escape' && !canUse(code)) return; // continua esperando uma tecla que possa ser usada
    if (code !== 'Escape') setKey(code); else { waiting = null; paintKeys(); }
  }
  addEventListener('keydown', (e) => take(e, e.code), true);
  let swallow = false; // o clique que escolheu um botão do mouse não pode apertar mais nada na tela
  addEventListener('mousedown', (e) => { swallow = !!waiting && e.button > 0; if (swallow) take(e, `Mouse${e.button}`); }, true);
  for (const n of ['mouseup', 'click', 'auxclick', 'contextmenu']) addEventListener(n, (e) => { if (!swallow) return; e.preventDefault(); e.stopPropagation(); if (n === 'click' || n === 'auxclick') swallow = false; }, true);
  $('keysReset').addEventListener('click', () => { if (keySet === 'keys') settings.keys = { ...DEFAULTS }; else settings.keysBR = { ...DEFAULTS_BR }; waiting = null; swapped = 'Controles padrão de volta.'; changed(); });
  /** Telas do menu: home, gear (equipamento), modes, options e as de src/lobby.js (maps, login, room, friends). Avisa em `screen`; o lobby pede em `goto`. */
  const FOCUS = { modes: 'play', maps: 'makeRoom', royale: 'playRoyale' };
  function showScreen(name) {
    const gate = document.body.dataset.gate; if (gate && gate !== 'wait') name = gate; // sem conta ou sem nick: só essa tela
    const from = document.body.dataset.screen;
    document.body.dataset.screen = name; if (name !== 'options') waiting = null; if (name === 'options' && from !== name) { showPart('geral'); showKeys(document.body.dataset.game === 'royale' && document.body.dataset.mode === 'paused' ? 'keysBR' : 'keys'); }
    for (const id of ['toOptions', 'pauseOptions']) $(id).setAttribute('aria-expanded', name === 'options');
    if (from !== name) $(name === 'modes' && from === 'maps' ? 'toMaps' : name === 'modes' && from === 'royale' ? 'toRoyale' : FOCUS[name] ?? (name === 'home' && from === 'modes' ? 'toModes' : ''))?.focus({ preventScroll: true });
    document.dispatchEvent(new CustomEvent('screen', { detail: { name, from } }));
  }
  document.addEventListener('goto', (e) => showScreen(e.detail));
  for (const id of ['toOptions', 'pauseOptions']) $(id).addEventListener('click', () => showScreen(document.body.dataset.screen === 'options' ? 'home' : 'options'));
  $('toModes').addEventListener('click', () => showScreen('modes'));
  $('toMaps').addEventListener('click', () => showScreen('maps'));
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => showScreen(b.dataset.back || 'home'));
  addEventListener('keydown', (e) => { const { mode, screen, room } = document.body.dataset; if (e.code === 'Escape' && !waiting && mode === 'paused') showScreen('home'); if (e.code === 'Escape' && !waiting && mode === 'menu') showScreen(screen === 'maps' || screen === 'royale' ? 'modes' : screen === 'friends' && room ? 'room' : 'home'); });
  document.querySelectorAll('input[name=place]').forEach((r) => r.addEventListener('change', () => { settings.place = r.value; save(); }));
  document.querySelectorAll('input[name=side]').forEach((r) => r.addEventListener('change', () => { settings.side = r.value; save(); }));
  document.querySelectorAll('input[name=level]').forEach((r) => r.addEventListener('change', () => { settings.level = r.value; save(); }));
  $('play').addEventListener('click', () => onPlay('treino'));
  $('playBomb').addEventListener('click', () => onPlay('destruicao', settings.side, settings.place));
  $('toRoyale').addEventListener('click', () => showScreen('royale'));
  $('playRoyale').addEventListener('click', () => onPlay('royale', `${document.querySelector('input[name=brSize]:checked').value}:${document.querySelector('input[name=brTeam]:checked').value}`));
  $('resume').addEventListener('click', () => onPlay());
  $('restart').addEventListener('click', onRestart);
  $('exit').addEventListener('click', onExit);

  // Só toca no DOM quando o valor muda.
  const text = (id, v) => { if (shown.get(id) !== v) { shown.set(id, v); $(id).textContent = v; } };
  const flag = (id, cls, v) => { const k = `${id}.${cls}`; if (shown.get(k) !== v) { shown.set(k, v); $(id).classList.toggle(cls, v); } };

  const bar = (id, v) => { const k = Math.round(Math.min(Math.max(v, 0), 1) * 100); if (shown.get(id) !== k) { shown.set(id, k); $(id).style.transform = `scaleX(${k / 100})`; } };

  // Números de dano: conjunto fixo de elementos reaproveitados.
  const pops = Array.from({ length: 14 }, () => { const el = document.createElement('span'); $('pops').append(el); return { el, t: 0, at: new THREE.Vector3() }; });
  const proj = new THREE.Vector3();
  let nextPop = 0, markT = 0, nameT = 0, lastId = '';
  bus.on('hit', (h) => {
    if (!mine(h)) return; // tiro de bot em bot não é assunto da mira do jogador
    const p = pops[nextPop++ % pops.length];
    p.t = ['destruicao', 'royale'].includes(document.body.dataset.game) ? 0 : 1.1; // o número do dano só aparece no treino
    p.at.copy(h.point);
    p.el.textContent = `${h.character.team === 'ally' ? 'Aliado: ' : ''}${h.blast ? 'Explosão' : PARTS[h.part]} — ${Math.round(h.damage)}${h.walls || h.moving ? ` (${[h.walls && 'varado', h.moving && 'em movimento'].filter(Boolean).join(', ')})` : ''}`;
    p.el.className = h.character.team === 'ally' ? 'ally' : h.part === 'head' ? 'head' : h.killed ? 'down' : '';
    $('marker').className.baseVal = p.el.className;
    markT = h.part === 'head' ? 0.42 : h.killed ? 0.28 : 0.15;
    if (h.character.team === 'ally') return;
    if (!h.killed || document.body.dataset.game === 'royale') return; // Battle Royale: sem aviso de headshot nem de sequência. Aviso só para quem morreu: acertar a cabeça sem matar não é headshot
    if (!h.waiting) downed(h); // online, a kill só é minha quando o servidor confirma (killSure)
  });
  bus.on('killSure', (h) => { if (document.body.dataset.game !== 'royale') downed(h); });
  /** Inimigo que EU matei: aviso, caveira e narrador. Kill dos outros nunca passa por aqui. */
  function downed(h) {
    if (h.part === 'head' && !h.blast) { heads++; $('headshotText').textContent = heads > 1 ? `Headshot x${heads}` : 'Headshot'; notice(true); }
    else { downs++; if (!heads) { $('headshotText').textContent = downs > 1 ? `Kill x${downs}` : 'Kill'; notice(false); } }
    countKill(h.part === 'head' && !h.blast, h.blast ? 0 : h.shot);
  }

  // ---------- Caveiras: uma por inimigo abatido, vermelha quando foi na cabeça ----------
  let heads = 0; // mortos na cabeça neste quadro: uma bala pode atravessar mais de uma
  let downs = 0; // abatidos sem ser na cabeça neste quadro: a granada pega vários
  function notice(head) { $('headshot').classList.toggle('kill', !head); replay($('headshot')); }
  let kills = 0, killAge = 99;
  function replay(el) { el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
  function clearKills() { kills = 0; $('skulls').replaceChildren(); flag('kills', 'any', false); text('killCount', 0); }
  const streaks = createCollateral();
  function countKill(head, shot) {
    kills++; killAge = 0; const both = streaks.hit(shot);
    const s = $('skull').content.firstElementChild.cloneNode(true);
    if (head) s.classList.add('head');
    $('skulls').append(s);
    if ($('skulls').childElementCount > 5) $('skulls').firstElementChild.remove();
    text('killCount', kills); flag('kills', 'any', true); flag('kills', 'dim', false);
    bus.emit('streak', { count: kills });
    chain = chainAge < 10 ? chain + 1 : 1; chainAge = 0; // no treino não há rodada: a contagem da voz recomeça depois de 10 s sem abater
    if (game.ace(kills)) { $('headshot').classList.remove('go'); replay($('ace')); say('ace', 4); return; }
    if (both) { if (!blooded || firstNow) firstBlood(); say('colateral', 3.5); return; } // depois do First Blood, a fala espera a vez
    if (!blooded || firstNow) firstBlood(); else if (head) say('headshot', 2); else { const n = document.body.dataset.game === 'destruicao' ? kills : chain; if (n > 1) say(String(Math.min(n, 9)), 1); }
  }

  // ---------- Narrador: Ace ganha de tudo; depois First Blood; depois Headshot; depois a contagem (nona em diante: Monster Kill) ----------
  let blooded = false, chain = 0, chainAge = 99, rank = 0, firstNow = false; // firstNow: o primeiro abate da rodada foi meu, neste quadro
  // rank: a fala mais forte deste quadro, para uma bala que mata dois
  function say(name, force) { if (force < rank) return; rank = force; bus.emit('voice', { name }); }
  function firstBlood() { blooded = true; firstNow = false; say('first', 3); }

  // ---------- Clarão da flashbang ----------
  let white = 0, whiteFor = 0, whiteMax = 0;
  bus.on('flash', ({ blind, time }) => { if (blind > 0.05 && time > white) { white = whiteFor = time; whiteMax = Math.min(1, blind * 1.25); } });
  let warnT = 0, warn = '';
  bus.on('noGrenade', () => { warnT = 1.8; warn = ''; });
  bus.on('noBuy', (e) => { warnT = 1.8; warn = { pistol: 'Rodada só de pistola: arma principal e capacete na próxima.', money: 'Dinheiro insuficiente.', side: `Isso é só do ${game.side === 'tr' ? 'CT' : 'TR'}.`, have: 'Você já tem.', sell: 'Só dá para devolver o que você comprou agora.', used: 'Já foi usado: não dá para devolver.', free: 'Colete, capacete e kit só valem na partida.', dead: 'Você está fora desta rodada.' }[e?.reason] ?? 'A loja só abre no começo da rodada.'; });

  let icons = null; // desenha a silhueta de uma arma num canvas
  const game = createMatchHud();

  // ---------- Partida (Destruição) ----------
  function createMatchHud() {
    let match = null, characters = null, player = null, on = false; const damage = createDamageReport($('dano'));
    const team = (who) => (who === 'player' || who?.team === 'ally' ? 'ally' : 'enemy');
    const called = (who) => (who === 'player' ? 'Você' : who?.name ?? '');
    const gunName = (id) => CONFIG.weapons[id]?.name ?? (id === 'c4' ? 'C4' : '');
    const seconds = (kind) => CONFIG.modes?.destruicao?.[kind] ?? (kind === 'plant' ? 4 : 6);
    const clock = (t) => { const n = Math.max(0, Math.ceil(t - 1e-3)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
    let clockAt = NaN; // segundo já escrito: só monta o texto quando ele vira

    // Faixa no alto: começo de rodada, C4 plantada, vitória e derrota.
    let bannerT = 0, bannerIs = '', swapped = false;
    function banner(kind, title, sub, time) { bannerIs = kind; bannerT = time; $('banner').className = `on ${kind}`; $('bannerTitle').textContent = title; $('bannerSub').textContent = sub; }
    function orders() {
      const s = match.state, now = `${swapped ? 'Troca de lado. Agora v' : 'V'}ocê é ${SIDES[s.side]}: `;
      banner('round', s.overtime ? `Desempate, rodada ${s.round}` : s.pistol ? `Rodada ${s.round}, só de pistola` : `Rodada ${s.round}`, now + (s.side === 'tr' ? 'plante a C4 no bomb A ou B.' : 'defenda os bombs A e B.'), 4);
    }
    const when = (name, fn) => bus.on(name, (e) => { if (match?.active) fn(e); });
    when('roundStart', () => { clearKills(); blooded = firstNow = false; wipe(); damage.next(); orders(); swapped = false; });
    when('sideSwap', () => { if (bannerIs === 'round' && bannerT > 0) { swapped = true; orders(); swapped = false; } else swapped = true; });
    when('roundLive', (e) => banner('live', 'Valendo!', e?.penalty ? `Você matou um aliado: ${e.penalty} segundos parado.` : match.state.side === 'tr' ? 'A rodada começou. Leve a C4 até um bomb.' : 'A rodada começou. Vá para a sua posição.', 3));
    when('teamKill', (e) => banner('lose', 'Você matou um aliado', `Na próxima rodada você começa ${e.time} segundos parado.`, 4));
    when('planted', () => banner('plant', 'C4 plantada', // não diz em qual bomb (Nando, 30/12)
      match.state.side === 'tr' ? 'Proteja a bomba até explodir.' : 'Desarme antes de explodir.', 3.5));
    when('roundEnd', (e) => {
      const won = e.won ?? e.winner === match.state.side;
      const why = { kills: won ? 'O time inimigo caiu.' : 'Seu time caiu.', bomb: 'A C4 explodiu.', defuse: 'A C4 foi desarmada.', time: 'O tempo acabou.' }[e.reason] ?? '';
      banner(won ? 'win' : 'lose', won ? 'Rodada vencida' : 'Rodada perdida', why, 99); damage.show();
    });
    when('wound', (e) => damage.wound(e));

    // Lista de mortes: cinco linhas fixas, a mais velha dá lugar à nova.
    const PLACE = { head: 'head', arm: 'arm', leg: 'leg', thigh: 'leg' };
    const feed = Array.from({ length: 5 }, () => {
      const li = document.createElement('li'), a = document.createElement('b'), gun = document.createElement('span'), pic = document.createElement('canvas'), b = document.createElement('b');
      pic.width = 208; pic.height = 64;
      li.hidden = true; li.append(a, pic, gun, $('way').content.cloneNode(true), b); /* os ícones estão sempre lá: a classe da linha mostra os que valem */ $('feed').append(li); return { li, a, gun, pic, b, t: 0 };
    });
    when('kill', (e) => {
      const r = feed.shift(); feed.push(r); r.t = 6;
      const solo = !e.killer || e.killer === e.victim;
      r.a.textContent = solo ? '' : called(e.killer); r.a.className = team(e.killer); r.b.textContent = called(e.victim); r.b.className = team(e.victim);
      const drawn = !!icons && !!CONFIG.weapons[e.weapon] && CONFIG.weapons[e.weapon].kind !== 'none'; r.pic.hidden = !drawn; r.gun.hidden = drawn;
      if (drawn) icons(e.weapon, r.pic); r.gun.textContent = gunName(e.weapon); r.pic.classList.toggle('small', CONFIG.weapons[e.weapon]?.kind !== 'gun' || CONFIG.weapons[e.weapon]?.category === 'pistol');
      const shot = !solo && !e.blast && !!CONFIG.weapons[e.weapon], how = shot ? e.how : 0;
      r.li.className = `${shot ? `${PLACE[e.part] ?? 'chest'} ${how & HOW.air ? 'air' : 'ground'}` : ''} ${how & HOW.wall ? 'wall' : ''} ${how & HOW.noscope ? 'noscope' : ''} ${e.killer === 'player' || e.victim === 'player' ? 'me' : ''}`;
      r.li.hidden = false; $('feed').append(r.li);
      if (!blooded && !solo && team(e.killer) !== team(e.victim)) { blooded = true; firstNow = e.killer === 'player'; } // só quem fez ouve
    });

    // De onde veio o tiro: arcos em volta da mira que giram junto com a câmera.
    const arcs = Array.from({ length: 4 }, () => { const el = document.createElement('i'); $('hurt').append(el); return { el, t: 0, x: 0, z: 0, deg: NaN, o: 0 }; });
    let nextArc = 0, red = 0, redShown = 0, death = '';
    when('playerHurt', (e) => {
      red = Math.min(1, Math.max(red, 0.3 + e.amount / 90));
      let x = 0, z = 0; const from = e.by?.position;
      if (e.direction) { x = -e.direction.x; z = -e.direction.z; } else if (from) { x = from.x - player.state.position.x; z = from.z - player.state.position.z; }
      if (Math.hypot(x, z) < 1e-3) return;
      const a = arcs[nextArc++ % arcs.length]; a.x = x; a.z = z; a.t = 1.6;
    });
    bus.on('replay', (e) => { flag('hud', 'replay', e.on); flag('hud', 'zoom', e.on && e.scoped); if (e.on) { text('replayName', e.name); text('replayGun', gunName(e.weapon)); } });
    when('playerDeath', (e) => {
      const gun = gunName(e.weapon), by = e.by && e.by !== 'player' ? called(e.by) : '';
      death = by ? `Abatido por ${by}${gun ? `, ${gun}` : ''}${e.part === 'head' ? ', na cabeça' : ''}` : e.weapon === 'c4' ? 'A C4 pegou você' : 'Você caiu';
    });
    function wipe() { // some com o que sobrou da rodada anterior
      for (const a of arcs) { a.t = 0; a.o = 0; a.el.style.opacity = 0; }
      red = redShown = 0; $('hurt').style.setProperty('--red', 0); death = '';
    }

    // Dinheiro: o que mudou desde o quadro passado sobe ao lado, por exemplo "+300".
    let purse = -1, purseSide = '', purseRound = 0;
    function money(s) {
      if (s.money === purse) { purseSide = s.side; purseRound = s.round; return; }
      const gain = s.money - purse, fresh = purse < 0 || s.side !== purseSide || (s.overtime && s.round !== purseRound); // partida nova ou troca de lado: recomeça sem aviso
      purse = s.money; purseSide = s.side; purseRound = s.round;
      text('cashNow', cash(purse));
      if (fresh) return;
      $('cashUp').textContent = `${gain > 0 ? '+' : '−'}${Math.abs(gain).toLocaleString('pt-BR')}`; $('cashUp').classList.toggle('down', gain < 0); replay($('cashUp'));
    }
    let shopAt = '';
    function shopClock(s, alive) {
      const b = s.buy ?? { phase: 'closed', left: 0 }, n = Math.max(0, Math.ceil(b.left - 1e-3)), k = b.phase === 'closed' || !alive ? 'shut' : b.phase === 'late' ? 'late' : 'open';
      const is = `${k}${n}`; if (is === shopAt) return; shopAt = is;
      text('shopTime', k === 'shut' ? 'Loja fechada' : k === 'late' ? `Loja fecha em ${n} s` : `Loja aberta: ${n} s`);
      flag('cash', 'late', k === 'late'); flag('cash', 'closed', k === 'shut');
    }
    function pips(id, n) { const k = `${id}.n`; if (shown.get(k) !== n) { shown.set(k, n); $(id).dataset.n = n; } }
    function prompt(key, words) { flag('prompt', 'on', !!words); if (words) { text('promptKey', label(key)); text('promptText', words); } }

    return {
      /** Ace: o jogador derrubou sozinho, na mesma rodada, os cinco adversários. Só existe na Destruição. */
      ace(n) { if (!on || n !== 5) return false; let foes = 0; for (const c of characters.list) if (c.team !== 'ally') foes++; return foes === 5; },
      get canBuy() { return !on || match.state.canBuy; },
      get side() { return on ? match.state.side : ''; },
      get online() { return !!match?.active && !!match.state.online; },
      set(m, w, c, p) { match = m; characters = c; player = p; minimap.set(m, w, c, p); },
      reset() { damage.reset(); for (const r of feed) { r.t = 0; r.li.hidden = true; } wipe(); clockAt = NaN; bannerT = 0; bannerIs = ''; swapped = false; $('banner').className = ''; purse = -1; $('cashUp').classList.remove('go'); },
      update(dt, pl) {
        const active = !!match?.active;
        if (active !== on) { on = active; document.body.dataset.game = on ? 'destruicao' : match?.royale ? 'royale' : 'treino'; if (!on) { flag('hud', 'dead', false); flag('life', 'low', false); } }
        damage.update(dt);
        if (!on) return;
        const s = match.state, bomb = s.bomb, tr = s.side === 'tr', planted = s.phase === 'planted', alive = pl.alive !== false, over = s.phase === 'over' || s.phase === 'end';
        minimap.update(dt);

        // Relógio, placar e quantos estão vivos. À esquerda sempre o time do jogador.
        const t = planted ? bomb.left : s.time, n = over ? -1 : Math.ceil(t - 1e-3);
        if (n !== clockAt) { clockAt = n; text('clock', over ? 'Fim' : clock(t)); }
        flag('match', 'bomb', planted); flag('match', 'soon', !over && (planted || s.phase === 'live') && n <= 10);
        const line = s.phase === 'freeze' ? 'Preparação' : planted ? 'C4 plantada' : 0;
        if (line) text('phase', line); else if (shown.get('round') !== s.round || !String(shown.get('phase')).startsWith('Rodada')) { shown.set('round', s.round); text('phase', `Rodada ${s.round}`); }
        text('usScore', tr ? s.score.tr : s.score.ct); text('themScore', tr ? s.score.ct : s.score.tr);
        text('usSide', tr ? 'TR' : 'CT'); text('themSide', tr ? 'CT' : 'TR');
        let us = alive ? 1 : 0, them = 0;
        for (let i = 0; i < characters.list.length; i++) { const c = characters.list[i]; if (c.alive) { if (c.team === 'ally') us++; else them++; } }
        pips('usAlive', us); pips('themAlive', them);

        // C4: só o time TR sabe quem carrega.
        const carried = tr && !over && bomb.state === 'carried', loose = tr && !over && bomb.state === 'dropped';
        flag('c4', 'on', carried || loose); flag('c4', 'me', carried && bomb.carrier === 'player');
        if (loose) text('c4Who', 'C4 no chão'); else if (carried) text('c4Who', bomb.carrier === 'player' ? 'Você está com a C4' : bomb.carrier?.name ?? '');

        // Barra de plantar e desarmar: a sua ou a do aliado que você assiste.
        const a = s.action, mineNow = !!a && (a.who === 'player' || (!!s.watching && a.who === s.watching));
        flag('work', 'on', mineNow);
        if (mineNow) {
          const left = Math.ceil((a.time || seconds(a.kind)) * (1 - a.progress) * 10), k = Math.round(Math.min(a.progress, 1) * 250);
          text('workText', a.kind === 'plant' ? 'Plantando a C4' : 'Desarmando a C4');
          if (shown.get('workLeft') !== left) { shown.set('workLeft', left); $('workTime').textContent = `${Math.floor(left / 10)},${left % 10} s`; }
          if (shown.get('workBar') !== k) { shown.set('workBar', k); $('workBar').style.transform = `scaleX(${k / 250})`; }
        }
        if (mineNow || !alive || over) prompt('use', '');
        else if (s.hint === 'plant') prompt('use', 'Segure para plantar a C4');
        else if (s.hint === 'defuse') prompt('use', 'Segure para desarmar a C4');
        else if (s.canBuy && s.phase === 'freeze') prompt('buy', 'Abrir a loja');
        else prompt('use', '');

        // Morto: esconde mira, vida e munição, e mostra quem está sendo assistido.
        flag('hud', 'dead', !alive); flag('watch', 'on', !alive && s.phase !== 'end');
        if (!alive) {
          const c = s.watching; text('watchWhy', death || 'Você caiu'); flag('watch', 'alone', !c);
          const e = s.eyes; flag('hud', 'eyes', !!e?.on); flag('hud', 'zoomed', !!e?.scoped); flag('watch', 'swap', !!e?.swap); text('watchSwap', e?.on ? 'terceira pessoa' : 'primeira pessoa');
          text('watchName', c ? c.name : us ? '' : 'Nenhum aliado vivo'); if (c) text('watchHp', Math.ceil(c.health));
        }
        flag('kitOn', 'on', s.kit); flag('vestOn', 'on', s.vest > 0); if (s.vest > 0) text('vest', Math.ceil(s.vest)); flag('helmetOn', 'on', !!s.helmet);
        money(s); shopClock(s, alive);
        flag('wait', 'on', !!s.waiting); if (s.waiting) text('wait', s.waiting === 'host' ? 'O dono da sala caiu. Esperando voltar...' : 'Você entra na próxima rodada');
        flag('life', 'low', pl.health <= 30);

        if (bannerT > 0 && ((bannerT -= dt) <= 0 || s.phase === 'end')) { bannerT = 0; $('banner').classList.remove('on'); }
        for (let i = 0; i < feed.length; i++) { const r = feed[i]; if (r.t > 0 && (r.t -= dt) <= 0) r.li.hidden = true; }
        const cy = Math.cos(pl.yaw), sy = Math.sin(pl.yaw);
        for (let i = 0; i < arcs.length; i++) {
          const q = arcs[i]; if (q.t <= 0) continue;
          q.t -= dt;
          const deg = Math.round(Math.atan2(q.x * cy - q.z * sy, -q.x * sy - q.z * cy) * 57.29578), o = alive ? Math.round(Math.min(1, Math.max(0, q.t) * 1.6) * 20) / 20 : 0;
          if (deg !== q.deg) { q.deg = deg; q.el.style.transform = `rotate(${deg}deg)`; }
          if (o !== q.o) { q.o = o; q.el.style.opacity = o; }
        }
        if (red > 0) red = Math.max(0, red - dt * 1.4);
        const glow = Math.round((alive ? red : 0) * 25) / 25; if (glow !== redShown) { redShown = glow; $('hurt').style.setProperty('--red', glow); }
      },
    };
  }

  let frames = 0, busy = 0, since = 0;
  return {
    settings, save, showScreen,
    start() { changed(); },
    /** Silhuetas da lista de mortes: desenhadas todas de uma vez, no menu, para nenhuma kill travar o jogo. */
    setIcons(draw) {
      const c = document.createElement('canvas'); c.width = 208; c.height = 64;
      for (const id in CONFIG.weapons) if (CONFIG.weapons[id].kind !== 'none') draw(id, c);
      icons = draw;
    },
    /** Tela branca da flash: nada de nome por cima dela. */
    get blinded() { return white > 0; },
    setNotice(t) { document.querySelectorAll('.notice').forEach((n) => { n.textContent = t; n.hidden = !t; }); },
    setMode(mode) {
      document.body.dataset.mode = mode;
      waiting = null; showScreen(mode === 'menu' && document.body.dataset.room ? 'room' : 'home'); paintKeys(); // na sala, sair do jogo volta para ela
      $('restart').hidden = game.online; // online ninguém reinicia sozinho a partida da sala
      if (mode !== 'playing') $(mode === 'paused' ? 'pause' : 'menu').append($('options'));
      if (mode === 'playing') document.activeElement?.blur();
      else if (mode === 'paused') $('resume').focus({ preventScroll: true });
    },
    reset() { for (const p of pops) { p.t = 0; p.el.style.opacity = 0; } markT = warnT = white = 0; clearKills(); blooded = firstNow = false; chainAge = 99; lastId = ''; $('headshot').classList.remove('go'); $('white').style.opacity = 0; game.reset(); },
    /** Destruição: liga o HUD da partida. Só aparece enquanto match.active. */
    setMatch(match, world, characters, player) { game.set(match, world, characters, player); },
    update(dt, w, pl) {
      if (w.id !== lastId) { lastId = w.id; nameT = 1.6; text('wname', w.name ?? ''); text('bigName', w.name ?? ''); }
      nameT -= dt; markT -= dt;
      heads = downs = rank = 0; killAge += dt; chainAge += dt; warnT -= dt;
      if (killAge > 5) flag('kills', 'dim', true);
      if (white > 0) {
        white = Math.max(0, white - dt);
        const k = Math.min(1, white / (whiteFor * 0.6)); // cheio no começo, some aos poucos no fim
        $('white').style.opacity = (whiteMax * k * k * (3 - 2 * k)).toFixed(3);
      }
      flag('bigName', 'on', nameT > 0);
      flag('marker', 'on', markT > 0);
      text('hp', Math.ceil(pl.health)); bar('hpBar', pl.health / 100);
      game.update(dt, pl);
      // Pouca vida: os cantos ficam vermelhos, mais fortes quanto menos vida.
      const faint = pl.alive !== false && pl.health > 0 && pl.health <= LOW ? Math.round((0.55 + 0.45 * (1 - pl.health / LOW)) * 20) / 20 : 0;
      if (shown.get('lowLife') !== faint) { shown.set('lowLife', faint); $('lowLife').style.opacity = faint; flag('lowLife', 'on', faint > 0); }
      const isGun = w.kind === 'gun', counts = isGun || w.kind === 'grenade';
      flag('ammo', 'knife', !counts); flag('ammo', 'none', w.kind === 'none'); flag('ammo', 'single', w.kind === 'grenade');
      if (counts) { text('mag', w.infinite && w.kind === 'grenade' ? '∞' : w.mag); text('reserve', w.infinite ? '∞' : w.reserve); }
      if (isGun) bar('magBar', w.mag / CONFIG.weapons[w.id].mag);
      flag('ammo', 'low', isGun && w.mag <= CONFIG.weapons[w.id].mag * 0.25);
      const empty = isGun && w.mag === 0 && w.action !== 'reload' && !(settings.autoReload && w.reserve > 0);
      flag('hint', 'on', empty || warnT > 0);
      if (warnT > 0) text('hint', warn || (game.canBuy ? `Acabou. Aperte ${label('buy')} para pegar mais.` : 'Acabou.'));
      else if (empty) text('hint', w.reserve > 0 ? `Pressione ${label('reload')} para recarregar` : 'Sem munição');
      flag('scope', 'on', w.scoped && !w.light); flag('lens', 'on', !!w.light);
      flag('cross', 'off', w.scoped || (isGun && w.ads > 0.7));
      const px = isGun && settings.crossMove !== 'fixa' ? Math.tan(w.spread) / Math.tan((camera.fov * Math.PI) / 360) * (innerHeight / 2) : 5;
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
      mapDemo.update(now); slow.frame(now);
      frames++; busy += ms;
      if (now - since < 500) return;
      if (settings.fps) text('fps', `${Math.round(frames * 1000 / (now - since))} FPS · ${(busy / frames).toFixed(1).replace('.', ',')} ms`);
      since = now; frames = 0; busy = 0;
    },
  };
}
