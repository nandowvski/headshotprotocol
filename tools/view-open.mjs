import fs from 'node:fs'; import { open } from './browser.mjs';
export async function openView() {
  const o = await open({ page: 'tools/view.html', width: 640, height: 360 });
  for (const f of ['pistols', 'knives']) { // enquanto o arquivo do outro agente não existir (ou só sob VIEW_STUB)
    if (process.env.VIEW_STUB || !fs.existsSync(new URL(`../src/view/${f}.js`, import.meta.url)))
      await o.page.route(`**/src/view/${f}.js`, (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const MODELS = {};' }));
  }
  await o.page.evaluate(() => import('/tools/view-harness.js'));
  return o;
}
