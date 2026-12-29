// Testes dos personagens: hitbox contra a malha visível (CPU e pixels), passos sem patinar, dt, colisão, vida.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: 'tools/characters.html', width: 480, height: 480 });
await page.waitForFunction(() => window.ready);
let bad = 0;
const ok = (c, name, info = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FALHA', name, info); };
const run = (fn, arg) => page.evaluate(fn, arg);

// Preparos comuns dentro da página
await run(() => {
  const { THREE, make, BONES, BONE_PART, sharedModel } = T;
  T.drawn = (m, step) => [...new Set(m.geometry.index.array)].filter((_, i) => i % step === 0); // vértices desenhados (o buffer guarda as armas de todos os tipos)
  let seed = 7; T.rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  T.poses = {
    parado: { t: 1 }, andando: { gait: 'walk', t: 2.13 }, correndo: { gait: 'run', t: 2.07 }, correndo2: { gait: 'run', t: 2.21 }, agachado: { gait: 'crouch', t: 2.4 }, pulando: { gait: 'jump', t: 2.45 },
    curva: { gait: 'run', t: 1.35, route: [{ x: 0, z: -4, gait: 'run' }, { x: -8, z: -4, gait: 'run' }] }, tranco: { t: 1, flinch: true }, trancoCorrendo: { gait: 'run', t: 1.5, flinch: true }, renascendo: { t: 0.1, pop: true }, ofuscado: { t: 1, blind: 1.3 }, ofuscadoCorrendo: { gait: 'run', t: 2, blind: 0.25 }, explosao: { t: 1, blast: true },
  };
  T.pose = (p) => {
    const route = p.route || (p.gait ? [{ x: 0, z: p.gait === 'jump' ? -17 : -200, gait: p.gait }] : null);
    const G = make([{ position: [0, 0, 0], route }]), c = G.chars.list[0];
    for (let t = 0; t < p.t; t += 1 / 120) G.chars.update(1 / 120);
    if (p.pop) { G.chars.damage(c, 100, { part: 'head' }); for (let i = 0; i < 500 && !c.alive; i++) G.chars.update(1 / 60); G.chars.update(0.07); }
    if (p.flinch) { G.chars.damage(c, 45, { part: 'torso', direction: new THREE.Vector3(0.6, 0, 0.8) }); for (let i = 0; i < 9; i++) G.chars.update(1 / 120); }
    if (p.blind) { G.chars.blind(c, 3); for (let t = 0; t < p.blind; t += 1 / 120) G.chars.update(1 / 120); }
    if (p.blast) { G.chars.damage(c, 70, { part: 'torso', direction: new THREE.Vector3(0.5, 0.1, 0.8), blast: true, distance: 3 }); for (let i = 0; i < 10; i++) G.chars.update(1 / 120); }
    return { G, c };
  };
});

// 1. Tiro contra THREE.Raycaster na malha visível real
const N = Number(process.env.RAYS || 600);
for (const dist of [1.2, 12, 45]) {
  const r = await run(([N, dist]) => {
    const { THREE, sharedModel, BONE_PART } = T, res = {}, out = {};
    for (const name in T.poses) {
      const { G, c } = T.pose(T.poses[name]), mesh = c.rig.mesh, geo = mesh.geometry;
      geo.setDrawRange(0, sharedModel().hitCount); // sem o rifle
      const rc = new THREE.Raycaster(), skin = geo.attributes.skinIndex; let hits = 0, mis = 0, part = 0, maxd = 0;
      const o = new THREE.Vector3(), d = new THREE.Vector3();
      for (let i = 0; i < N; i++) {
        const a = T.rnd() * 6.283, el = (T.rnd() - 0.35) * (dist < 2 ? 1.4 : 0.6);
        o.set(c.position.x + Math.sin(a) * dist * Math.cos(el), c.position.y + 1 + Math.sin(el) * dist, c.position.z + Math.cos(a) * dist * Math.cos(el));
        d.set(c.position.x + (T.rnd() - 0.5) * 1.1, c.position.y + T.rnd() * 1.95, c.position.z + (T.rnd() - 0.5) * 1.1).sub(o).normalize();
        rc.set(o, d); const h = rc.intersectObject(mesh, false)[0], m = G.chars.raycast(o, d, 200, out);
        if (h) hits++;
        if (!!h !== m) mis++; else if (h) { maxd = Math.max(maxd, Math.abs(h.distance - out.distance)); if (BONE_PART[skin.getX(h.face.a)] !== out.part) part++; }
      }
      geo.setDrawRange(0, Infinity);
      res[name] = { hits, mis, part, maxd };
    }
    return res;
  }, [dist === 12 ? N : N / 3, dist]);
  for (const k in r) ok(r[k].mis === 0 && r[k].part <= 1 && r[k].maxd < 1e-3 && r[k].hits > N * 0.04, `raio ${dist} m ${k}`, JSON.stringify(r[k]));
}

// 2. Pixels desenhados pela GPU contra o tiro (silhueta e parte do corpo)
const px = await run(() => {
  const { THREE, renderer, BONE_PART, BONES, sharedModel } = T, S = 240, rt = new THREE.WebGLRenderTarget(S, S), buf = new Uint8Array(S * S * 4), res = {}, col = { head: 0xff0000, torso: 0x00ff00, arm: 0x0000ff, leg: 0xffff00, thigh: 0x00ffff };
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), cam = new THREE.PerspectiveCamera(20, 1, 0.1, 100), rc = new THREE.Raycaster(), out = {};
  THREE.ColorManagement.enabled = false;
  for (const key of [...Object.keys(T.poses), 'parado Baixo', 'correndo Baixo', 'ofuscado Baixo', 'parado Alto']) {
    const [name, level] = key.split(' '), { G, c } = T.pose(T.poses[name]); if (level) G.chars.setQuality({ detail: level === 'Alto' ? 2 : 0 });
    const g = c.rig.mesh.geometry.clone(), n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color();
    for (let i = 0; i < n; i++) { k.setHex(col[BONE_PART[g.attributes.skinIndex.getX(i)]] ?? 0); k.toArray(a, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setDrawRange(0, level === 'Baixo' ? sharedModel().lowHitCount : sharedModel().hitCount);
    const m0 = c.rig.mesh.material, g0 = c.rig.mesh.geometry; c.rig.mesh.material = mat; c.rig.mesh.geometry = g; c.rig.outline.visible = false; G.scene.background = null;
    G.scene.traverse((o) => { if (o.name === 'floor' || o.name === 'sombras') o.visible = false; });
    cam.position.set(c.position.x + 3.6, c.position.y + 1.4, c.position.z - 5); cam.lookAt(c.position.x, c.position.y + 0.95, c.position.z); cam.updateMatrixWorld();
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.setScissorTest(false); renderer.clear(); renderer.render(G.scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf); renderer.setRenderTarget(null);
    let solid = 0, mis = 0, wrong = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      rc.setFromCamera({ x: (x + 0.5) / S * 2 - 1, y: (y + 0.5) / S * 2 - 1 }, cam);
      const i = (y * S + x) * 4, drawn = buf[i + 3] > 0, h = G.chars.raycast(rc.ray.origin, rc.ray.direction, 100, out);
      if (drawn) solid++;
      if (drawn !== h) mis++; else if (h) { const v = col[out.part]; if ((buf[i] > 128) !== !!(v & 0xff0000) || (buf[i + 1] > 128) !== !!(v & 0xff00) || (buf[i + 2] > 128) !== !!(v & 0xff)) wrong++; }
    }
    res[key] = { solid, mis, wrong }; c.rig.mesh.material = m0; c.rig.mesh.geometry = g0;
  }
  THREE.ColorManagement.enabled = true;
  return res;
});
for (const k in px) ok(px[k].solid > 1500 && px[k].mis / px[k].solid < 0.004 && px[k].wrong / px[k].solid < 0.004, `pixels ${k}`, JSON.stringify(px[k]));

// 3. Um palmo ao lado da cabeça erra; no meio acerta, a 45 m, em todas as poses
const palm = await run(() => {
  const { THREE, BONES, SIZE } = T, out = {}, r = {};
  for (const name in T.poses) {
    const { G, c } = T.pose(T.poses[name]), e = c.rig.bones[BONES.head].matrixWorld, h = new THREE.Vector3(0, SIZE.HEAD_Y, 0).applyMatrix4(e), v = { n: 0, center: 0, side: 0, top: 0 };
    for (let i = 0; i < 24; i++) {
      const a = i * 0.2618, o = new THREE.Vector3(h.x + Math.sin(a) * 45, h.y, h.z + Math.cos(a) * 45), go = (dx, dy) => { const d = h.clone().add(new THREE.Vector3(Math.cos(a) * dx, dy, -Math.sin(a) * dx)).sub(o).normalize(); return G.chars.raycast(o, d, 60, out) ? out.part : null; };
      v.n++; if (go(0, 0) === 'head') v.center++; if (go(0.42, 0) === null && go(-0.42, 0) === null) v.side++; if (go(0, 0.46) === null) v.top++;
    }
    r[name] = v;
  }
  return r;
});
for (const k in palm) { const v = palm[k]; ok((v.center === v.n || (/ofuscado/.test(k) && v.center > v.n * 0.6)) && v.side >= v.n - 0 && v.top === v.n, `palmo 45 m ${k}`, JSON.stringify(v)); }

// 4. Pés: apoio sem patinar, sem afundar, sem salto entre quadros; altura do corpo
const gait = await run(() => {
  const { THREE, make, BONES, SIZE } = T, r = {};
  for (const [name, route, slope] of [['walk', [{ x: 0, z: -300, gait: 'walk' }]], ['run', [{ x: 0, z: -300, gait: 'run' }]], ['crouch', [{ x: 0, z: -300, gait: 'crouch' }]], ['jump', [{ x: 0, z: -9, gait: 'jump' }, { x: 0, z: -18, gait: 'jump' }, { x: 0, z: -400, gait: 'run' }]], ['ramp', [{ x: 300, z: 0, gait: 'run' }], 0.3],
    ['loop', [{ x: 0, z: -6, gait: 'run' }, { x: -6, z: -6, gait: 'walk' }, { x: -6, z: 0, gait: 'crouch' }, { x: 0, z: 0, gait: 'jump' }]]]) {
    const G = make([{ position: [0, 0, 0], route, yaw: slope ? -1.57 : 0 }], { slope: slope || 0 }), c = G.chars.list[0], dt = 1 / 120, v = new THREE.Vector3(), prev = [], pv = [], pp = [];
    let sf = 0, sn = 0, grip = 0, arm = 0, topEnd = 0, slide = 0, jerk = 0, minY = 9, maxTop = 0, reach = 0, worst = '', maxYaw = 0, ly = c.yaw;
    const inv = new THREE.Matrix4();
    for (let i = 0; i < 120 * 9; i++) {
      G.chars.update(dt);
      maxYaw = Math.max(maxYaw, Math.abs(Math.atan2(Math.sin(c.yaw - ly), Math.cos(c.yaw - ly))) / dt); ly = c.yaw;
      const g = slope ? slope * Math.max(0, c.position.x) : 0;
      c.rig.feet.forEach((f, k) => {
        const p = c.rig.bones[k ? BONES.footR : BONES.footL].matrixWorld, sole = new THREE.Vector3(0, -SIZE.ANKLE, -SIZE.TOE).applyMatrix4(p); // ponta da sola
        if (!f.swing && c.onGround && c.rig.air < 0.02) { if (pp[k] && f.pitch <= 0) { sn++; if (Math.hypot(sole.x - pp[k].x, sole.z - pp[k].z) / dt > 0.05) sf++; slide = Math.max(slide, Math.hypot(sole.x - pp[k].x, sole.z - pp[k].z) / dt); } pp[k] = sole; if (i > 5 && !slope) minY = Math.min(minY, sole.y - c.position.y); } else pp[k] = null;
      });
      // aceleração de cada osso relativa ao corpo
      inv.copy(c.rig.root.matrixWorld).invert();
      for (const b of [0, 1, 2, 4, 6, 9, 12]) {
        v.setFromMatrixPosition(c.rig.bones[b].matrix); const q = prev[b], w = pv[b];
        if (q) { const s = v.clone().sub(q).divideScalar(dt); if (w && i > 3) { const j = s.distanceTo(w); if (j > jerk) { jerk = j; worst = `${c.rig.bones[b].name}@${(i * dt).toFixed(2)}`; } } pv[b] = s; }
        prev[b] = v.clone();
      }
      { const M = c.rig.bones, a = new THREE.Vector3(-SIZE.SHOULDER_X, SIZE.SHOULDER_Y, -0.01).applyMatrix4(M[1].matrix), h = new THREE.Vector3(0, -SIZE.FOREARM, 0).applyMatrix4(M[4].matrix); arm = Math.max(arm, a.distanceTo(h) / SIZE.REACH); h.sub(new THREE.Vector3().fromArray(SIZE.SUPPORT_HAND).applyMatrix4(M[13].matrix)); grip = Math.max(grip, h.length()); }
      topEnd = new THREE.Vector3(0, SIZE.HEAD_TOP, 0).applyMatrix4(c.rig.bones[2].matrix).y; maxTop = Math.max(maxTop, new THREE.Vector3(0, SIZE.HEAD_TOP, 0).applyMatrix4(c.rig.bones[2].matrix).y);
    }
    r[name] = { slide: +slide.toFixed(3), slideShare: +(sf / sn).toFixed(3), minSole: +minY.toFixed(3), jerk: +jerk.toFixed(2), worst, top: +maxTop.toFixed(2), topEnd: +topEnd.toFixed(2), arm: +arm.toFixed(3), grip: +grip.toFixed(3), yawRate: +maxYaw.toFixed(1), z: +c.position.z.toFixed(1) };
  }
  return r;
});
for (const k in gait) ok(gait[k].slide < (/ramp|loop/.test(k) ? 1.4 : 0.3) && gait[k].slideShare < (k === 'ramp' ? 0.2 : 0.06) && (gait[k].minSole > -0.03) && gait[k].jerk < (/jump|loop|ramp/.test(k) ? 7 : 2.8) && gait[k].grip < 0.01, `passos ${k}`, JSON.stringify(gait[k]));

// 4b. Arma na mão: troca barata, mãos no lugar, boca do cano, contorno e raio-x acompanham, tiro não muda
const held = await run(() => {
  const { THREE, make, SIZE, BONES, CONFIG, renderer } = T, r = {}, out = {}, cam = new THREE.PerspectiveCamera(40, 1, 0.1, 50); cam.position.set(2, 1.4, -4); cam.lookAt(0, 1, 0);
  for (const id of ['ak47', 'galil', 'mac10', 'mp8', 'scout', 'awp', 'glock', 'usp', 'm9', 'he', 'flash', 'c4', null, 'inventada']) {
    const G = make([{ position: [0, 0, 0], team: 'ally' }]), c = G.chars.list[0], rig = c.rig; rig.setXray(true); c.weapon = id; c.drive.aim = 1; let far = 0, jump = 0; const last = new THREE.Vector3(), p = new THREE.Vector3(), h = new THREE.Vector3();
    for (let i = 0; i < 240; i++) { if (i === 60) rig.setWeapon(id); rig.update(1 / 120, c.drive);
      for (const [b, at] of [[BONES.foreArmR, [0, -0.035, 0.018]], [BONES.foreArmL, [...rig.hold.slice(7, 10)]]]) { if (b === BONES.foreArmL && rig.hold[10] > 0.001) continue; h.set(0, -SIZE.FOREARM, 0).applyMatrix4(rig.bones[b].matrix); far = Math.max(far, h.distanceTo(p.fromArray(at).applyMatrix4(rig.bones[13].matrix))); }
      p.setFromMatrixPosition(rig.bones[13].matrix); if (i) jump = Math.max(jump, p.distanceTo(last)); last.copy(p); }
    rig.root.updateMatrixWorld(true); const m = p.fromArray(rig.muzzle).applyMatrix4(rig.bones[13].matrixWorld).toArray().map((x) => +x.toFixed(2));
    let hits = 0; for (let i = 0; i < 200; i++) { const a = i * 0.7; hits += G.chars.raycast(new THREE.Vector3(Math.sin(a) * 5, 1, Math.cos(a) * 5), new THREE.Vector3(-Math.sin(a) + Math.sin(i) * 0.06, Math.cos(i * 3) * 0.15, -Math.cos(a)).normalize(), 20, out) ? 1 : 0; }
    renderer.info.reset(); renderer.render(G.scene, cam);
    const same = rig.outline.geometry === rig.xray.geometry; let nan = [...rig.bones[13].matrix.elements].some((x) => !isFinite(x));
    r[id ?? 'nada'] = { kind: rig.kind, far: +far.toFixed(3), jump: +jump.toFixed(3), m, hits, same, nan, calls: renderer.info.render.calls, tris: rig.mesh.geometry.index.count / 3 };
  }
  { const G = make([{ position: [0, 0, 0] }]), rig = G.chars.list[0].rig, ids = Object.keys(CONFIG.weapons), draw = () => { for (const id of ids) { rig.setWeapon(id); renderer.render(G.scene, cam); } return [renderer.info.memory.geometries, renderer.info.programs.length].join(); }; for (const d of [0, 1, 2]) { rig.setDetail(d); draw(); } r.leak = [0, 1, 2, 1, 0].map((d) => { rig.setDetail(d); return draw(); }); const t0 = performance.now(); for (let i = 0; i < 1e5; i++) rig.setWeapon(ids[i % ids.length]); r.us = (performance.now() - t0) / 100; }
  return r;
});
{ const { leak, us, ...kinds } = held, first = kinds.ak47;
  for (const k in kinds) { const v = kinds[k]; ok(v.far < 0.045 && v.jump < 0.06 && v.same && !v.nan && v.calls === first.calls && Math.abs(v.hits - first.hits) <= 60, `arma na mão ${k}`, JSON.stringify(v)); }
  ok(new Set(leak).size === 1 && us < 3, 'trocar de arma na mão não vaza nem recompila', JSON.stringify([leak, us])); }

// 5. Independência de FPS na rota
const fps = await run(() => {
  const { make } = T, res = {};
  for (const hz of [30, 60, 144, 240]) {
    const G = make([{ position: [0, 0, 0], route: [{ x: 0, z: -10, gait: 'run' }, { x: -10, z: -10, gait: 'walk' }, { x: -10, z: 0, gait: 'crouch' }, { x: 0, z: 0, gait: 'jump' }] }]), c = G.chars.list[0]; let laps = 0, w = 0, apex = 0, t = 0, lapT = 0;
    for (let i = 0; i < hz * 60; i++) { G.chars.update(1 / hz); t += 1 / hz; apex = Math.max(apex, c.position.y); if (c.waypoint !== w) { w = c.waypoint; if (w === 1) { laps++; lapT = t; } } }
    res[hz] = { laps, lapT: +(lapT / laps).toFixed(2), apex: +apex.toFixed(2) };
  }
  return res;
});
const lt = Object.values(fps).map((v) => v.lapT), ap = Object.values(fps).map((v) => v.apex);
ok(Math.max(...lt) - Math.min(...lt) < 0.5 && Math.max(...ap) - Math.min(...ap) < 0.12, 'mesma rota em 30/60/144/240 fps', JSON.stringify(fps));

// 6. Contato: jogador parado na rota, jogador empurrando, bots se cruzando
const contact = await run(() => {
  const { THREE, make } = T, r = {};
  const loop = [{ x: 0, z: -8, gait: 'run' }, { x: -8, z: -8, gait: 'walk' }, { x: -8, z: 0, gait: 'run' }, { x: 0, z: 0, gait: 'walk' }];
  { const G = make([{ position: [0, 0, 0], route: loop }]); G.player.state.position.set(0, 0, -4); const c = G.chars.list[0]; let min = 9, laps = 0, w = c.waypoint; for (let i = 0; i < 60 * 40; i++) { G.chars.update(1 / 60); min = Math.min(min, c.position.distanceTo(G.player.state.position)); if (c.waypoint !== w) { w = c.waypoint; laps++; } } r.block = { min, laps }; }
  { const G = make([{ position: [0, 0, 0] }]); const p = G.player.state.position, c = G.chars.list[0]; p.set(0, 0, 3); let min = 9, jump = 0, last = c.position.clone(); for (let i = 0; i < 120; i++) { const d = Math.hypot(p.x - c.position.x, p.z - c.position.z); if (d > 0.72) p.z -= 4.2 / 60; else p.z -= 1.5 / 60; G.chars.update(1 / 60); min = Math.min(min, Math.hypot(p.x - c.position.x, p.z - c.position.z)); jump = Math.max(jump, c.position.distanceTo(last)); last.copy(c.position); } const moved = c.position.length(); p.set(20, 0, 20); for (let i = 0; i < 60 * 8; i++) G.chars.update(1 / 60); r.push = { min, jump, moved, back: c.position.length(), yaw: c.yaw }; }
  { const G = make([{ position: [0, 0, 0], route: loop }, { position: [-8, 0, -8], route: [...loop].reverse() }, { position: [-4, 0, 0] }, { position: [-8, 0, 0], route: loop }]); let min = 9; const L = G.chars.list, laps = L.map(() => 0), w = L.map((c) => c.waypoint); let stuck = 0; for (let i = 0; i < 60 * 90; i++) { G.chars.update(1 / 60); L.forEach((c, k) => { stuck = Math.max(stuck, c.stuck); if (c.waypoint !== w[k]) { w[k] = c.waypoint; laps[k]++; } for (let j = 0; j < k; j++) min = Math.min(min, c.position.distanceTo(L[j].position)); }); } r.cross = { min, laps, stuck }; }
  { const G = make([{ position: [0, 0, 0], route: loop }], { walls: [[-5, -9.5, -3, -7]] }); const c = G.chars.list[0]; let laps = 0, w = c.waypoint, resp = 0; G.bus.on('respawn', () => resp++); for (let i = 0; i < 60 * 60; i++) { G.chars.update(1 / 60); if (c.waypoint !== w) { w = c.waypoint; laps++; } } r.wall = { laps, resp }; }
  return r;
});
ok(contact.block.min > 0.7 && contact.block.laps > 10, 'jogador parado na rota: desvia', JSON.stringify(contact.block));
ok(contact.push.min > 0.55 && contact.push.moved > 0.5 && contact.push.back < 0.15 && contact.push.jump < 0.08, 'empurrar bot parado: cede e volta', JSON.stringify(contact.push));
ok(contact.cross.min > 0.715 && contact.cross.laps.filter((n) => n > 12).length === 3, 'bots se cruzando', JSON.stringify(contact.cross));
ok(contact.wall.laps > 3, 'rota bloqueada por parede: não trava', JSON.stringify(contact.wall));

// 7. Vida, morte, renascimento, costas, corpo no chão
const life = await run(() => {
  const { THREE, make, BONES } = T, r = {}, out = {}, ev = [];
  const G = make([{ position: [0, 0, 0] }]), c = G.chars.list[0]; G.bus.on('hit', (e) => ev.push(['hit', e.part, e.damage, e.killed])); G.bus.on('death', () => ev.push(['death'])); G.bus.on('respawn', () => ev.push(['respawn']));
  G.chars.update(1 / 60); G.chars.damage(c, 92, { part: 'leg', direction: new THREE.Vector3(0, 0, 1) }); r.left = c.health;
  r.behind = [c.isBehind(new THREE.Vector3(0, 0, 2)), c.isBehind(new THREE.Vector3(1.1, 0, 1)), c.isBehind(new THREE.Vector3(1.3, 0, 1)), c.isBehind(new THREE.Vector3(0, 0, -2))];
  r.kill = G.chars.damage(c, 100, { part: 'head', direction: new THREE.Vector3(0, 0, 1) }); r.again = G.chars.damage(c, 10, {});
  r.ray = G.chars.raycast(new THREE.Vector3(0, 1.5, -5), new THREE.Vector3(0, 0, 1), 20, out); r.active = c.body.active;
  G.player.state.position.set(0, 0, 0); // jogador em cima do ponto
  let gone = 0, back = 0; for (let t = 0; t < 6; t += 1 / 60) { G.chars.update(1 / 60); if (!gone && !c.rig.root.visible) gone = t; if (!back && c.alive) back = t; }
  r.gone = gone; r.back = back; r.dist = c.position.distanceTo(G.player.state.position); r.health = c.health; r.ev = ev;
  // nenhuma parte afunda no chão ao cair (malha inteira)
  r.floor = {};
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, g = make([{ position: [0, 0, 0] }]), k = g.chars.list[0]; g.chars.update(1 / 60); g.chars.damage(k, 100, { part: 'head', direction: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)) }); let deep = 9, fin = 9, tops = 0; const v = new THREE.Vector3();
    for (let s = 0; s < 75; s++) { g.chars.update(1 / 50); if (s % 6 === 2 || s === 74) { const m = k.rig.mesh; m.skeleton.update(); let lo = 9, hi = 0, who; for (const j of T.drawn(m, 2)) { m.getVertexPosition(j, v); if (v.y < lo) { lo = v.y; who = k.rig.bones[m.geometry.attributes.skinIndex.getX(j)].name; } hi = Math.max(hi, v.y); } if (lo < deep) { deep = lo; r.who = who; } fin = lo; tops = hi; } } r.floor[i * 30] = [deep.toFixed(2), fin.toFixed(2), tops.toFixed(2), r.who]; }
  return r;
});
ok(life.left === 8, 'sniper no membro deixa 8'); ok(life.kill && !life.again && !life.ray && !life.active, 'morto não registra nem bloqueia');
ok(String(life.behind) === 'true,true,false,false', 'arco das costas', life.behind);
ok(Math.abs(life.gone - 3) < 0.05 && Math.abs(life.back - 4) < 0.05 && life.dist > 1.4 && life.health === 100, 'some em 3 s, renasce em 4 s fora do jogador', JSON.stringify([life.gone, life.back, life.dist]));
ok(JSON.stringify(life.ev) === '[["hit","leg",92,false],["hit","head",100,true],["death"],["respawn"]]', 'eventos');
ok(Object.values(life.floor).every((f) => f[0] > -0.012 && f[1] < 0.02 && f[2] < 0.75), 'corpo no chão (mín. na queda, mín. final, topo)', JSON.stringify(life.floor));

