// Ficha do item escolhido: boneco com o dano por parte do corpo, números da arma e a animação das granadas.
// Tudo sai de CONFIG e das mesmas contas do jogo (ballistics.js): mudou lá, mudou aqui.
import { CONFIG } from './config.js';
import { blastDamage, flashStrength, shotDamage, pierced } from './ballistics.js';

const n = (v, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const HEALTH = CONFIG.character.health;
const KINDS = { rifle: 'Rifle', sniper: 'Sniper', pistol: 'Pistola', knife: 'Faca', grenade: 'Granada' };
const guns = Object.values(CONFIG.weapons).filter((w) => w.kind === 'gun');
const top = (key) => Math.max(...guns.map((w) => w[key]));
const TOP = { rpm: top('rpm'), reload: top('reload'), mag: top('mag'), run: Math.max(...Object.values(CONFIG.weight).map((w) => w.run)) };

// Boneco de frente. Cada parte ganha a cor do dano que leva.
const BODY = `<svg viewBox="0 0 310 214" role="img">
<g class="limb"><path d="M41 90 36 108l-6 32 12 4 10-32 4-9zM131 90l5 18 6 32-12 4-10-32-4-9z"/><path d="M63 162h20l-1 42H60zM89 162h20l3 42H90z"/></g>
<g class="torso"><path d="M60 62 46 66 40 89l16 12 6-17zM112 62l14 4 6 23-16 12-6-17z"/><path d="M64 118h20l-1 43H62zM88 118h20l2 43H89z"/><path d="M62 56q24-10 48 0l4 8-6 32 1 24H63l1-24-6-32z"/></g><path class="head" d="M86 8c10 0 16 7 16 17s-6 20-16 20-16-10-16-20S76 8 86 8z"/>
<g class="lead"><path d="M104 26h62M112 92h54M110 172h56"/></g>
<g class="tag"></g></svg>`;
const shots = (d) => { const k = Math.ceil(HEALTH / d); return k === 1 ? 'mata com 1 tiro' : `mata com ${k} tiros`; };
const tone = (d) => `color-mix(in srgb, #ff3b28 ${Math.round(Math.min(d / HEALTH, 1) ** 0.7 * 100)}%, #6b6156)`;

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
  /** parts: [cabeça, tronco, membros], cada um [título, dano, observação]. */
  function body(parts) {
    figure.innerHTML = BODY;
    const svg = figure.firstChild;
    svg.setAttribute('aria-label', parts.map((p) => `${p[0]} ${p[1]}`).join(', '));
    ['head', 'torso', 'limb'].forEach((c, i) => {
      svg.querySelector(`.${c}`).style.fill = tone(parts[i][1]);
      const y = [26, 92, 166][i];
      svg.querySelector('.tag').insertAdjacentHTML('beforeend', `<text x="174" y="${y - 9}">${parts[i][0]}</text><text class="num" x="174" y="${y + 17}">${n(parts[i][1])}</text><text class="sub" x="174" y="${y + 32}">${parts[i][2]}</text>`);
    });
  }

  function show(id) {
    if (id === shown) return;
    shown = id;
    const w = CONFIG.weapons[id];
    name.textContent = w.name; rows.replaceChildren(); film.stop();
    kind.textContent = KINDS[w.category] + (w.kind === 'gun' ? ` · ${w.auto ? 'automática' : w.boltTime ? 'ferrolho, um tiro por vez' : 'um tiro por clique'}` : '');
    if (w.kind === 'gun') {
      body([['Cabeça', w.head], ['Tronco, ombro, coxa', w.torso], ['Antebraço e canela', w.limb]].map(([a, d]) => [a, d, shots(d)]));
      row('Velocidade de disparo', `${n(w.rpm)} tiros/min`, w.rpm / TOP.rpm);
      row('Tempo de recarga', `${n(w.reload, 2)} s`, w.reload / TOP.reload);
      row('Munição', `${w.mag} no pente, ${free ? 'reserva infinita' : `${w.reserve} na reserva`}`, w.mag / TOP.mag);
      row('Velocidade correndo', `${n(CONFIG.weight[w.category].run, 1)} m/s`, CONFIG.weight[w.category].run / TOP.run);
      row('Atirando em movimento', `${Math.round((CONFIG.moving.factor - 1) * 100)}% de dano${w.headAlways ? ', menos na cabeça' : ''}`);
      const through = (surface, path) => { const keep = pierced(w, surface, path); return keep ? n(shotDamage(w, 'torso', 0, keep)) : 'não vara'; };
      row('Varando vidro, chapa, parede', [through('glass', 0.05), through('metal', 0.05), through('concrete', 0.34)].join(' · '));
      row('Pelo meio do contêiner', through('metal', 2.3));
    } else if (w.kind === 'knife') {
      const { quick, heavy, backMultiplier: k } = w;
      body([['Golpe rápido', quick.damage, `${quick.damage * k} pelas costas`], ['Golpe forte', heavy.damage, `${heavy.damage * k} pelas costas`], ['Qualquer parte', quick.damage, 'o dano é o mesmo']]);
      row('Tempo do golpe rápido', `${n(quick.time, 2)} s`, quick.time); row('Tempo do golpe forte', `${n(heavy.time, 2)} s`, heavy.time);
      row('Alcance', `${n(w.reach, 1)} m`, w.reach / 2.5); row('Velocidade correndo', `${n(CONFIG.weight.knife.run, 1)} m/s`, CONFIG.weight.knife.run / TOP.run);
    } else {
      figure.replaceChildren(film.canvas); film.play(id);
      if (id === 'he') {
        row('Dano no centro', n(hurtAt(0)), 1); row('Dano a 4 m', n(hurtAt(4)), hurtAt(4) / w.damage);
        row('Alcance da explosão', `${n(w.radius, 1)} m`);
      } else { row('Cegueira de frente', `até ${n(w.blind * flashStrength(0, 1), 1)} s`, 1); row('Cegueira de costas', `até ${n(w.blind * flashStrength(0, -1), 1)} s`, flashStrength(0, -1)); row('Alcance da luz', `${w.radius} m`); }
      row('Explode em', `${n(w.fuse, 1)} s`); row('Quantidade', free ? 'infinita no treino' : '1 por rodada');
    }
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
    g.save(); g.translate(x, y - 5); g.rotate(t * 9 * (fall < 1 ? 1 : 0.3)); g.fillStyle = id === 'he' ? '#5d7040' : '#b8bdc0'; g.strokeStyle = '#15171a'; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(-4.5, -6, 9, 12, 3.5); g.fill(); g.stroke(); g.fillStyle = '#c39a45'; g.fillRect(-2.5, -9, 5, 3.5); g.restore();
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
