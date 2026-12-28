// node tools/sidearms.test.mjs — pistolas e facas: polígonos, mira, repouso, continuidade, cancelamento e centro da tela livre.
import { bench } from './sidearms.shot.mjs';
const { page, errors, close } = await bench();
let fail = 0;
const ok = (c, msg) => { if (!c) fail++; console.log(c ? 'ok  ' : 'FAIL', msg); };
try {
  const r = await page.evaluate(() => {
    const { THREE, CONFIG, view, viewCamera, viewScene, renderer, state, set, P, K, bus } = window.T;
    const all = { ...P, ...K }, R = { tris: {}, ads: {}, rest: {}, cont: {}, clear: {}, cancel: {}, nan: 0, latch: {} };
    const v = new THREE.Vector3(), out = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };
    // Pose pura, sem rig
    const pose = (m, s) => { for (const k in out) out[k] = 0; all[m.id].pose(m, s, out); m.root.position.set(out.px, out.py, out.pz); m.root.rotation.set(out.rx, out.ry, out.rz); m.root.updateMatrixWorld(true); };
    const probes = (m) => { // pontos rígidos de cada nó animado
      const l = [], add = (name, o, d) => { for (const p of [[0, 0, 0], [0, 0, d], [0, 0.05, 0]]) l.push({ name, o, p: new THREE.Vector3(...p) }); };
      for (const k in m.parts) add(k, m.parts[k], -0.12); add('handR', m.handR, 0); if (m.handL) add('handL', m.handL, 0); add('root', m.root, -0.15); return l;
    };
    const st = (o) => ({ id: '', action: 'idle', progress: 0, shotAge: 9, mag: 5, ads: 0, ...o });
    for (const id in all) {
      const b = all[id].build(), m = { id, ...b };
      viewScene.add(m.root);
      let tris = 0, draws = 0; const hands = new Set(); for (const h of [m.handR, m.handL]) h?.traverse((o) => hands.add(o));
      m.root.traverse((o) => { if (o.isMesh && !hands.has(o)) { draws++; if (o.name !== 'outline') tris += o.geometry.attributes.position.count / 3; } });
      R.tris[id] = [tris, draws];
      const L = probes(m), snap = (s) => { pose(m, s); return L.map((q) => q.o.localToWorld(q.p.clone())); };
      const idle = snap(st());
      const diff = (a, b) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));
      const acts = P[id] ? [['reload', CONFIG.weapons[id].reload]] : [['quick', 0.42], ['quick', 0.42], ['heavy', 0.95], ['equip', CONFIG.weapons[id].equip]];
      R.rest[id] = Math.max(...acts.flatMap(([a]) => (a === 'equip' ? [1] : [0, 1]).map((t) => diff(snap(st({ action: a, progress: t })), idle))));
      // continuidade: passo de 1/240 s; mede a maior velocidade e a maior quebra de velocidade visível
      let worst = 0, name = '', at = 0;
      const seen = (p) => { v.copy(p).add(new THREE.Vector3(...all[id].hip.p)); v.applyMatrix4(viewCamera.projectionMatrix); return Math.abs(v.x) < 1.25 && Math.abs(v.y) < 1.25; };
      const run = (label, T, f) => { let a = null; const n = Math.ceil(T * 240); for (let i = 0; i <= n; i++) { const c = snap(f(i / n, i / 240)); c.vis = L.map((q) => q.o.visible); if (c.some((p) => !isFinite(p.x + p.y + p.z))) R.nan++;
        if (a) c.forEach((p, k) => { const d = p.distanceTo(a[k]); if (d > worst && ((c.vis[k] && seen(p)) || (a.vis[k] && seen(a[k])))) { worst = d; name = `${label}/${L[k].name}`; at = +(i / n).toFixed(3); } }); a = c; } };
      snap(st());
      for (const [a, T] of acts) { run(a, T, (t) => st({ action: a, progress: t })); snap(st()); }
      R.cont[id] = [worst, name, at];
      if (P[id]) {
        // topo da massa e da alça, projetados a 1080p
        const at0 = all[id].ads.p, f = 540 / Math.tan(25 * Math.PI / 180); let front = [0, -1, 0], rear = [0, -1, 0], zmin = 9, zmax = -9;
        snap(st());
        const pts = []; m.root.traverse((o) => { if (!o.isMesh || o.name === 'outline' || hands.has(o) || o.parent === m.parts.mag) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) pts.push(o.localToWorld(new THREE.Vector3().fromBufferAttribute(p, i))); });
        const top = Math.max(...pts.map((p) => p.y)), tops = pts.filter((p) => p.y > top - 1e-4);
        const fr = tops.filter((p) => p.z < -0.06), re = tops.filter((p) => p.z > -0.02);
        const px = (l) => { const x = (Math.min(...l.map((p) => p.x)) + Math.max(...l.map((p) => p.x))) / 2, y = Math.max(...l.map((p) => p.y)), z = l[0].z; return [(x + at0[0]) * f / -(z + at0[2]), (y + at0[1]) * f / -(z + at0[2])]; };
        R.ads[id] = { front: px(fr), rear: px(re), n: [fr.length, re.length] };
        // tiros em sequência e ferrolho travado
        if (m.parts.slide) { pose(m, st({ mag: 0 })); const lock = m.parts.slide.position.z; pose(m, st({ mag: 0, action: 'reload', progress: 0.3 })); const l2 = m.parts.slide.position.z; pose(m, st({ mag: 15, action: 'reload', progress: 0.6 })); const l3 = m.parts.slide.position.z; pose(m, st({ mag: 15, action: 'reload', progress: 0.9 })); const l4 = m.parts.slide.position.z; pose(m, st({ mag: 4, shotAge: 0.035 })); R.latch[id] = [lock, l2, l3, l4, m.parts.slide.position.z]; pose(m, st()); }
        let a = null, w = 0; for (let i = 0; i < 120; i++) { pose(m, st({ shotAge: i / 240 })); const z = (m.parts.slide ?? m.parts.hammer).position.z; if (a !== null) w = Math.max(w, Math.abs(z - a)); a = z; }
      }
      if (K[id]) { // no instante do acerto a lâmina cruza o centro da tela
        const tip = { m9: 0.225, karambit: 0.1, butterfly: 0.18 }[id], f = 540 / Math.tan(25 * Math.PI / 180), h = all[id].hip.p; R.hit ??= {};
        const near = (s) => { snap(s); let best = 1e9; for (let k = 0; k <= 20; k++) { const w = m.parts.swing.localToWorld(new THREE.Vector3(0, 0, -0.05 - (tip - 0.05) * k / 20)); best = Math.min(best, Math.hypot((w.x + h[0]) * f / -(w.z + h[2]), (w.y + h[1]) * f / -(w.z + h[2]))); } return Math.round(best); };
        snap(st()); R.hit[id] = [near(st({ action: 'quick', progress: 0.3 }))]; snap(st()); R.hit[id].push(near(st({ action: 'quick', progress: 0.3 }))); snap(st()); R.hit[id].push(near(st({ action: 'heavy', progress: 0.42 })));
      }
      viewScene.remove(m.root);
    }
    // cancelamentos aleatórios, com o rig: nada visível salta
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const id in all) {
      set(id); view.reset(); for (let i = 0; i < 300; i++) view.update(1 / 60);
      const m = view.models[id], L = probes(m); let prev = null, worst = 0, name = '';
      const acts = P[id] ? ['reload', 'idle'] : ['quick', 'heavy', 'idle'];
      for (let k = 0; k < 14; k++) {
        const act = acts[Math.floor(rnd() * acts.length)], T = act === 'reload' ? CONFIG.weapons[id].reload : act === 'heavy' ? 0.95 : 0.42, n = Math.floor(T * 240 * (0.1 + rnd() * 0.9));
        for (let i = 0; i < n; i++) {
          set(id, { action: act, progress: act === 'idle' ? 0 : i / 240 / T }); view.update(1 / 240);
          const c = L.map((q) => q.o.localToWorld(q.p.clone()));
          if (prev) c.forEach((p, j) => { const d = p.distanceTo(prev[j]); v.copy(p).applyMatrix4(viewCamera.projectionMatrix); if (d > worst && L[j].o.visible && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2) { worst = d; name = `${act}@${i}/${L[j].name}`; } });
          prev = c;
        }
      }
      R.cancel[id] = [worst, name];
    }
    // centro livre em 16:9, 21:9 e 4:3
    renderer.setScissorTest(false);
    for (const [w, h] of [[960, 540], [1260, 540], [720, 540]]) for (const id in all) {
      renderer.setPixelRatio(1); renderer.setSize(w, h); renderer.setViewport(0, 0, w, h); viewCamera.aspect = w / h; viewCamera.updateProjectionMatrix();
      set(id); view.reset(); for (let i = 0; i < 100; i++) view.update(1 / 30);
      renderer.setClearColor(0x00ff00); renderer.clear(); renderer.render(viewScene, viewCamera);
      const gl = renderer.getContext(), buf = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let near = 1e9, cover = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (buf[i] !== 0 || buf[i + 1] !== 255 || buf[i + 2] !== 0) { cover++; near = Math.min(near, Math.hypot(x - w / 2, y - h / 2)); } }
      (R.clear[id] ??= []).push([Math.round(near), +(100 * cover / w / h).toFixed(1)]);
    }
    return R;
  });
  for (const id in r.tris) ok(r.tris[id][0] < 900, `${id}: ${r.tris[id][0]} triângulos, ${r.tris[id][1]} desenhos sem as mãos`);
  for (const id in r.ads) { const a = r.ads[id]; ok(a.n[0] && a.n[1] && [...a.front, ...a.rear].every((x) => Math.abs(x) < 1), `${id}: mira a 1080p, massa ${a.front.map((x) => x.toFixed(2))} px, alça ${a.rear.map((x) => x.toFixed(2))} px`); }
  for (const id in r.rest) ok(r.rest[id] < 1e-6, `${id}: repouso no começo e no fim (${r.rest[id].toExponential(1)} m)`);
  for (const id in r.cont) ok(r.cont[id][0] < 0.045, `${id}: maior passo em 1/240 s = ${(r.cont[id][0] * 1000).toFixed(1)} mm em ${r.cont[id][1]} @${r.cont[id][2]}`);
  for (const id in r.cancel) ok(r.cancel[id][0] < 0.05, `${id}: com cancelamentos, maior passo = ${(r.cancel[id][0] * 1000).toFixed(1)} mm em ${r.cancel[id][1]}`);
  for (const id in r.clear) ok(r.clear[id].every((c) => c[0] > 40), `${id}: distância do centro (px em 540p) e % da tela, 16:9 21:9 4:3 = ${JSON.stringify(r.clear[id])}`);
  for (const id in r.hit) ok(r.hit[id].every((x) => x < 70), `${id}: distância lâmina-centro no acerto a 1080p (rápido A, B, forte) = ${r.hit[id]} px`);
  for (const id in r.latch) { const l = r.latch[id]; ok(l[0] > 0.025 && l[1] === l[0] && l[2] > 0.02 && Math.abs(l[3]) < 1e-9 && l[4] > 0.02, `${id}: ferrolho trava vazio, fecha na recarga ${l.map((x) => x.toFixed(3))}`); }
  ok(r.nan === 0, 'sem NaN'); ok(errors.length === 0, 'sem erro no console');
} finally { await close(); }
console.log(fail ? `${fail} falha(s)` : 'tudo certo'); process.exit(fail ? 1 : 0);
