// Contorno que apaga na morte, olho da luneta, canhoto e o caminho pela rede: node tools/olho.test.mjs
import { F, hasScope, packDown, packUp, readDown, readUp, seen } from '../src/net/wire.js';
import { FL, packPoses, readPoses } from '../src/br/rede.js';
import { open } from './browser.mjs';
let bad = 0; const ok = (v, name) => { console.log(v ? 'ok  ' : 'FALHOU', name); if (!v) bad++; };
const pose = { time: 5, x: 1, y: 2, z: 3, yaw: 1, pitch: 0.2, gun: 'awp' }, all = F.crouch | F.aim | F.alive | F.scope | F.left;
ok(readUp(packUp(3, { ...pose, flags: all })).pose.flags === all && readDown(packDown(3, [{ slot: 1, pose: { ...pose, flags: all } }])).list[0].pose.flags === all, 'Destruição leva luneta e canhoto');
for (const flags of [255, 255 | FL.scope, FL.alive | FL.left, 1023]) { const q = readPoses(packPoses(4, 9, [{ slot: 2, pose: { ...pose, flags }, acts: [] }]), 4, 9); ok(q?.[0].pose.flags === flags && q[0].pose.gun === 'awp', `Battle Royale leva ${flags}`); }
ok(FL.scope === F.scope && FL.left === F.left, 'mesmos números nos dois modos');
ok(['awp', 'scout', 'aug', 'sg553', 'galil', 'parafal'].every(hasScope) && !['ak47', 'm4', 'deagle', 'mp8', 'none', undefined].some(hasScope), 'só arma com luneta');
ok(seen({ lefty: true }, { id: 'awp', scoped: true, ads: 1 }) === (F.scope | F.left) && seen({}, { id: 'aug', scoped: false, ads: 0.9 }) === F.scope && !seen({}, { id: 'ak47', scoped: false, ads: 1 }), 'o que cada um mostra');
const { page, errors, close } = await open();
const r = await page.evaluate(async () => {
  const g = __game; g.input.capture = async () => true; await g.play('treino'); const c = g.characters.list.find((o) => o.team === 'enemy'), rig = c.rig, d = c.drive, out = {}, V = c.position.constructor;
  const run = (o, n = 90) => { Object.assign(d, { aim: 1, scope: false, lefty: false }, o); for (let i = 0; i < n; i++) rig.update(1 / 60, d); };
  const place = (b) => new V().setFromMatrixPosition(rig.bones[b].matrix), head = () => { const e = rig.bones[2].matrix.elements; return [e[12], e[13], e[14]]; };
  const hits = () => { const o = { distance: 0, bone: 0, normal: new V() }, p = c.position; let s = ''; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const a = (i - 20) * 0.012, y = 1.2 + j * 0.02, sy = Math.sin(d.yaw), cy = Math.cos(d.yaw); s += rig.raycast(p.x - sy * 3 + cy * a, p.y + y, p.z - cy * 3 - sy * a, sy, 0, cy, 6, o) ? `${o.bone}:${o.distance.toFixed(3)},` : '-'; } return s; };
  rig.setWeapon('awp'); run({}, 400); rig.breath = 0; rig.update(0, d); out.closed = !rig.eye || !rig.eye.root.visible; const h0 = hits(), hd0 = head();
  run({ scope: true }, 400); rig.breath = 0; rig.update(0, d); out.open = rig.eye.root.visible && Math.abs(rig.eye.size - 1) < 0.03 && rig.eye.root.position.x > 0; out.same = hits() === h0;
  out.right = place(13).x; run({ scope: true, lefty: true }); rig.breath = 0; rig.update(0, d); out.left = place(13).x; out.leftEye = rig.eye.root.position.x < 0; const hd1 = head(); out.head = Math.hypot(...hd0.map((v, i) => v - hd1[i]));
  run({ lefty: true }, 40); out.shut = !rig.eye.root.visible;
  run({ scope: true }); out.line = rig.outline.visible; rig.die(0, 1, 0); out.dead = !rig.outline.visible; rig.update(1 / 60, d); for (let i = 0; i < 40; i++) rig.update(1 / 60, d); out.deadEye = !rig.eye.root.visible; rig.reset(d); out.back = rig.outline.visible;
  g.characters.setOutline(false); rig.reset(d); out.royale = !rig.outline.visible; g.characters.setOutline(true); out.on = rig.outline.visible;
  return out;
});
ok(r.closed, 'sem luneta, olho normal'); ok(r.open, 'na luneta, olho direito enorme'); ok(r.same, 'olho não muda a hitbox (1.600 tiros iguais)'); ok(r.right > 0.03 && r.left < -0.03 && Math.abs(r.right + r.left) < 0.03, `canhoto segura do outro lado (${r.right.toFixed(3)} / ${r.left.toFixed(3)})`); ok(r.leftEye, 'canhoto: olho esquerdo'); ok(r.head < 0.02, `cabeça no mesmo lugar (${r.head.toFixed(4)} m)`);
ok(r.shut, 'fecha ao sair da luneta'); ok(r.line && r.dead && r.back, 'contorno apaga na morte e volta ao nascer'); ok(r.deadEye, 'morto não fica com o olho aberto'); ok(r.royale && r.on, 'Battle Royale segue sem contorno'); ok(!errors.length, `sem erros ${errors}`);
await close(); console.log(bad ? `${bad} FALHAS` : 'tudo certo'); process.exit(bad ? 1 : 0);
