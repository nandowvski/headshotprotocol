// Níveis de qualidade do mapa no navegador: node tools/world.levels.test.mjs
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: 'tools/world.html', width: 480, height: 270 });
let fails = 0;
const check = (name, ok, info = '') => { if (!ok) fails++; console.log(ok ? 'ok   ' : 'FALHA', name, info); };
try {
  await page.waitForFunction('window.T', null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const { renderer, world, THREE } = T, gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, out = {};
    const V = [[-23, 1.66, 0], [0, 1.4, 0]];
    const grab = (p, t) => { shot(p, t); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
    // a mesma colisão e os mesmos tiros em todo nível
    const probe = () => { const o = {}, p = new THREE.Vector3(-20, 0, 0), v = new THREE.Vector3(); let s = 0; for (let i = 0; i < 400; i++) { v.set(Math.cos(i * 0.05) * 6, -1, Math.sin(i * 0.031) * 6); world.moveBody(p, v, 1 / 60); s += p.x * 3 + p.y * 7 + p.z; if (world.raycast(new THREE.Vector3(p.x, 1.5, p.z), new THREE.Vector3(Math.sin(i), -0.1, Math.cos(i)).normalize(), 90, o)) s += o.distance; } return s; };
    const C = [[-17.2, 1.66, 10.4], [-15.9, 0.8, 12.3]], img = {}, near = {}; out.calls = {}; out.flick = {}; out.probe = [];
    for (const l of ['baixo', 'medio', 'alto']) {
      await level(l); T.dummies.visible = false;
      renderer.render(T.scene, T.camera); out.calls[l] = shot(...V).calls;
      img[l] = grab(...V); near[l] = grab(...C); out.probe.push(probe());
      const P = [-18, 1.66, -6], A = [-10, 0.6, -14]; // cintilação: passos de 2 mm, do chão perto ao muro longe
      let f = 0, last = grab(P, A); for (let i = 1; i < 6; i++) { const n = grab([P[0] + i * 0.002, P[1], P[2]], [A[0] + i * 0.002, A[1], A[2]]); f += diff(n, last) / 5; last = n; }
      out.flick[l] = +f.toFixed(3);
      T.dummies.visible = true;
    }
    out.diff = { bm: diff(img.baixo, img.medio), ma: diff(img.medio, img.alto), ba: diff(img.baixo, img.alto) };
    out.near = { bm: diff(near.baixo, near.medio), ma: diff(near.medio, near.alto), ba: diff(near.baixo, near.alto) };
    const mem = () => [renderer.info.memory.geometries, renderer.info.memory.textures, renderer.info.programs.length].join();
    const lap = async () => { for (const l of ['alto', 'baixo', 'medio', 'alto', 'medio', 'baixo', 'alto']) await level(l); return mem(); };
    out.mem = [await lap(), await lap(), await lap()];
    // perda do contexto: o Alto volta sozinho
    const ext = gl.getExtension('WEBGL_lose_context'), wait = (n) => new Promise((ok) => T.renderer.domElement.addEventListener(n, ok, { once: true }));
    if (ext) {
      const before = grab(...V); let w = wait('webglcontextlost'); ext.loseContext(); await w;
      w = wait('webglcontextrestored'); setTimeout(() => ext.restoreContext(), 50); await w;
      await world.setQuality({ detail: 2, shadows: true, shadowSize: 2048 });
      renderer.shadowMap.needsUpdate = true; shot(...V); out.lost = diff(before, grab(...V));
    }
    return out;
  });
  check('três imagens bem diferentes', Math.min(...Object.values(r.diff)) > 2 && Math.min(...Object.values(r.near)) > 4, `diferença média 0-255: nascimento ${JSON.stringify(r.diff)}, caixa de perto ${JSON.stringify(r.near)}`);
  check('Baixo desenha menos', r.calls.baixo < r.calls.medio, JSON.stringify(r.calls));
  check('colisão e tiro iguais', r.probe.every((v) => v === r.probe[0]));
  check('sem vazamento ao trocar', r.mem[1] === r.mem[0] && r.mem[2] === r.mem[0], r.mem.join(' | '));
  check('Alto não cintila mais que o Médio', r.flick.alto < r.flick.medio * 1.8, JSON.stringify(r.flick));
  if ('lost' in r) check('volta depois de perder o contexto', r.lost < 1, r.lost.toFixed(2));
  // trocar de ideia antes de o Alto ficar pronto
  await page.reload(); await page.waitForFunction('window.T', null, { timeout: 15000 });
  const s = await page.evaluate(async () => { const { world, scene } = T, m = scene.getObjectByName('cenario'), a = world.setQuality({ detail: 2, shadows: true, shadowSize: 2048 }); world.setQuality({ detail: 0, shadows: false, shadowSize: 512 }); const low = m.material; await a; return m.material === low; });
  check('trocar no meio do preparo respeita a última escolha', s);
  check('sem erros no console', !errors.length);
} finally { await close(); }
console.log(fails ? `${fails} FALHAS` : 'tudo certo');
process.exit(fails ? 1 : 0);
