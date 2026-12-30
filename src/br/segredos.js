// O que é escondido na ilha: as portas dos bunkers (metade deles por partida), o computador nuclear e o míssil.
import * as THREE from 'three';
import { matte } from '../look.js';

const UP = new THREE.Vector3(0, 1, 0);
export const FALL_TIME = 3.6; // s do míssil no céu

export function createSecrets({ root, info, blocks }) {
  const solid = matte(0xffffff, { vertexColors: true }), g = new THREE.Group(); root.add(g);
  const mesh = (geometry, material = solid, to = g) => { const m = new THREE.Mesh(geometry, material); m.raycast = () => {}; to.add(m); return m; };
  const glow = (c, a) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: a, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const slab = ({ plug: b }) => [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, 0x9d9a91];
  let walls = null;
  // Porta de aço que sobe, com o painel no meio. O brilho é só um fio de luz na fresta de baixo. A forma é uma só, dividida entre as portas da partida.
  const S = {
    leaf: blocks([[0.2, 2.36, 2.36, -0.2, 1.18, 0, 0x4a5057], ...[-0.8, 0, 0.8].map((z) => [0.05, 2.2, 0.1, -0.09, 1.18, z, 0x343a40]), [0.05, 0.12, 2.3, -0.09, 0.3, 0, 0x343a40], [0.05, 0.12, 2.3, -0.09, 2.1, 0, 0x343a40], [0.09, 0.46, 0.34, -0.06, 1.3, 0.42, 0x1b1e22],
      ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((k) => [0.03, 0.06, 0.06, -0.01, 1.36 - r * 0.085, 0.34 + k * 0.08, 0xaeb4b8]))]),
    screen: new THREE.BoxGeometry(0.02, 0.06, 0.24).translate(-0.01, 1.46, 0.42), crack: new THREE.PlaneGeometry(0.5, 2.3).rotateX(-Math.PI / 2).translate(0.27, 0.02, 0),
    // Bancadas de aço nas duas laterais e um expositor no fundo, onde ficam as armas.
    room: blocks([...[-1, 1].flatMap((k) => [[4.6, 0.1, 0.9, 0, 0.72, k * 2.85, 0x3a4046], [4.6, 0.03, 0.06, 0, 0.785, k * 2.42, 0xffc247], ...[-2.1, 0, 2.1].map((x) => [0.12, 0.68, 0.7, x, 0.34, k * 2.85, 0x2a2d31]), [4.6, 1.25, 0.06, 0, 1.55, k * 3.86, 0x4a2a22]]), [0.9, 0.1, 3.3, -2.95, 0.72, 0, 0x3a4046], [0.06, 0.03, 3.3, -2.52, 0.785, 0, 0xffc247], ...[-1.4, 1.4].map((z) => [0.7, 0.68, 0.12, -2.95, 0.34, z, 0x2a2d31]), [0.06, 1.3, 3.3, -3.92, 1.55, 0, 0x4a2a22]]),
    lamps: blocks([-1, 1].flatMap((k) => [[7.4, 0.06, 0.1, 0, 2.62, k * 3.8, 0xffe7b0], [1.6, 0.05, 0.12, 0, 2.86, k * 1.2, 0xfff3d8]])),
  };
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), warm = matte(0xffffff, { vertexColors: true }), gleam = glow(0xffb52e, 0.35); warm.emissive.setHex(0x3a2c18); // embaixo da terra não chega sol: um pouco de luz própria
  const doors = info.pits.map((p) => {
    const g2 = new THREE.Group(), leaf = new THREE.Group(), room = new THREE.Group(), led = new THREE.MeshBasicMaterial({ color: 0xffb52e, toneMapped: false }); g.add(g2, room); g2.add(leaf); g2.position.set(p.door.x, 0.06, p.door.z); room.position.set(p.room.x, 0.06, p.room.z);
    mesh(S.leaf, solid, leaf); mesh(S.screen, led, leaf); const crack = mesh(S.crack, gleam, g2); mesh(S.room, warm, room); mesh(S.lamps, lit, room); return { p, on: false, open: false, slide: 0, door: g2, leaf, room, led, crack };
  });
  // Computador velho, sem luz nenhuma.
  const pc = mesh(blocks([[0.34, 0.28, 0.3, 0, 0.27, -0.04, 0x9c9684], [0.27, 0.19, 0.02, 0, 0.285, 0.115, 0x14201a], [0.4, 0.1, 0.36, 0, 0.07, -0.04, 0x8a8474], [0.1, 0.015, 0.01, 0.1, 0.075, 0.143, 0x3a3a36], [0.36, 0.03, 0.13, 0, 0.02, 0.25, 0xa8a290], ...[0, 1, 2].map((r) => [0.32, 0.012, 0.025, 0, 0.038, 0.215 + r * 0.033, 0x6e695c])]));

  // ---------- Míssil ----------
  const rocket = new THREE.Group(); root.add(rocket); rocket.visible = false;
  mesh(new THREE.CylinderGeometry(1.3, 1.3, 12, 14), matte(0xd9dcdc), rocket); mesh(new THREE.ConeGeometry(1.3, 3.6, 14).translate(0, 7.8, 0), matte(0xb8322a), rocket); for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(2.6, 2.4, 0.2).translate(1.6, -5, 0).rotateY(i * Math.PI / 2), matte(0xb8322a), rocket);
  mesh(new THREE.ConeGeometry(1.1, 16, 12).rotateX(Math.PI).translate(0, -14, 0), glow(0xffa030, 0.7), rocket);
  const cloud = new THREE.Group(); root.add(cloud); cloud.visible = false; const smoke = new THREE.MeshLambertMaterial({ color: 0x6b5a50, emissive: 0xff6a20, emissiveIntensity: 1 });
  const cap = mesh(new THREE.TorusGeometry(26, 17, 12, 24).rotateX(Math.PI / 2).translate(0, 96, 0), smoke, cloud); mesh(new THREE.SphereGeometry(30, 18, 12).scale(1, 0.75, 1).translate(0, 104, 0), smoke, cloud); mesh(new THREE.CylinderGeometry(11, 24, 96, 18, 1, true).translate(0, 46, 0), smoke, cloud); const ring = mesh(new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), cloud);
  const from = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3();

  return {
    /** Começo da partida: quais portas existem. */
    set(panels) {
      if (walls) { g.remove(walls); walls.geometry.dispose(); } const list = info.pits.filter((_, i) => !panels[i]).map(slab); walls = list.length ? mesh(blocks(list)) : null;
      doors.forEach((d, i) => { d.on = !!panels[i]; d.open = !!panels[i]?.open; d.slide = d.open ? 2.32 : 0; d.leaf.position.y = d.slide; d.crack.visible = !d.open; d.led.color.setHex(d.open ? 0x39ff9a : 0xffb52e); d.door.visible = d.room.visible = false; });
      rocket.visible = cloud.visible = false;
    },
    /** Onde está o computador, ou null (yaw: para onde a tela olha). */
    computer(computer, yaw) {
      pc.visible = !!computer; if (computer) { pc.position.set(computer.x, computer.y, computer.z); pc.quaternion.setFromAxisAngle(UP, yaw + Math.PI); }
    },
    open(i) { const d = doors[i]; if (d) { d.open = true; d.led.color.setHex(0x39ff9a); } },
    /** t: segundos desde o código certo. */
    nuke(t, at) {
      const k = Math.min(1, t / FALL_TIME); to.set(at.x, at.y, at.z); from.set(at.x + 130, at.y + 420, at.z + 60); rocket.visible = k < 1; dir.copy(to).sub(from).normalize(); rocket.position.lerpVectors(from, to, k * k * 0.6 + k * 0.4); rocket.quaternion.setFromUnitVectors(UP, dir);
      cloud.visible = k >= 1; if (cloud.visible) { const u = t - FALL_TIME, s = 1 - Math.exp(-u * 1.1); cloud.position.set(at.x, at.y - 6, at.z); cloud.scale.set(0.25 + s * 0.95, 0.12 + s, 0.25 + s * 0.95); smoke.emissiveIntensity = Math.max(0.05, 1.5 * Math.exp(-u * 0.6)); cap.rotation.y = u * 0.2; ring.scale.setScalar(20 + u * 90); ring.position.y = 9 / cloud.scale.y; ring.material.opacity = Math.max(0, 0.8 - u * 0.25); }
    },
    update(dt, time, eye) {
      for (const d of doors) { if (!d.on) continue; const near = eye.y < 14 && Math.hypot(eye.x - d.p.door.x, eye.z - d.p.door.z) < 40; d.door.visible = near; d.room.visible = near && d.slide > 0; if (d.open && d.slide < 2.32) { d.slide = Math.min(2.32, d.slide + dt * 1.1); d.leaf.position.y = d.slide; if (d.slide > 2) d.crack.visible = false; } }
      gleam.opacity = 0.26 + 0.12 * Math.sin(time * 1.7);
    },
  };
}
