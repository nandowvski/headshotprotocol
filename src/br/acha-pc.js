// AJUDA TEMPORÁRIA DE TESTE: V mostra onde está o computador nuclear, só nas partidas contra bots. Sai quando o Nando aprovar a bomba.
// Para remover: apagar este arquivo e as linhas com `finder` em partida.js.
import * as THREE from 'three';

export function createFinder({ root, camera, blocked }) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xff3df0, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false, fog: false }), g = new THREE.Group(); root.add(g); g.visible = false;
  for (const [w, h, d, y, z] of [[0.36, 0.3, 0.32, 0.27, -0.04], [0.42, 0.1, 0.4, 0.07, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, y, z), mat); m.raycast = () => {}; m.renderOrder = 999; m.frustumCulled = false; g.add(m); }
  const tag = document.createElement('div'); tag.id = 'acha-pc'; tag.style.cssText = 'position:fixed;left:0;top:0;z-index:30;display:none;pointer-events:none;padding:4px 10px;border-radius:4px;background:rgba(20,8,24,.82);border:1px solid #ff3df0;color:#fff;font:600 15px/1.25 "Saira Condensed",sans-serif;text-align:center;white-space:pre'; document.body.append(tag);
  let on = false, allowed = false; const p = new THREE.Vector3();
  addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && allowed && !blocked() && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) on = !on; }, true); // captura: o jogo engole a tecla logo depois
  let text = ''; const write = (t) => { if (t !== text) tag.textContent = text = t; };
  const hide = () => { g.visible = false; tag.style.display = 'none'; };
  return {
    /** ok: a ajuda vale agora (não vale online, na sala de espera nem no fim). at: onde está o computador, ou null antes de ele surgir. */
    update(ok, at, code, left) {
      allowed = ok; if (!ok || !on) { hide(); return; } tag.style.display = 'block';
      if (!at) { const n = Math.ceil(Math.max(0, left)); g.visible = false; write(`O computador ainda não apareceu\nSurge em ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}. Código ${code}`); tag.style.transform = `translate(${innerWidth / 2}px,${(innerHeight * 0.24).toFixed(0)}px) translate(-50%,0)`; return; }
      const far = Math.hypot(at.x - camera.position.x, at.y + 0.3 - camera.position.y, at.z - camera.position.z), up = at.y + 1.6 - camera.position.y;
      g.visible = true; g.position.set(at.x, at.y, at.z); g.scale.setScalar(Math.max(1, far / 14)); // de longe cresce, para continuar visível
      p.set(at.x, at.y + 0.3, at.z).applyMatrix4(camera.matrixWorldInverse); const back = p.z > 0; p.applyMatrix4(camera.projectionMatrix); let x = back ? -p.x : p.x, y = back ? -p.y : p.y; const m = Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.62);
      if (back || m > 1) { x /= m || 1; y /= m || 1; } // fora da tela: a placa fica na borda do lado certo
      tag.style.transform = `translate(${((x + 1) / 2 * innerWidth).toFixed(0)}px,${((1 - y) / 2 * innerHeight + 22).toFixed(0)}px) translate(-50%,0)`;
      write(`Computador: ${Math.round(far)} m${far < 40 && Math.abs(up) > 2 ? (up > 0 ? ', andar de cima' : ', andar de baixo') : ''}\nCódigo ${code}`);
    },
  };
}
