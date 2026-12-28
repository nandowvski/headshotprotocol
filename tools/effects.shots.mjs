// node tools/effects.shots.mjs [filtro] : folhas de imagens dos efeitos das granadas em shots/effects-*.png
import { open } from './browser.mjs';
const only = process.argv[2] || '';
const { page, errors, close } = await open({ page: 'tools/effects.html', width: 640, height: 400 });
// Junta vários instantes numa folha só (3 por linha).
const sheet = async (name, setup, times, opts = {}) => {
  if (!name.includes(only)) return;
  const url = await page.evaluate(([setup, times, o]) => {
    const T = window.T, s = document.createElement('canvas'), W = 640, H = 400; s.width = W * 3; s.height = H * Math.ceil(times.length / 3); const g = s.getContext('2d');
    T.effects.setQuality(T.CONFIG.quality[o.q || 'medio']); T.effects.reset(); T.seed(o.seed || 7); T.camera.position.set(...(o.eye || [0, 1.66, 0])); T.camera.lookAt(...(o.at || [0, 1.2, -9])); T.step(1 / 120, 5);
    new Function('T', setup)(T); let done = 0;
    times.forEach((t, i) => { const n = Math.round(t * 120) + 1; T.step(1 / 120, n - done); done = n; T.render(); g.drawImage(T.renderer.domElement, (i % 3) * W, Math.floor(i / 3) * H); g.fillStyle = '#fff'; g.font = '20px sans-serif'; g.fillText(`${t}s`, (i % 3) * W + 8, Math.floor(i / 3) * H + 24); });
    return s.toDataURL('image/png');
  }, [setup, times, opts]);
  (await import('node:fs')).writeFileSync(`shots/effects-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
};
try {
  await page.waitForFunction(() => window.T);
  const times = [0, 0.05, 0.12, 0.25, 0.4, 0.7, 1.1, 1.5, 2.2];
  for (const q of ['baixo', 'medio', 'alto']) await sheet(`he-${q}`, 'T.boom(0,0.08,-9)', times, { q });
  for (const q of ['baixo', 'alto']) await sheet(`c4-${q}`, "T.bus.emit('bombExplode',{position:T.v(0,0.05,-20)})", [0, 0.05, 0.12, 0.3, 0.6, 1, 1.6, 2.4, 3.4], { q, at: [0, 3, -20] });
  await sheet('bot-tiro', "for (const [x,z] of [[1.2,-13],[-1.6,-8],[2,-23]]) { const o=T.v(x-0.2,1.35,z+0.6); T.bus.emit('botShot',{character:{},weapon:z===-23?'awp':'ak47',origin:o,direction:T.v(0,0,1),end:T.v(-5.2+x*0.1,1.0,-9.4),hit:'world',normal:T.v(0,0,1),surface:'wood'}); }", [0, 0.02, 0.05, 0.1, 0.2, 0.6], { at: [0, 1.2, -9] });
  await sheet('he-longe', 'T.boom(0,0.08,-40)', [0.03, 0.2, 0.4, 0.8, 1.5, 2.2], { at: [0, 1.2, -40] });
  await sheet('he-perto', 'T.boom(0.5,0.08,-4)', [0.03, 0.2, 0.4, 0.8, 1.5, 2.2], { q: 'alto', at: [0, 1, -4] });
  await sheet('he-parede', 'T.boom(4.4,0.08,-8); T.boom(-5,1.28,-10)', [0.05, 0.25, 2.3], { q: 'alto', at: [0, 1, -9] });
  await sheet('flash', 'T.flash(0,0.08,-9)', [0, 0.05, 0.12, 0.25, 0.6, 1.2]);
  await sheet('rastro', 'const p=T.v(-4,1,-6);for(let i=0;i<50;i++){p.x+=16/120;p.y+=(4-i*0.17)/120;T.effects.trail(p,1/120);T.step(1/120);}', [0]);
  await sheet('furos', 'for(let i=0;i<7;i++)T.shot(-3+i,1.6+Math.sin(i*2)*0.5,-47.8,T.v(0,0,1));T.step(1/60,90)', [0, 0.01], { eye: [0, 1.66, -2.8], at: [0, 1.6, -47.8] });
  await sheet('furos-perto', 'for(let i=0;i<7;i++)T.shot(-3+i,1.6+Math.sin(i*2)*0.5,-47.8,T.v(0,0,1));T.step(1/60,90)', [0], { eye: [0, 1.66, -43], at: [0, 1.6, -47.8] });
  console.log('criação', await page.evaluate(() => T.createMs), 'erros', errors.length);
} finally { await close(); }
