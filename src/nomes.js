// Nomes na tela, em todos os modos: o do inimigo, bem pequeno ao lado da mira, só enquanto ela está em cima dele e ele está à vista;
// e o dos aliados, na cabeça deles, mesmo atrás da parede (no Battle Royale quem desenha os aliados é src/br/partida.js).
import * as THREE from 'three';

const EVERY = 0.07, FAR = 300, STAY = 0.12; // s entre olhadas; m; s que o nome fica depois que a mira sai
const NEAR = 70; // px do centro em que o nome do aliado fica fraco, para não atrapalhar a mira

/** hidden(): a tela está branca da flash ou no replay da morte. */
export function createNames({ camera, world, characters, player, smoke, match, hidden }) {
  const aim = document.getElementById('aimName'), box = document.getElementById('allyNames');
  const dir = new THREE.Vector3(), at = new THREE.Vector3(), hit = { character: null, part: '', distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() }, wall = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const tags = []; // elementos reaproveitados
  let wait = 0, stay = 0, target = null, shown = '';

  /** Moita grande no caminho esconde, como para os bots do Battle Royale. */
  function bushed(o, l) {
    const list = world.info?.bushes; if (!list || l < 3) return false;
    for (const b of list) { const t = Math.min(l, (b.x - o.x) * dir.x + (b.z - o.z) * dir.z); if (t > 1.2 && Math.hypot(o.x + dir.x * t - b.x, o.z + dir.z * t - b.z) < b.s * 0.72 && o.y + dir.y * t < b.y + b.s * 0.68) return true; }
    return false;
  }
  function look() {
    const o = camera.position; camera.getWorldDirection(dir);
    if (!characters.raycast(o, dir, FAR, hit, match.state?.eyes?.on ? match.state.watching : undefined) || hit.character.team === 'ally') return null;
    const l = hit.distance; at.copy(o).addScaledVector(dir, l);
    return world.raycast(o, dir, l, wall, true) || bushed(o, l) || smoke.blocks(o, at) ? null : hit.character;
  }
  function tag(i) {
    if (!tags[i]) { const el = document.createElement('span'); box.append(el); tags[i] = { el, name: '', on: false, dim: false, at: '' }; }
    return tags[i];
  }
  function allies(off) {
    let n = 0;
    if (!off && !match.royale) for (const c of characters.list) {
      if (!c.alive || c.team !== 'ally' || (match.active && match.state.eyes?.on && c === match.state.watching)) continue;
      at.set(c.position.x, c.position.y + c.body.height + 0.32, c.position.z).project(camera);
      if (at.z > 1 || Math.abs(at.x) > 1.05 || Math.abs(at.y) > 1.05) continue;
      const t = tag(n++), x = at.x * innerWidth / 2, y = -at.y * innerHeight / 2, dim = Math.hypot(x, y) < NEAR, to = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
      if (t.name !== c.name) t.el.textContent = t.name = c.name;
      if (t.at !== to) t.el.style.transform = t.at = to;
      if (t.dim !== dim) t.el.classList.toggle('dim', t.dim = dim);
      if (!t.on) { t.on = true; t.el.hidden = false; }
    }
    for (; n < tags.length; n++) if (tags[n].on) { tags[n].on = false; tags[n].el.hidden = true; }
  }

  return {
    update(dt, playing) {
      const off = !playing || hidden(), eyes = match.active && match.state.eyes?.on;
      allies(off);
      if (off || (player.state.alive === false && !eyes)) { target = null; stay = wait = 0; } else {
        if (target && (stay -= dt) <= 0) target = null;
        if ((wait -= dt) <= 0) { wait = EVERY; const c = look(); if (c) { target = c; stay = EVERY + STAY; } }
        if (target && !target.alive) target = null;
      }
      const name = target?.name ?? '';
      if (name !== shown) { shown = name; if (name) aim.textContent = name; aim.classList.toggle('on', !!name); }
    },
  };
}
