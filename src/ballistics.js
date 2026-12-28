// Como o tiro viaja. Nesta fase tudo é instantâneo (hitscan).
import { CONFIG } from './config.js';
import * as THREE from 'three';

export const MAX_RANGE = 200;

/** Resultado reaproveitável de um tiro. */
export function createShot() {
  const v = () => new THREE.Vector3();
  return {
    origin: v(), direction: v(), end: v(), hit: null, // hit: 'world' | 'character' | null
    world: { distance: 0, point: v(), normal: v(), surface: 'concrete' },
    body: { character: null, part: 'torso', distance: 0, point: v(), normal: v() },
  };
}

/** Raio do centro da câmera: vence o que estiver mais perto, cenário ou personagem. */
function hitscan(env, shot, maxDist = MAX_RANGE) {
  let limit = maxDist;
  shot.hit = null;
  if (env.world.raycast(shot.origin, shot.direction, limit, shot.world)) { shot.hit = 'world'; limit = shot.world.distance; }
  if (env.characters.raycast(shot.origin, shot.direction, limit, shot.body) && shot.body.distance <= limit) shot.hit = 'character';
  if (shot.hit) shot.end.copy(shot.hit === 'character' ? shot.body.point : shot.world.point);
  else shot.end.copy(shot.origin).addScaledVector(shot.direction, maxDist);
  return shot;
}

// Lugar para armas futuras com tempo de viagem: registre aqui, por exemplo, `projectile: fn(env, shot)` e
// aponte CONFIG.weapons[id].ballistics para ela. weapons.js só conhece este registro.
export const BALLISTICS = { hitscan };

/** Dano final. Cabeça é sempre fatal; a distância só reduz tronco e membros. Arredonda uma única vez. */
/** Fogo amigo: o aliado leva só uma parte, com teto por golpe. */
export const friendly = (team, amount) => (team === 'ally' ? Math.min(Math.round(amount * CONFIG.ally.factor), CONFIG.ally.max) : amount);
export function gunDamage(cfg, part, distance) {
  if (part === 'head') return cfg.head;
  const base = part === 'torso' ? cfg.torso : cfg.limb;
  if (!cfg.falloff) return base;
  const [start, end, min] = cfg.falloff;
  const k = Math.min(Math.max((distance - start) / (end - start), 0), 1);
  return Math.round(base * (1 + (min - 1) * k));
}
