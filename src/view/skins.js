// Veste as facas. A malha da faca é uma só, na ordem lâmina, cabo, detalhe do cabo (coat); sem skin, sai num desenho só, com o material das armas.
// Com skin, as cores do cabo trocam nos vértices e a lâmina ganha um material de pedra polida, que só roda nos pixels dela.
import * as THREE from 'three';
import { SKINS } from '../skins.js';
import { mesh, NOISE, VIEW_MATERIALS } from './util.js';

const count = (l) => l.reduce((n, p) => n + p.count, 0);
/** Junta a faca. trim: peças que só existem com skin, pintadas de RIM (contorno) ou CORE (miolo). */
export const RIM = 0xffffff, CORE = 0x000000;
export function coat(blade, handle, trim = []) {
  const m = mesh([...blade, ...handle, ...trim]), a = count(blade), b = a + count(handle), all = b + count(trim), g = m.geometry;
  if (a) g.addGroup(0, a, 0); if (all > a) g.addGroup(a, all - a, 1);
  g.setDrawRange(0, b);
  m.userData.coat = { blade: a, bare: b, all, plain: g.attributes.color, painted: {} };
  return m;
}

const c1 = new THREE.Color(), c2 = new THREE.Color();
const noise = (x, y, z) => { const s = Math.sin(x * 211.3 + y * 397.1 + z * 131.7); return 0.5 + 0.5 * s * Math.cos(x * 97 - z * 173 + y * 59); };
/** Cores dos vértices com a skin. low: no Baixo a lâmina também sai daqui, sem material próprio. */
function paint(m, id, low) {
  const u = m.userData.coat, key = id + (low ? 0 : 1); if (u.painted[key]) return u.painted[key];
  const s = SKINS[id], g = m.geometry, P = g.attributes.position, F = g.attributes.finish, from = u.plain.array, to = from.slice();
  for (let i = 0; i < u.all; i++) {
    const o = i * 3, light = (from[o] + from[o + 1] + from[o + 2]) / 3;
    if (i < u.blade) {
      if (!low) { to[o] = light; to[o + 1] = to[o + 2] = 0; continue; } // o material da pedra lê daqui o claro e escuro das faces
      const n = noise(P.getX(i) * 0.2, P.getY(i), P.getZ(i)); c1.set(s.mid).lerp(c2.set(s.tint ?? s.mid), 0.5 * n);
      if (n < 0.45) c1.lerp(c2.set(s.deep), 1 - n / 0.45); else c1.lerp(c2.set(s.hot), (n - 0.45) / 0.55);
      c1.multiplyScalar(0.7 + 0.7 * light);
    } else if (i >= u.bare) c1.set(light > 0.5 ? s.rim : s.core).multiplyScalar(light > 0.5 ? 1.5 : 1);
    else if (F.getX(i) > 0.9) c1.setRGB(from[o], from[o + 1], from[o + 2]).multiplyScalar(0.13); // aço do cabo vira metal escuro
    else continue;
    to[o] = c1.r; to[o + 1] = c1.g; to[o + 2] = c1.b;
  }
  return u.painted[key] = new THREE.BufferAttribute(to, 3);
}

// Pedra: manchas de fumaça dobradas sobre si mesmas, veios escuros e uma parte acesa. Mesma receita nos dois níveis; no Alto entra um ruído fino a mais.
const STONE = (rich) => `
      vec3 sp = vObj * vec3(20.0, 50.0, 42.0) + 3.7;
      float g1 = vNoise(sp), g2 = vNoise(sp * 2.3 + g1 * 2.6 + 11.0);
      float smoke = g1 * 0.55 + g2 * 0.45${rich ? ' + (vNoise(sp * 7.0 + g2 * 3.0) - 0.5) * 0.24' : ''};
      float lit = smoothstep(0.34, 0.6, smoke), vein = smoothstep(0.1, 0.0, abs(g2 - 0.5 + (g1 - 0.5) * 0.5));
      vec3 stone = mix(uDeep, mix(uMid, uTint, smoothstep(0.42, 0.62, g2)), lit);
      stone = mix(stone, uHot, smoothstep(0.58, 0.82, smoke) * 0.7);
      stone *= (1.0 - 0.3 * vein * (1.0 - lit * 0.6)) * mix(0.78, 1.02, smoothstep(0.1, 0.9, vColor.r));
      float keen = smoothstep(0.75, 0.95, vColor.r); // fio da lâmina: mais claro
      stone = mix(stone, uHot * 1.15, keen * 0.22);`;
// Brilho: reflexo do céu na cor da pedra, uma faixa de luz que corre pela lâmina quando ela gira e a quina branca de verniz.
const SHINE = `{
        vec3 eye = normalize(-vEyeS), up = viewMatrix[1].xyz, ray = reflect(-eye, normal); float h = dot(ray, up);
        float rim = 1.0 - max(dot(eye, normal), 0.0); rim *= rim * rim;
        float run = sin((ray.x * 1.3 + h * 1.9 + ray.z * 0.7) * 3.2 + vObj.z * 26.0 + vObj.y * 34.0 + g1 * 1.1), sweep = smoothstep(0.72, 1.0, run);
        float sky = smoothstep(-0.15, 0.55, h);
        outgoingLight += stone * (0.12 + 0.5 * sky) + uHot * sweep * 0.5 + vec3(1.0, 0.97, 0.94) * (sweep * sweep * 0.2 + rim * 0.35 * (0.3 + sky));
      }
      #include <opaque_fragment>`;
const cache = {};
function gem(id, detail) {
  return cache[id + detail] ??= (() => {
    const s = SKINS[id], rich = detail > 1, m = rich ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.16 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    const U = { uDeep: s.deep, uMid: s.mid, uHot: s.hot, uTint: s.tint ?? s.mid };
    m.onBeforeCompile = (sh) => {
      for (const k in U) sh.uniforms[k] = { value: new THREE.Color(U[k]) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; varying vec4 vFin; varying vec3 vObj, vEyeS;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFin = finish; vObj = position; vEyeS = mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + NOISE + ' varying vec3 vEyeS; uniform vec3 uDeep, uMid, uHot, uTint;')
        .replace('#include <color_fragment>', STONE(rich) + '\ndiffuseColor.rgb = stone;')
        .replace('#include <opaque_fragment>', SHINE);
    };
    m.customProgramCacheKey = () => 'viewGem' + detail; // todas as skins dividem o mesmo programa
    return m;
  })();
}

/** Põe a skin (ou '' para a original) em tudo que há dentro de root, no nível de qualidade dado. */
export function dress(root, id, detail) {
  root.traverse((o) => {
    const u = o.userData.coat; if (!u) return;
    const own = VIEW_MATERIALS[detail], g = o.geometry;
    g.setAttribute('color', id ? paint(o, id, !detail) : u.plain); g.setDrawRange(0, id ? u.all : u.bare);
    o.material = !id || !detail || !u.blade ? own : [gem(id, detail), own];
  });
}
