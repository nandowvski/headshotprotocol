// Fumaça no jogo de verdade: atira, recarrega e golpeia com todas as pistolas e facas.
import { open } from './browser.mjs';
const { page, errors, close } = await open();
try {
 const has = await page.evaluate(() => !!window.__game); console.log('game', has, errors.slice(0,3));
 if (has) {
  const info = await page.evaluate(async () => { const g=__game; g.input.capture = async()=>true; await g.play(); const log=[]; const run=(n)=>{for(let i=0;i<n;i++)g.step(1/60);};
   run(60);
   for (const id of ['r9','deagle','python']) { g.weapons.select(id); run(80); for(let k=0;k<20;k++){g.input.simulate('fire',true);run(2);g.input.simulate('fire',false);run(28);} log.push([id,g.weapons.state.mag,g.weapons.state.action]); g.input.simulate('reload',true);run(1);g.input.simulate('reload',false);run(150);log.push([g.weapons.state.mag,g.weapons.state.action, g.view.models[id].parts.slide?.position.z]); }
   for (const id of ['m9','karambit','butterfly']) { g.weapons.select(id); run(80); for (const a of ['fire','alt','fire']) { g.input.simulate(a,true);run(4);g.input.simulate(a,false);run(60);} log.push([id,g.weapons.state.action]); }
   g.weapons.select('deagle'); run(80); g.render(); return log; });
  console.log(JSON.stringify(info)); await page.locator('#game').screenshot({path:'shots/sidearms-game1.png'});
  await page.evaluate(()=>{const g=__game;g.weapons.select('butterfly');for(let i=0;i<34;i++)g.step(1/60);g.render();}); await page.locator('#game').screenshot({path:'shots/sidearms-game2.png'});
  console.log(errors);
 }
} finally { await close(); }
