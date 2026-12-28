// Visual compartilhado: realismo leve. Paleta militar de campo de treino, material fosco e contorno de time.
import * as THREE from 'three';

export const PALETTE = {
  ink: 0x15171a, sky: 0x6f9cc2, horizon: 0xd9dfdf,
  concrete: 0x98958c, concreteDark: 0x6f6d67, plaster: 0xc4b698, sand: 0xb39a72, asphalt: 0x55575a, rust: 0x8c4a2f,
  wood: 0x8a6544, woodDark: 0x5e432d, metal: 0x7b848b, gun: 0x2a2d31, gunLight: 0x5d646b, steel: 0xaeb4b8, brass: 0xc39a45,
  olive: 0x5a6144, tan: 0xa38b62, black: 0x1d1f22, glove: 0x2b2d2c, sleeve: 0x5d6348, safety: 0xd9742b, white: 0xe6e4dc,
};
/** Cor do contorno por time: inimigo vermelho, aliado azul. */
export const TEAM = { enemy: 0xff2b2b, ally: 0x2f8dff };

const cache = new Map();
/** Material fosco. Sem opções extras ele é compartilhado; passe { unique:true } para poder animar a cor. */
export function matte(color, { unique = false, ...opts } = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!unique && cache.has(key)) return cache.get(key);
  const m = new THREE.MeshLambertMaterial({ color, ...opts });
  if (!unique) cache.set(key, m);
  return m;
}
