// Ficha do item escolhido: preço, dano por parte do corpo com e sem colete, números da arma e a animação das granadas.
// Tudo sai de CONFIG e das mesmas contas do jogo (ballistics.js e economy.js): mudou lá, mudou aqui.
import { CONFIG } from './config.js';
import { EXTRAS, armored, carryMax, killReward, priceOf } from './economy.js';
import { blastDamage, flashStrength, shotDamage, pierced } from './ballistics.js';

const n = (v, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const cash = (v) => `$ ${n(v)}`;
export const EXTRA_NAMES = { vest: 'Colete', helmet: 'Colete e capacete', kit: 'Kit de desarme' };
export const itemName = (id) => EXTRA_NAMES[id] ?? CONFIG.weapons[id].name;
const M = CONFIG.modes.destruicao, HEALTH = CONFIG.character.health;
const KINDS = { rifle: 'Rifle', sniper: 'Sniper', smg: 'Submetralhadora', pistol: 'Pistola', knife: 'Faca', grenade: 'Granada' };
const guns = Object.values(CONFIG.weapons).filter((w) => w.kind === 'gun');
const top = (key) => Math.max(...guns.map((w) => w[key]));
const weightOf = (w) => CONFIG.weight[w.weight ?? w.category];
const TOP = { rpm: top('rpm'), mag: top('mag'), recoil: top('recoil'), run: Math.max(...Object.values(CONFIG.weight).map((w) => w.run)) };
const FULL = { vest: 100, helmet: true };
const PARTS = [['Cabeça', 'head'], ['Peito', 'torso'], ['Barriga e coxa', 'thigh'], ['Braço', 'arm'], ['Perna', 'leg']];

// Boneco de frente. Cada parte ganha a cor do dano que leva.
const BODY = `<svg viewBox="28 4 116 204" aria-hidden="true">
<g class="limb"><path d="M41 90 36 108l-6 32 12 4 10-32 4-9zM131 90l5 18 6 32-12 4-10-32-4-9z"/><path d="M63 162h20l-1 42H60zM89 162h20l3 42H90z"/></g>
<g class="torso"><path d="M60 62 46 66 40 89l16 12 6-17zM112 62l14 4 6 23-16 12-6-17z"/><path d="M64 118h20l-1 43H62zM88 118h20l2 43H89z"/><path d="M62 56q24-10 48 0l4 8-6 32 1 24H63l1-24-6-32z"/></g><path class="head" d="M86 8c10 0 16 7 16 17s-6 20-16 20-16-10-16-20S76 8 86 8z"/></svg>`;
const shots = (d) => { const k = Math.ceil(HEALTH / d); return k === 1 ? '1 tiro' : `${k} tiros`; };
const tone = (d) => `color-mix(in srgb, #ff3b28 ${Math.round(Math.min(d / HEALTH, 1) ** 0.7 * 100)}%, #6b6156)`;
/** Quanto a bala pode sair do centro da mira a 10 m, em centímetros. */
const miss = (spread) => `${n(Math.tan(spread) * 1000)} cm`;
/** Quanto do espalhamento de movimento vale andando com Shift: a mesma curva de weapons.js. */
const walking = (w) => Math.pow(Math.max((weightOf(w).walk / weightOf(w).run - 0.1) / 0.9, 0), 1.2);

export function createInfo(root) {
  const name = el('h3'), kind = el('p', 'kind'), figure = el('div', 'figure'), rows = el('dl');
  root.append(name, kind, figure, rows);
  const film = createFilm();
  let shown = '', free = CONFIG.training.infinite;

  function row(label, value, part) {
    const d = el('div');
    d.append(el('dt', '', label), el('dd', '', value));
    if (part !== undefined) { const b = el('i'); b.style.setProperty('--k', Math.min(Math.max(part, 0.03), 1).toFixed(3)); d.append(b); }
    rows.append(d);
  }
  /** Tabela ao lado do boneco. heads: duas colunas; lines: [parte, a, b]; note(dano) escreve embaixo do número. */
  function table(heads, lines, note) {
    figure.innerHTML = BODY;
    const svg = figure.firstChild, by = (label) => lines.find((l) => l[0].startsWith(label))?.[1] ?? lines[0][1];
    for (const [cls, label] of [['head', 'Cabeça'], ['torso', 'Peito'], ['limb', 'Perna']]) svg.querySelector(`.${cls}`).style.fill = tone(by(label));
    const t = el('table'), h = el('tr'); h.append(el('td'), ...heads.map((x) => el('th', '', x))); t.append(h);
    for (const [label, ...values] of lines) {
      const tr = el('tr'); tr.append(el('th', '', label));
      for (const v of values) { const td = el('td', v >= HEALTH ? 'kills' : '', n(v)); if (note) td.append(el('small', '', note(v))); tr.append(td); }
      t.append(tr);
    }
    figure.append(t);
  }
  const money = (id) => { if (!free) row('Preço', priceOf(id) ? cash(priceOf(id)) : 'Grátis'); const reward = killReward(id); if (reward) row('Prêmio por kill', cash(reward)); };

  function show(id) {
    if (id === shown) return;
    shown = id;
    const w = CONFIG.weapons[id];
    name.textContent = itemName(id); rows.replaceChildren(); film.stop(); root.dataset.kind = w?.kind ?? 'extra';
    if (EXTRAS.includes(id)) { extra(id); return; }
    const only = w.side ? ` · só ${w.side.toUpperCase()}` : '';
    kind.textContent = KINDS[w.category] + (w.kind === 'gun' ? ` · ${w.auto ? 'automática' : w.boltTime ? 'ferrolho, um tiro por vez' : 'um tiro por clique'}${w.light ? ' · luneta leve' : ''}${only}` : '');
    if (w.kind === 'gun') {
      table(['Sem colete', 'Com colete'], PARTS.map(([label, part]) => { const d = shotDamage(w, part, 0, 1); return [label, d, armored(id, part, d, FULL).damage]; }), shots);
      money(id);
      row('Cadência', `${n(w.rpm)} tiros/min`, w.rpm / TOP.rpm);
      row('Pente e recarga', `${w.mag} + ${free ? '∞' : w.reserve}, em ${n(w.reload, 2)} s`);
      row('Alcance', w.falloff ? `cheio até ${w.falloff[0]} m, ${Math.round(w.falloff[2] * 100)}% a ${w.falloff[1]} m` : 'não perde dano');
      const through = (surface, path) => { const keep = pierced(w, surface, path); return keep ? n(shotDamage(w, 'torso', 0, keep)) : '0'; };
      row('Varando vidro, chapa, parede', [through('glass', 0.05), through('metal', 0.05), through('concrete', 0.34)].join(' · '));
      row('Recuo', w.recoil < 0.85 ? 'fraco' : w.recoil < 1.5 ? 'médio' : 'forte', w.recoil / TOP.recoil);
      const strong = w.scope && !w.light, still = strong ? w.spreadAds : w.spreadHip, walk = still + w.spreadMove * walking(w) * (strong ? 0.6 : 1);
      row(`Erro a 10 m${strong ? ', de luneta' : ''}`, `${miss(still)} parado, ${miss(walk)} andando`);
      row('Atirando andando', w.headAlways ? '−25% de dano, menos na cabeça' : '−25% de dano');
      row('Velocidade correndo', `${n(weightOf(w).run, 1)} m/s`, weightOf(w).run / TOP.run);
    } else if (w.kind === 'knife') {
      const { quick, heavy, backMultiplier: k } = w;
      table(['De frente', 'Pelas costas'], [['Golpe rápido', quick.damage, quick.damage * k], ['Golpe forte', heavy.damage, heavy.damage * k]]);
      money(id);
      row('Golpe rápido', `${n(quick.time, 2)} s`, quick.time); row('Golpe forte', `${n(heavy.time, 2)} s`, heavy.time);
      row('Alcance', `${n(w.reach, 1)} m`, w.reach / 2.5); row('Velocidade correndo', `${n(CONFIG.weight.knife.run, 1)} m/s`, CONFIG.weight.knife.run / TOP.run);
      row('Colete', 'não segura faca');
    } else {
      figure.replaceChildren(film.canvas); film.play(id); const S = CONFIG.smoke;
      money(id);
      if (id === 'he') {
        for (const d of [0, 4]) row(d ? 'Dano a 4 m' : 'Dano no centro', `${n(hurtAt(d))}, com colete ${n(armored('he', 'torso', hurtAt(d), FULL).damage)}`, hurtAt(d) / w.damage);
        row('Alcance da explosão', `${n(w.radius, 1)} m`);
      } else if (id === 'smoke') {
        row('Dura', `${n(S.life, 0)} s`, 1); row('Tamanho', 'uns 7 m, mais comprida em corredor'); row('Tiro', 'abre um furo que fecha em 1,5 s'); row('Explosiva', `abre um rombo e a fumaça volta em ${n(S.blast.hold + S.blast.close, 0)} s`);
      } else { row('Cegueira de frente', `até ${n(w.blind * flashStrength(0, 1), 1)} s`, 1); row('Cegueira de costas', `até ${n(w.blind * flashStrength(0, -1), 1)} s`, flashStrength(0, -1)); row('Alcance da luz', `${w.radius} m`); }
      row('Explode em', `${n(free ? w.fuse : M.grenades.fuse[id], 1)} s`); row('Quantidade', free ? 'infinita no treino' : `${carryMax(id)} por rodada`);
    }
  }
  function extra(id) {
    figure.replaceChildren();
    if (id === 'kit') {
      kind.textContent = 'Equipamento · só CT';
      figure.append(el('p', 'tale', `Desarma a C4 em ${M.defuseKit} s em vez de ${M.defuse} s.`));
      row('Preço', cash(M.prices.kit)); row('Se sobreviver', 'fica com você'); return;
    }
    kind.textContent = 'Equipamento';
    figure.append(el('p', 'tale', id === 'vest' ? 'Protege peito, barriga, coxa e braço. Não protege a cabeça nem a canela, e não segura faca.' : `O colete completo e mais o capacete. Na cabeça, segura pistola leve e submetralhadora. Rifle, sniper, Deagle e Python ainda matam. Nas rodadas de pistola não vende: libera na 2ª rodada.`));
    row('Preço', cash(M.prices[id])); if (id === 'helmet') row('Já com colete inteiro', cash(M.prices.refit));
    const K = CONFIG.armor.keep, hold = (k) => `segura ${Math.round((1 - k) * 100)}%`;
    if (id === 'helmet') { row('Cabeça, submetralhadora', hold(CONFIG.armor.helmet.smg)); row('Cabeça, pistola leve', hold(CONFIG.armor.helmet.pistol)); }
    for (const [k, label] of [['pistol', 'Corpo, pistola'], ['smg', 'Corpo, submetralhadora'], ['rifle', 'Corpo, rifle'], ['sniper', 'Corpo, sniper'], ['grenade', 'Explosiva'], ['c4', 'C4']]) row(label, hold(K[k]));
    row('Desgaste', 'gasta a cada tiro que segura');
  }
  return { show, setFree(on) { if (on === free) return; free = on; const id = shown; shown = ''; if (id) show(id); }, get shown() { return shown; } };
}

// Dano de quem está em pé a d metros (no chão) do centro: a conta do jogo mede até o meio do corpo.
const hurtAt = (d) => Math.round(blastDamage(CONFIG.weapons.he, Math.hypot(d, 0.88)));

/** Animação da granada num canvas 2D. Só desenha enquanto está visível. */
function createFilm() {
  const W = 300, H = 214, canvas = el('canvas', 'film');
  canvas.width = W * 2; canvas.height = H * 2;
  const g = canvas.getContext('2d'), CX = W / 2, CY = 136, still = matchMedia('(prefers-reduced-motion: reduce)');
  const LAND = 0.75, BOOM = 1.35, END = 3.6; // segundos de cada volta
  const HE = [0, 2.5, 4.5, 6.5, 8], FLASH = [1, -1]; // onde a pessoa está em cada volta: metros do centro / de frente ou de costas
  let id = '', t0 = 0, raf = 0;

  const oval = (x, y, r, k = 0.4) => { g.beginPath(); g.ellipse(x, y, r, r * k, 0, 0, Math.PI * 2); };
  const write = (s, x, y, size, color, align = 'center') => { g.font = `800 ${size}px 'Saira Condensed',Impact,sans-serif`; g.textAlign = align; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = '#15171a'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y); };

  function person(x, y, color, lean, back) {
    g.save(); g.translate(x, y); g.rotate(lean);
    g.fillStyle = 'rgb(0 0 0/.35)'; oval(0, 0, 11); g.fill();
    g.fillStyle = color; g.strokeStyle = '#15171a'; g.lineWidth = 1.5;
    const limb = (...p) => { g.beginPath(); g.roundRect(...p); g.fill(); g.stroke(); };
    limb(-7, -21, 6, 21, 2); limb(1, -21, 6, 21, 2); limb(-12, -40, 5, 19, 2); limb(7, -40, 5, 19, 2); limb(-8, -42, 16, 23, 4);
    g.beginPath(); g.arc(0, -50, 7.5, 0, 7); g.fill(); g.stroke();
    if (back !== undefined && !back) { g.fillStyle = '#15171a'; g.fillRect(-5, -53, 10, 4); }
    g.restore();
  }
  function grenade(t) {
    if (t >= BOOM) return;
    const fall = Math.min(t / LAND, 1), hop = t > LAND ? Math.abs(Math.sin((t - LAND) / (BOOM - LAND) * Math.PI * 2)) * 12 * (1 - (t - LAND) / (BOOM - LAND)) : 0;
    const x = CX - 95 * (1 - fall), y = CY - (1 - fall * fall) * 120 - hop;
    g.fillStyle = 'rgb(0 0 0/.35)'; oval(x, CY, 4 + 3 * fall); g.fill();
    g.save(); g.translate(x, y - 5); g.rotate(t * 9 * (fall < 1 ? 1 : 0.3)); g.fillStyle = id === 'he' ? '#5d7040' : id === 'smoke' ? '#6d7873' : '#b8bdc0'; g.strokeStyle = '#15171a'; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(-4.5, -6, 9, 12, 3.5); g.fill(); g.stroke(); g.fillStyle = '#c39a45'; g.fillRect(-2.5, -9, 5, 3.5); g.restore();
  }

  /** Nuvem crescendo; no meio da volta um tiro passa e abre um furo. */
  function fog(after) {
    const grow = 1 - (1 - Math.min(after / 0.7, 1)) ** 3, shot = after - 1.15, open = shot > 0 ? Math.min(shot / 0.05, 1) * (1 - Math.max(0, Math.min((shot - 0.3) / 0.6, 1))) : 0;
    g.save(); g.beginPath(); g.rect(0, 0, W, CY - 34 - open * 7); g.rect(0, CY - 34 + open * 7, W, H); g.clip();
    for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * 66 * grow, x = CX + Math.cos(a) * r + Math.sin(after * 1.3 + i) * 3, y = CY - 26 * grow - Math.abs(Math.sin(a)) * r * 0.62 + Math.cos(after + i * 2) * 2; g.fillStyle = i % 3 ? 'rgb(168 173 174/.85)' : 'rgb(196 200 200/.85)'; g.beginPath(); g.arc(x, y, 6 + 19 * grow, 0, 7); g.fill(); }
    g.restore();
    if (shot > 0 && shot < 0.12) { g.fillStyle = '#ffe08a'; g.fillRect(0, CY - 35, W, 2); }
  }
  function draw(sec) {
    const turn = Math.floor(sec / END), t = sec % END, after = t - BOOM;
    g.setTransform(2, 0, 0, 2, 0, 0); g.fillStyle = '#33342f'; g.fillRect(0, 0, W, H);
    if (id === 'he') {
      const R = CONFIG.weapons.he.radius, px = 138 / R, d = HE[turn % HE.length], x = CX + d * px;
      if (after > 0) {
        const grow = Math.min(after / 0.25, 1), r = R * px * (1 - (1 - grow) ** 3);
        const fill = g.createRadialGradient(0, 0, 0, 0, 0, r);
        for (let i = 0; i <= 8; i++) fill.addColorStop(i / 8, `rgb(255 ${50 + i * 16} 34/${(0.9 * hurtAt(R * i / 8) / hurtAt(0) + 0.05).toFixed(3)})`);
        g.save(); g.translate(CX, CY); g.scale(1, 0.4); g.fillStyle = fill; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
        g.lineWidth = 1.5; g.strokeStyle = 'rgb(230 228 220/.35)';
        for (const m of [2, 4, 6]) if (m * px < r) { oval(CX, CY, m * px); g.stroke(); }
        g.lineWidth = 2.5; g.strokeStyle = '#ff5a48'; oval(CX, CY, r); g.stroke();
        if (grow === 1) for (const m of d ? [0, 2, 4, 6] : [2, 4, 6]) write(n(hurtAt(m)), CX - m * px, CY + 5, 15, '#fff');
      }
      const dmg = hurtAt(d), dead = dmg >= HEALTH;
      person(x, CY + (d ? 0 : -3), after > 0 ? (dead ? '#ff3b28' : '#d98d6a') : '#8d9a6c', after > 0 && dead ? Math.min(after / 0.3, 1) * 1.45 : 0);
      if (after > 0) {
        const up = Math.min(after / 0.3, 1);
        write(`-${dmg}`, Math.min(x, W - 24), CY - 60 - up * 8, 30, '#ff5a48');
        write(d ? `A ${n(d, 1)} m do centro` : 'No centro do círculo', 10, 22, 17, '#e6e4dc', 'left');
      } else write('Quanto mais no centro, mais dano', 10, 22, 17, '#e6e4dc', 'left');
    } else if (id === 'smoke') {
      person(CX + 104, CY + 6, '#8d9a6c', 0, false); if (after > 0) fog(after);
      write(after > 1.15 ? 'O tiro abre um furo e ela fecha' : 'Tampa a visão dos dois lados', 10, 22, 17, '#e6e4dc', 'left');
    } else {
      const front = FLASH[turn % 2] === 1, k = flashStrength(4, front ? 1 : -1), x = CX + 74;
      person(x, CY + 6, after > 0 && front ? '#f4f4f0' : '#8d9a6c', 0, !front);
      if (after > 0) {
        const r = 30 + Math.min(after / 0.12, 1) * 120, a = Math.max(0, 1 - after / 1.1), glow = g.createRadialGradient(CX, CY - 12, 0, CX, CY - 12, r);
        glow.addColorStop(0, `rgb(255 255 255/${a})`); glow.addColorStop(1, 'rgb(255 255 255/0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
        write(`Cego por ${n(k * CONFIG.weapons.flash.blind, 1)} s`, W - 14, CY - 64, 24, '#fff', 'right');
      }
      write(front ? 'Olhando para a granada' : 'De costas para a granada', 10, 22, 17, '#e6e4dc', 'left');
    }
    grenade(t);
    if (id === 'he' && after > 0 && after < 0.35) { // clarão da explosão
      const k = after / 0.35; g.fillStyle = `rgb(255 214 120/${(1 - k) * 0.95})`; g.beginPath(); g.arc(CX, CY - 8, 14 + k * 46, 0, 7); g.fill();
    }
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (canvas.offsetParent === null) { t0 = 0; return; } // painel fechado: espera sem gastar
    if (!t0) t0 = now;
    draw((now - t0) / 1000);
  }
  return {
    canvas, draw: (which, sec) => { id = which; draw(sec); },
    play(which) { id = which; t0 = 0; cancelAnimationFrame(raf); if (still.matches) draw(END + BOOM + 1); else raf = requestAnimationFrame(loop); },
    stop() { cancelAnimationFrame(raf); },
  };
}