// 8. Alturas e contorno de time
const size = await run(() => {
  const { THREE, SIZE, BONES } = T, r = {};
  for (const k of ['parado', 'agachado']) { const { c } = T.pose(T.poses[k]), m = c.rig.mesh, v = new THREE.Vector3(); let top = 0; m.skeleton.update(); for (const j of T.drawn(m, 1)) top = Math.max(top, m.getVertexPosition(j, v).y); r[k] = [+v.set(0, SIZE.HEAD_Y, 0).applyMatrix4(c.rig.bones[BONES.head].matrixWorld).y.toFixed(3), +top.toFixed(3)]; }
  return r;
});
ok(size.parado[0] >= 1.62 && size.parado[0] <= 1.68 && size.parado[1] < 1.84 && size.agachado[0] < 1.25, 'altura do centro da cabeça e do topo', JSON.stringify(size));
const line = await run(() => {
  const { THREE, renderer, make, sharedModel } = T, W = 960, H = 540, rt = new THREE.WebGLRenderTarget(W, H), buf = new Uint8Array(W * H * 4), res = {}, cam = new THREE.PerspectiveCamera(59, W / H, 0.05, 160);
  for (const team of ['enemy', 'ally']) for (const [name, dist, fov, wall] of [['2 m', 2, 59], ['12 m', 12, 59], ['45 m', 45, 59], ['luneta 45 m', 45, 16], ['atrás da parede', 12, 59, true]]) {
    const G = make([{ position: [0, 0, 0], team }]), c = G.chars.list[0]; G.chars.setQuality({}); G.chars.update(1 / 60); G.scene.background = null;
    G.scene.traverse((o) => { if (o.name === 'floor' || o.name === 'sombras') o.visible = false; });
    if (wall) { const b = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2), new THREE.MeshBasicMaterial({ color: 0 })); b.position.set(0, 1, -3); G.scene.add(b); }
    c.rig.mesh.geometry.setDrawRange(0, Infinity);
    cam.fov = fov; cam.position.set(0, 1, -dist); cam.lookAt(0, 1, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const black = new THREE.MeshBasicMaterial({ color: 0x00ff00, toneMapped: false, transparent: true, blending: THREE.NoBlending }), keep = c.rig.mesh.material; c.rig.mesh.material = black;
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.setScissorTest(false); renderer.clear(); renderer.render(G.scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf); renderer.setRenderTarget(null); c.rig.mesh.material = keep;
    let ring = 0; const runs = []; // largura do contorno à esquerda da silhueta, por linha
    for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, body = buf[i + 1] > 200 && buf[i] < 60 && buf[i + 2] < 60, line = !body && buf[i + 3] > 0 && (team === 'enemy' ? buf[i] > 150 : buf[i + 2] > 150); if (line) { ring++; n++; } else if (body) { runs.push(n); break; } else if (n) n = 0; } }
    runs.sort((a, b) => a - b);
    res[`${team} ${name}`] = { ring, largura: runs[runs.length >> 1] };
  }
  return res;
});
for (const k in line) ok(/parede/.test(k) ? line[k].ring === 0 : line[k].largura >= 1 && line[k].largura <= 4, `contorno ${k}`, JSON.stringify(line[k]));

