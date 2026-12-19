// usage: node shoot.mjs name:px,py,pz:tx,ty,tz[:fov[:dof]] ...   (writes PNGs next to this file)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/xapqrt/overclock/tools/qa/package.json');
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const URL = process.env.URL || 'http://localhost:5182/tools/shots/board/harness.html';
const W = Number(process.env.W || 1600);
const Hh = Number(process.env.H || 900);
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: Hh } });
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
const info0 = await page.evaluate(() => ({ ...window.H.info(), backend: window.H.ctx.renderer.backend?.isWebGLBackend ? 'webgl2' : 'webgpu' }));
console.log('build', JSON.stringify(info0));
for (const spec of process.argv.slice(2)) {
  const [name, p, t, fov, dof] = spec.split(':');
  if (name.startsWith('title')) {
    await page.evaluate((tt) => { window.H.titleCam(true); window.H.setTime(tt); window.H.frame(2); }, Number(p || 0));
  } else {
    await page.evaluate(([pp, tt, ff, dd]) => { window.H.titleCam(false); window.H.setCam(pp, tt, ff); if (dd) { const [f, l, b] = dd; window.H.dof(f, l, b); } window.H.frame(3); }, [p.split(',').map(Number), t.split(',').map(Number), Number(fov || 70), dof ? dof.split(',').map(Number) : null]);
  }
  await page.waitForTimeout(900);
  await page.evaluate(() => window.H.frame(2));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(here, `${name}.png`) });
  console.log(name, JSON.stringify(await page.evaluate(() => window.H.info())));
}
console.log('frame', JSON.stringify(await page.evaluate(() => { const r = window.H.ctx.renderer.info.render; return { frameCalls: r.frameCalls, calls: r.calls, drawCalls: r.drawCalls, triangles: r.triangles }; })));
console.log('scene', JSON.stringify(await page.evaluate(() => window.H.stats())));
console.log(logs.slice(0, 30).join('\n') || 'no console errors/warnings');
await browser.close();
