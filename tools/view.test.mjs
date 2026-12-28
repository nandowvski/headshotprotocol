// node tools/view.test.mjs : continuidade, mira no centro, independência de fps, alocação, desenhos por quadro.
import { openView } from './view-open.mjs';
const { page, close, errors } = await openView();
let bad = 0;
const ok = (c, msg) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FALHA', msg); };
try {
  const r = await page.evaluate(async () => {
    const { THREE, CONFIG, W, P, bus, view, viewCamera, camera, viewScene, renderer, step, run, equip, size } = T;
    const res = { cont: [], ads: [], tris: {} };
    size(1920, 1080);
    const v = new THREE.Vector3(), q = new THREE.Quaternion();
    const still = () => { Object.assign(P, { speed: 0, stride: 0, running: false, crouch: 0, onGround: true, yaw: 0, pitch: 0 }); P.velocity.set(0, 0, 0); };
    // ---- tranco: maior deslocamento de qualquer nó num passo de 1/240 s, e maior giro
    let last = null, lastM = null, worst, where;
    const seen = (n, p) => { if (!n.o.visible) return false; v.copy(p).project(viewCamera); return Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.2 && v.z < 1; }; // fora da tela pode trocar de lugar
    const watch = (label) => {
      const m = view.models[view.shown], now = m.nodes.map((n) => { n.o.updateWorldMatrix(true, false); return [n.o.getWorldPosition(new THREE.Vector3()), n.o.getWorldQuaternion(new THREE.Quaternion()), n.o.visible]; });
      if (last && lastM === m) now.forEach((a, i) => { if (!last[i][2] || !seen(m.nodes[i], a[0]) && !seen(m.nodes[i], last[i][0])) return;
        const d = a[0].distanceTo(last[i][0]), g = a[1].angleTo(last[i][1]);
        if (d > worst.d) { worst.d = d; where.d = `${label} no ${i} p=${W.progress.toFixed(3)}`; }
        if (g > worst.g) { worst.g = g; where.g = `${label} no ${i} p=${W.progress.toFixed(3)}`; }
      });
      last = now; lastM = m;
    };
    const dt = 1 / 240;
    const play = (id, action, time, until) => { W.action = action; const n = Math.round(time * until / dt); for (let i = 0; i <= n; i++) { W.progress = Math.min(1, i * dt / time); step(dt); watch(`${id}/${action}`); } };
    const idle = (id, t = 0.3) => { W.action = 'idle'; W.progress = 0; for (let i = 0; i < t / dt; i++) { step(dt); watch(`${id}/volta`); } };
    const ids = Object.keys(view.models).filter((id) => id !== 'none');
    for (const id of ids) {
      const c = CONFIG.weapons[id]; worst = { d: 0, g: 0 }; where = {}; last = null; still(); equip(id);
      const acts = c.kind === 'gun' ? [['reload', c.reload]].concat(c.boltTime ? [['bolt', c.boltTime]] : []) : c.kind === 'grenade' ? [['pull', c.pull]] : c.kind === 'bomb' ? [['plant', 4]] : [['quick', c.quick.time], ['heavy', c.heavy.time]];
      acts.push(['equip', c.equip]);
      for (const [a, t] of acts) {
        play(id, a, t, 1); idle(id);
        const full = { ...worst }; const nat = { ...where };
        for (const cut of [0.08, 0.21, 0.35, 0.5, 0.6, 0.77, 0.9]) { play(id, a, t, cut); idle(id); }
        for (const cut of [0.2, 0.5, 0.8]) { play(id, a, t, cut); } idle(id); // recomeça sobre si mesma
        res.cont.push([id, a, full.d, full.g, worst.d, worst.g, where.d, where.g]);
      }
    }
    // ---- granadas: sequência inteira, cancelamentos por troca, mão vazia
    res.nade = [];
    for (const id of ['he', 'flash']) for (const kind of ['long', 'short']) {
      const c = CONFIG.weapons[id], m = view.models[id]; worst = { d: 0, g: 0 }; where = {}; last = null; still(); equip(id); W.throwKind = kind; W.mag = 3;
      const hold = (t) => { W.action = 'hold'; W.progress = 1; for (let i = 0; i < t / dt; i++) { step(dt); watch(`${id}/hold`); } };
      play(id, 'pull', c.pull, 1); const ringGone = !m.parts.ring.visible || m.handL.visible; hold(0.5);
      let early = true, late = false; W.action = 'throw'; for (let i = 0; i <= Math.round(c.throwTime / dt); i++) { W.progress = Math.min(1, i * dt / c.throwTime); step(dt); watch(`${id}/throw`); if (W.progress < c.releaseAt) early &&= m.nade.visible; else late ||= m.nade.visible; }
      v.set(0, 0.06, 0); m.parts.swing.localToWorld(v).project(viewCamera); const low = v.y; // topo da mão ao fim do arremesso: abaixo da tela
      play(id, 'equip', c.equip, 1); idle(id); const seq = { ...worst }, sw = { ...where };
      let back = false;
      for (const cut of [0.1, 0.3, 0.4, 0.6, 0.9]) { play(id, 'pull', c.pull, cut); W.id = 'm9'; play('m9', 'equip', 0.45, 1); W.id = id; play(id, 'equip', c.equip, 1); idle(id); }
      play(id, 'pull', c.pull, 1); hold(0.1); W.id = 'm9'; play('m9', 'equip', 0.45, 1); W.id = id; play(id, 'equip', c.equip, 1);
      play(id, 'pull', c.pull, 1); play(id, 'throw', c.throwTime, 1); W.id = 'ak47'; W.action = 'equip'; W.progress = 0; for (let i = 0; i < 40; i++) { step(dt); if (view.shown === id && m.nade.visible) back = true; }
      // mesma pose em 30 e 240 fps
      const sim = (h) => { still(); equip(id); const o = []; let T0 = 0; for (const [a, t] of [['pull', c.pull], ['hold', 0.2], ['throw', c.throwTime], ['equip', c.equip]]) { const n = Math.round(t * 30) * h / 30; for (let i = 1; i <= n; i++) { W.action = a; W.progress = a === 'hold' ? 1 : i / n; step(1 / h); if (i % (h / 30) === 0) o.push(m.parts.swing.getWorldPosition(new THREE.Vector3())); } } return o; };
      const A = sim(30), B = sim(240); let gap = 0, at = 0; A.forEach((p, i) => { const d = p.distanceTo(B[i]); if (d > gap) { gap = d; at = i; } });
      res.nade.push({ n: `${id}/${kind}`, seq, sw, cut: { ...worst }, cw: { ...where }, ringGone, early, late, low, back, gap, at });
      W.throwKind = undefined; W.mag = 30;
    }
    // ---- mira
    for (const id of ids) {
      const m = view.models[id]; if (!m.sights) continue;
      still(); equip(id); W.ads = 1; run(1);
      let e = 0;
      for (let k = 0; k < 240; k++) { step(1 / 60); for (const s of m.sights) { s.getWorldPosition(v).project(viewCamera); e = Math.max(e, Math.hypot(v.x * 960, v.y * 540)); } }
      P.speed = 2.5; let walk = 0;
      for (let k = 0; k < 240; k++) { P.stride += 0.02; step(1 / 60); for (const s of m.sights) { s.getWorldPosition(v).project(viewCamera); walk = Math.max(walk, Math.hypot(v.x * 960, v.y * 540)); } }
      still(); res.ads.push([id, e, walk]);
    }
    // ---- mira ao virar, e boca do cano no mundo
    still(); equip('ak47'); P.yaw = 0.7; P.pitch = 0.2; run(1);
    const out = view.muzzleWorld(new THREE.Vector3()); camera.updateMatrixWorld();
    const a = out.clone().project(camera), b = view.models.ak47.muzzle.getWorldPosition(new THREE.Vector3()).project(viewCamera);
    res.muzzle = Math.hypot((a.x - b.x) * 960, (a.y - b.y) * 540);
    // ---- mesmo resultado em 30, 60 e 240 fps
    const sim = (hz) => { still(); equip('ak47'); const n = hz; for (let i = 0; i < n; i++) { const t = i / n; P.yaw = Math.sin(t * 3) * 0.5; P.speed = 4; P.velocity.set(2, 0, -3); P.stride = t * 3; if (i % (hz / 10) === 0) { W.shotAge = 0; const R = Math.random; Math.random = () => 0.5; bus.emit('shot', { weapon: 'ak47' }); Math.random = R; } step(1 / hz); } return [...view.holder.position.toArray(), ...view.holder.rotation.toArray().slice(0, 3)]; };
    const A = sim(30), B = sim(60), C = sim(240); still();
    res.fps = [A, B, C].map((x) => x.map((n) => +n.toFixed(4)));
    // ---- estresse: estados e trocas aleatórios, nada de NaN
    let nan = 0; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    equip('ak47');
    for (let i = 0; i < 6000; i++) {
      if (rnd() < 0.05) { W.id = ids[Math.floor(rnd() * ids.length)]; W.action = 'equip'; W.progress = 0; W.ads = 0; }
      if (rnd() < 0.05) { const g = CONFIG.weapons[W.id].kind === 'gun'; W.action = g ? ['idle', 'reload', 'bolt'][Math.floor(rnd() * 3)] : (CONFIG.weapons[W.id].kind === 'grenade' ? ['pull', 'hold', 'throw'] : CONFIG.weapons[W.id].kind === 'bomb' ? ['idle', 'plant', 'inspect'] : ['idle', 'quick', 'heavy'])[Math.floor(rnd() * 3)]; W.progress = 0; }
      if (rnd() < 0.1 && CONFIG.weapons[W.id].kind === 'gun') { W.shotAge = 0; bus.emit('shot', { weapon: W.id }); }
      W.progress = Math.min(1, W.progress + 0.02); W.ads = Math.max(0, Math.min(1, W.ads + (rnd() - 0.5) * 0.2));
      P.yaw += (rnd() - 0.5) * 0.5; P.pitch = (rnd() - 0.5); P.onGround = rnd() < 0.7; P.velocity.set(rnd() * 8 - 4, rnd() * 10 - 5, rnd() * 8 - 4); P.speed = rnd() * 6; P.running = rnd() < 0.5; P.crouch = rnd(); P.stride += 0.05;
      step([1 / 30, 1 / 60, 1 / 240, 0.05, 0][Math.floor(rnd() * 5)]);
      if (![...view.holder.position.toArray(), ...view.holder.quaternion.toArray(), ...view.muzzleWorld(v).toArray()].every(Number.isFinite)) nan++;
      const vis = ids.filter((k) => view.models[k].root.visible); if (i > 5 && vis.length > 1 && !res.multi) { renderer.render(viewScene, viewCamera); if (ids.filter((k) => view.models[k].root.visible).length > 1) res.multi = vis; }
    }
    res.nan = nan;
    // ---- custo
    still(); res.calls = {};
    for (const id of ids) { equip(id); renderer.info.reset(); renderer.render(viewScene, viewCamera); let t = 0; const m = view.models[id];
      m.root.traverse((o) => { if (o.isMesh && !(m.handR?.getObjectById(o.id)) && !(m.handL?.getObjectById(o.id))) t += o.geometry.attributes.position.count / 3; });
      res.calls[id] = renderer.info.render.calls; res.tris[id] = [t, renderer.info.render.triangles]; }
    res.programs = renderer.info.programs.length;
    equip('ak47'); const t0 = performance.now(); for (let i = 0; i < 20000; i++) step(1 / 200); res.us = (performance.now() - t0) / 20000 * 1000;
    // ---- sem recompilar nem reenviar nada ao trocar de arma
    const g0 = renderer.info.memory.geometries, p0 = renderer.info.programs.length;
    for (const id of ids) { equip(id); if (CONFIG.weapons[id].kind === 'gun') { bus.emit('shot', { weapon: id }); step(1 / 60); } renderer.render(viewScene, viewCamera); }
    res.warm = [renderer.info.memory.geometries - g0, renderer.info.programs.length - p0];
    // ---- qualidade: qualquer ordem, sem vazar, um quadro só para aquecer
    res.q = [];
    const visit = (d) => { const t = performance.now(); view.setQuality({ detail: d }); step(1 / 60); renderer.info.reset(); renderer.render(viewScene, viewCamera); renderer.getContext().finish(); return Math.round(performance.now() - t); };
    equip('ak47'); for (const d of [0, 1, 2]) { const ms = visit(d); const p1 = renderer.info.programs.length; for (const id of ids) { equip(id); if (CONFIG.weapons[id].kind === 'gun') { bus.emit('shot', { weapon: id }); step(1 / 60); } renderer.render(viewScene, viewCamera); } equip('ak47'); renderer.info.reset(); renderer.render(viewScene, viewCamera); res.q.push([d, ms, renderer.info.programs.length - p1, renderer.info.render.calls, renderer.info.render.triangles]); }
    const mem = () => [renderer.info.memory.geometries, renderer.info.memory.textures, renderer.info.programs.length].join(); const m0 = mem();
    res.revisit = [2, 0, 1, 2, 1, 0, 2, 0, 1].map(visit); res.leak = [m0, mem()];
    const { worldModel } = await import('/src/view/grenades.js');
    res.world = ['he', 'flash'].map((id) => { const a = worldModel(id), b = worldModel(id), g = a.geometry, x = g.boundingBox; return [id, g.attributes.position.count / 3, x.max.y - x.min.y, Math.abs(x.max.y + x.min.y), a !== b && b.geometry === g && b.material === a.material && a.material.isMeshLambertMaterial]; });
    return res;
  });
  const f = (n) => n.toFixed(4);
  for (const [id, a, d, g, cd, cg, wd, wg] of r.cont) ok(cd < 0.055 && cg < 0.32, `${id}/${a}: normal ${f(d)} m ${f(g)} rad; cortada ${f(cd)} m ${f(cg)} rad por 1/240 s (${wd} | ${wg})`);
  for (const n of r.nade) {
    ok(n.seq.d < 0.055 && n.seq.g < 0.32 && n.cut.d < 0.055 && n.cut.g < 0.32, `${n.n}: sequência ${f(n.seq.d)} m ${f(n.seq.g)} rad (${n.sw.d}); com cancelamentos ${f(n.cut.d)} m ${f(n.cut.g)} rad (${n.cw.d} | ${n.cw.g})`);
    ok(n.early && !n.late && !n.back && n.ringGone && n.low < -1, `${n.n}: sai da mão na hora certa, mão vazia até o fim e ao trocar (fim em y=${n.low.toFixed(2)})`);
    ok(n.gap < 0.03, `${n.n}: 30 x 240 fps diferem no máximo ${(n.gap * 1000).toFixed(1)} mm (quadro ${n.at})`);
  }
  for (const w of r.world) ok(w[1] < 250 && Math.abs(w[2] - 0.12) < 0.005 && w[3] < 1e-6 && w[4], `modelo do cenário ${w[0]}: ${w[1]} triângulos, ${w[2].toFixed(3)} m, dividido`);
  for (const id of ['he', 'flash']) ok(r.tris[id][0] < 900, `${id}: ${r.tris[id][0]} triângulos`);
  for (const q of r.q) ok(q[2] === 0, `qualidade ${q[0]}: ${q[1]} ms na 1a vez, ${q[2]} programas novos depois, ${q[3]} desenhos, ${q[4]} triângulos`);
  ok(r.leak[0] === r.leak[1], `trocar de qualidade não vaza (${r.leak.join(' -> ')}); ms ao voltar: ${r.revisit}`);
  for (const [id, e, w] of r.ads) ok(e < 1, `mira ${id}: ${e.toFixed(2)} px parado, ${w.toFixed(2)} px andando`);
  ok(r.muzzle < 1, `boca do cano no mundo x na tela: ${r.muzzle.toFixed(3)} px`);
  console.log('fps 30/60/240', JSON.stringify(r.fps));
  ok(r.fps[0].every((x, i) => Math.abs(x - r.fps[2][i]) < 0.012), 'igual em 30 e 240 fps');
  ok(r.nan === 0 && !r.multi, `estresse 6000 passos: ${r.nan} NaN, armas visíveis juntas: ${r.multi ?? 'nunca'}`);
  ok(Object.values(r.calls).every((c) => c <= 22), 'desenhos ' + JSON.stringify(r.calls));
  console.log('triângulos [arma, total com mãos]', JSON.stringify(r.tris), 'programas', r.programs, 'update µs', r.us.toFixed(1));
  ok(r.warm[0] === 0 && r.warm[1] === 0, `trocar de arma não envia nem compila nada (${r.warm})`);
  ok(errors.length === 0, 'sem erros no console');
} finally { await close(); }
console.log(bad ? `${bad} FALHAS` : 'TUDO OK'); process.exitCode = bad ? 1 : 0;