// 8b. Ofuscado, explosão, nomes, mortes e níveis de qualidade
const news = await run(() => {
  const { THREE, make, BONES, SIZE, renderer, camera, sharedModel } = T, r = {}, D = (x, y, z) => new THREE.Vector3(x, y, z);
  const loop = [{ x: 0, z: -9, gait: 'run' }, { x: -9, z: -9, gait: 'jump' }, { x: -9, z: 0, gait: 'crouch' }, { x: 0, z: 0, gait: 'walk' }];
  { // ofuscado em todas as andadas: para, cobre os olhos, retoma sem renascer
    const G = make([{ position: [0, 0, 0], route: loop }, { position: [20, 0, 0], team: 'ally' }]), [c, a] = G.chars.list; let resp = 0; G.bus.on('respawn', () => resp++); r.blind = [];
    for (const at of [1.3, 3.2, 3.55, 5.5, 9]) {
      G.chars.reset(); for (let t = 0; t < at; t += 1 / 60) G.chars.update(1 / 60);
      const wp = c.waypoint; G.chars.blind(c, 1); G.chars.blind(c, 2.5); G.chars.blind(c, 0.3); let jump = 0, last = null; const v = D(0, 0, 0), p0 = D(0, 0, 0); let cover = 9, still = 0;
      for (let i = 0; i < 180; i++) {
        G.chars.update(1 / 60); v.setFromMatrixPosition(c.rig.bones[BONES.foreArmL].matrix); if (last) jump = Math.max(jump, v.distanceTo(last)); last = v.clone();
        if (i === 60) p0.copy(c.position); if (i === 125) still = c.position.distanceTo(p0);
        if (i === 80) { const h = D(0, -SIZE.FOREARM * 0.8, 0).applyMatrix4(c.rig.bones[BONES.foreArmL].matrixWorld).applyMatrix4(c.rig.bones[BONES.head].matrixWorld.clone().invert()); cover = [+h.x.toFixed(2), +h.y.toFixed(2), +h.z.toFixed(2)]; }
        if (i === 155) p0.copy(c.position);
      }
      const go = c.position.distanceTo(p0); let laps = 0, w = c.waypoint; for (let i = 0; i < 60 * 20; i++) { G.chars.update(1 / 60); if (c.waypoint !== w) { w = c.waypoint; laps++; } }
      r.blind.push({ still: +still.toFixed(3), cover, jump: +jump.toFixed(3), go: +go.toFixed(2), same: wp === c.waypoint || laps > 3, laps, resp });
    }
    G.chars.blind(a, 5); G.chars.update(0.05); r.ally = a.drive.blind; G.chars.damage(a, 100, { part: 'head' }); r.cleared = a.blindTime; G.chars.blind(a, 5); r.deadBlind = a.blindTime; r.deaths = [a.deaths, c.deaths];
    for (let i = 0; i < 300; i++) G.chars.update(1 / 60); G.chars.damage(a, 100, {}); r.deaths.push(a.deaths); G.chars.blind(c, 4); G.chars.reset(); r.reset = [a.deaths, c.blindTime, c.rig.blind.x];
  }
  r.names = make([{ position: [0, 0, 0] }, { position: [2, 0, 0], team: 'ally' }, { position: [4, 0, 0] }, { position: [6, 0, 0], team: 'ally' }]).chars.list.map((c) => c.name).join();
  r.blast = {}; const ev = [];
  for (const hz of [30, 60, 240]) for (const d of [1, 8]) { const G = make([{ position: [0, 0, 0] }]), c = G.chars.list[0]; G.bus.on('hit', (e) => ev.push([e.blast, e.weapon ?? null, e.killed])); G.chars.update(1 / hz); G.chars.damage(c, 98, { part: 'torso', direction: D(1, 0.2, 0), distance: d, blast: true, weapon: 'he' }); G.chars.damage(c, 98, { part: 'torso', direction: D(1, 0.2, 0), distance: d, blast: true, weapon: 'he' }); for (let i = 0; i < hz * 2; i++) G.chars.update(1 / hz); r.blast[`${hz}/${d} m`] = +c.position.x.toFixed(3); }
  { const G = make([{ position: [0, 0, 0] }]); G.bus.on('hit', (e) => (r.plain = [e.blast, e.weapon ?? null])); G.chars.damage(G.chars.list[0], 5, {}); }
  r.ev = JSON.stringify(ev[1]);
  r.wall = []; // parede perto, em todas as direções: centro e corpo do lado de cá
  for (const gap of [0.4, 1, 2]) for (let k = 0; k < 8; k++) { const G = make([{ position: [0, 0, 0], yaw: k }], { walls: [[gap, -20, gap + 0.3, 20]] }), c = G.chars.list[0]; G.chars.update(1 / 60); const a = (k - 3.5) * 0.35; G.chars.damage(c, 100, { direction: D(Math.cos(a), 0, Math.sin(a)), blast: true, distance: 1 }); let mx = -9; const v = D(0, 0, 0); for (let i = 0; i < 100; i++) { G.chars.update(1 / 60); mx = Math.max(mx, c.position.x); } for (const b of [0, 1, 2]) r.wall.push(+(gap - v.setFromMatrixPosition(c.rig.bones[b].matrixWorld).x).toFixed(2)); if (mx > gap - 0.35) r.through = mx; }
  r.floor = 9; for (let i = 0; i < 8; i++) { const a = i * 0.785, G = make([{ position: [0, 0, 0] }]), c = G.chars.list[0], v = D(0, 0, 0); G.chars.update(1 / 60); G.chars.damage(c, 100, { direction: D(Math.sin(a), 0, Math.cos(a)), blast: true, distance: 1 }); for (let s = 0; s < 80; s++) { G.chars.update(1 / 60); if (s % 8 === 4) { const m = c.rig.mesh; m.skeleton.update(); for (const j of T.drawn(m, 3)) r.floor = Math.min(r.floor, m.getVertexPosition(j, v).y); } } }
  { // níveis: qualquer ordem, sem vazamento, custo
    const G = make([0, 1, 2, 3, 4, 5].map((i) => ({ position: [i * -2, 0, 0], team: i % 2 ? 'ally' : 'enemy' }))); camera.position.set(-5, 2, 16); camera.lookAt(-5, 1, 0); G.chars.update(1 / 60); G.scene.children.find((o) => o.name === 'floor').visible = false; r.q = {};
    const draw = (d) => { const t = performance.now(); G.chars.setQuality({ detail: d }); const ms = performance.now() - t; renderer.info.reset(); renderer.render(G.scene, camera); r.q[d] = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; r.ms = Math.max(r.ms || 0, ms); return [renderer.info.memory.geometries, renderer.info.memory.textures, renderer.info.programs.length].join(); };
    for (const d of [2, 0, 1, 2, 0, 1]) draw(d); /* duas voltas: os enfeites entram no quadro seguinte */ const a = draw(1); for (const d of [0, 2, 1, 2, 0, 1, 0, 1, 2, 1]) draw(d); r.mem = [a, draw(1)]; r.ms = +r.ms.toFixed(1); const m = sharedModel(); r.model = { baixo: [m.lowTriangles, m.lowVertices], medio: [m.triangles, m.vertices] };
  }
  return r;
});
for (const b of news.blind) ok(b.still < 0.02 && Math.abs(b.cover[0]) < 0.12 && Math.abs(b.cover[1] - 0.2) < 0.1 && b.cover[2] < -0.12 && b.cover[2] > -0.35 && b.jump < 0.09 && b.go > 0.2 && b.same && b.laps > 3 && b.resp === 0, 'ofuscado: para, cobre os olhos, retoma', JSON.stringify(b));
ok(news.ally === 1 && news.cleared === 0 && news.deadBlind === 0 && String(news.deaths) === '1,0,2' && String(news.reset) === '0,0,0', 'cegueira e mortes: limpas por morte e reinício', JSON.stringify([news.ally, news.deaths, news.reset]));
ok(news.names === 'Inimigo 1,Aliado 1,Inimigo 2,Aliado 2', 'nomes', news.names);
{ const v = Object.values(news.blast), near = v.filter((_, i) => i % 2 === 0), far = v.filter((_, i) => i % 2); ok(Math.max(...near) <= 1.5 && Math.min(...near) > 1.2 && Math.max(...near) - Math.min(...near) < 0.08 && Math.max(...far) < 0.9, 'explosão joga o corpo (m)', JSON.stringify(news.blast)); }
ok(news.ev === '[true,"he",true]' && String(news.plain) === 'false,', 'evento hit com blast e weapon', news.ev);
ok(!news.through && Math.min(...news.wall) > 0, 'explosão contra parede: corpo não atravessa', JSON.stringify([news.through, Math.min(...news.wall)]));
ok(news.floor > -0.012, 'explosão: nada entra no chão', news.floor);
ok(news.mem[0] === news.mem[1] && news.q[0].calls === 12 && news.q[1].calls <= 13 && news.q[2].calls <= 13 && news.ms < 100, 'qualidade: sem vazamento, custo', JSON.stringify([news.mem, news.q, news.ms, news.model]));

