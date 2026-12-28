// Visual cartunesco compartilhado: paleta, material toon e contorno a nanquim.
import * as THREE from 'three';

export const PALETTE = {
  ink: 0x24123a, sky: 0x3cc6d0, horizon: 0xffe9b8, ground: 0xf0bf6c, coral: 0xff6847, plum: 0x7a3b8f,
  lemon: 0xffd62e, teal: 0x12939c, cream: 0xfff3d6, sand: 0xf0bf6c, gun: 0x39404f, gunLight: 0x6d7a90, pink: 0xff9fb2, wood: 0xb86b3a, metal: 0x8fa3b8,
};

const ramp = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

const cache = new Map();
/** Material toon. Sem opções extras ele é compartilhado; passe { unique:true } para poder animar a cor. */
export function toon(color, { unique = false, ...opts } = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!unique && cache.has(key)) return cache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...opts });
  if (!unique) cache.set(key, m);
  return m;
}

const inkCache = new Map();
/** Material do contorno: casco invertido, empurrado pela normal. thickness em metros. */
export function inkMaterial(thickness = 0.025, color = PALETTE.ink) {
  const key = `${thickness}|${color}`;
  if (inkCache.has(key)) return inkCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>',
      `vec3 transformed = position + normalize(normal) * ${thickness.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => key;
  inkCache.set(key, m);
  return m;
}

/** Adiciona contorno como filho do mesh. Prefira geometrias arredondadas: cantos vivos abrem fresta. */
export function outline(mesh, thickness = 0.025, color = PALETTE.ink) {
  const o = new THREE.Mesh(mesh.geometry, inkMaterial(thickness, color));
  o.name = 'outline';
  o.raycast = () => {};
  mesh.add(o);
  return mesh;
}
