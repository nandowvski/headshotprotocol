// Contorno, olho na luneta e canhoto de perto: node tools/olho.shots.mjs <arquivo.png> [qualidade]
import { open } from './browser.mjs';
const [file = '/tmp/olho.png', q = 'alto'] = process.argv.slice(2);
const { page, errors, close } = await open({ width: 1600, height: 1000 });
await page.evaluate(async (q) => {
  const g = __game; g.input.capture = async () => true; await g.play('treino'); document.querySelector(`input[name=quality][value=${q}]`).click(); await new Promise((ok) => setTimeout(ok, q === 'alto' ? 6000 : 300));
  const C = document.createElement('canvas'); C.width = 1600; C.height = 1000; C.style = 'position:fixed;inset:0;z-index:99999;width:100vw'; const x = C.getContext('2d'), W = g.renderer.domElement, cam = g.camera; cam.fov = 40; cam.updateProjectionMatrix();
  const foe = g.characters.list.find((o) => o.team === 'enemy'), al = g.characters.list.find((o) => o.team === 'ally');
  const shot = (i, who, d, [r, u, f], h) => { const p = who.position, y = who.yaw; cam.position.set(p.x - Math.sin(y) * f + Math.cos(y) * r, p.y + u, p.z - Math.cos(y) * f - Math.sin(y) * r); cam.lookAt(p.x, p.y + h, p.z); cam.updateMatrixWorld();
    who.rig.setWeapon(d.gun); Object.assign(who.drive, { aim: 1, scope: true, lefty: false, yaw: y }, d); for (let k = 0; k < 90; k++) who.rig.update(1 / 60, who.drive); g.renderer.clear(); g.renderer.render(g.scene, cam); g.renderer.render(g.scene, cam); x.drawImage(W, W.width * .25, 0, W.width * .5, W.height, (i % 4) * 400, i < 4 ? 0 : 500, 396, 496); };
  const face = [.35, 1.65, 1.1], side = [-.9, 1.7, .7], full = [.9, 1.5, 2.6], left = { gun: 'awp', lefty: true };
  shot(0, foe, { gun: 'awp' }, face, 1.55); shot(1, foe, { gun: 'awp' }, side, 1.55); shot(2, al, { gun: 'aug' }, face, 1.55); shot(3, al, left, [-.35, 1.65, 1.1], 1.55);
  shot(4, foe, { gun: 'awp' }, full, 1); shot(5, foe, left, full, 1); shot(6, al, { gun: 'deagle', scope: false, lefty: true }, full, 1); shot(7, al, { gun: 'ak47', scope: false, lefty: true, aim: 0 }, full, 1);
  document.body.append(C); }, q);
await page.screenshot({ path: file }); console.log(q, 'erros', errors); await close();