// 9. Custo e alocação
const cost = await run(() => {
  const { THREE, make, renderer, camera, sharedModel } = T, loop = [{ x: 0, z: -8, gait: 'run' }, { x: -8, z: -8, gait: 'walk' }, { x: -8, z: 0, gait: 'jump' }, { x: 0, z: 0, gait: 'crouch' }];
  const G = make([0, 1, 2, 3, 4, 5].map((i) => ({ position: [i * -2, 0, i * 3], route: i < 3 ? loop : null }))), out = {}, o = new THREE.Vector3(-4, 1.4, 14), d = new THREE.Vector3(0, 0, -1);
  for (let i = 0; i < 600; i++) G.chars.update(1 / 144);
  const a = performance.now(); for (let i = 0; i < 3000; i++) G.chars.update(1 / 144); const b = performance.now(); for (let i = 0; i < 3000; i++) { d.set(Math.sin(i) * 0.4, -0.03, -1).normalize(); G.chars.raycast(o, d, 100, out); } const e = performance.now();
  camera.position.set(-4, 3, 24); camera.lookAt(-4, 1, 0); renderer.info.reset(); renderer.render(G.scene, camera); const calls = renderer.info.render.calls, tris = renderer.info.render.triangles;
  return { update: (b - a) / 3000, ray: (e - b) / 3000, calls, tris, model: sharedModel().triangles, casco: sharedModel().hullTriangles, enfeites: sharedModel().trimTriangles };
});
ok(cost.update < 0.3 && cost.ray < 0.1 && cost.calls <= 14 && cost.model <= 2550 && cost.enfeites <= 1300, 'custo por quadro, 6 bots (ms)', JSON.stringify(cost));
ok(errors.length === 0, 'console sem erros');
await close();
console.log(bad ? `${bad} FALHAS` : 'TUDO OK');
process.exit(bad ? 1 : 0);
