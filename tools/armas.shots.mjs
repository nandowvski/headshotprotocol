// Armas e bonecos de perto, lado a lado: node tools/armas.shots.mjs <arquivo.png> [qualidade] [ids...]
import { open } from './browser.mjs';
const [file = '/tmp/armas.png', q = 'alto', ...ids] = process.argv.slice(2);
const { page, errors, close } = await open({ width: 1920, height: 1080 });
await page.evaluate(async ([q, ids]) => { const g = __game; g.input.capture = async () => true; await g.play('treino'); document.querySelector(`input[name=quality][value=${q}]`).click(); await new Promise((ok) => setTimeout(ok, q === 'alto' ? 7000 : 300));
  const list = ids.length ? ids : ['ak47', 'm4', 'awp', 'deagle', 'glock', 'mp8'], C = document.createElement('canvas'); C.width = 1920; C.height = 1080; C.style = 'position:fixed;inset:0;z-index:99999;width:100vw'; const x = C.getContext('2d');
  for (const [i, id] of list.slice(0, 6).entries()) { g.weapons.give(id); g.weapons.select(id); for (let k = 0; k < 110; k++) g.step(1 / 60); g.render(); x.drawImage(g.renderer.domElement, g.renderer.domElement.width * 0.42, g.renderer.domElement.height * 0.42, g.renderer.domElement.width * 0.58, g.renderer.domElement.height * 0.58, (i % 3) * 640, (i / 3 | 0) * 360, 636, 356); }
  // bonecos: frente, costas e um rosto
  const c = g.characters.list, cam = g.camera, at = (who, dx, dy, dz, h) => { const p = who.position; cam.position.set(p.x + dx, p.y + dy, p.z + dz); cam.lookAt(p.x, p.y + h, p.z); cam.updateMatrixWorld(); g.renderer.clear(); g.renderer.render(g.scene, cam); };
  const foe = c.find((o) => o.team === 'enemy'), al = c.find((o) => o.team === 'ally'), f = cam.fov; cam.fov = 40; cam.updateProjectionMatrix();
  const v = [[foe, 1.2, 1.4, 2.2, 1], [foe, -1.2, 1.4, -2.2, 1], [foe, .5, 1.6, 1, 1.45], [al, 1.2, 1.4, 2.2, 1], [al, -1.2, 1.4, -2.2, 1], [al, .5, 1.6, -1, 1.45]];
  const W = g.renderer.domElement; for (const [i, a] of v.entries()) { at(...a); x.drawImage(W, W.width * .3, 0, W.width * .4, W.height, i * 320, 724, 316, 356); }
  cam.fov = f; cam.updateProjectionMatrix(); document.body.append(C); }, [q, ids]);
await page.screenshot({ path: file }); console.log(q, 'erros', errors.length); await close();
