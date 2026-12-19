import { createRequire } from 'node:module';
const require = createRequire('/Users/xapqrt/overclock/tools/qa/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const logs = [];
page.on('console', (m) => { if (['error'].includes(m.type())) logs.push(m.text()); });
page.on('pageerror', (e) => logs.push('pageerror ' + e.message));
await page.goto('http://localhost:5182/tools/shots/board/walk.html');
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
const res = await page.evaluate(() => window.runHops());
if (process.env.RAW) console.log(JSON.stringify(res.filter((r) => /ferry/.test(r.hop)), null, 0));
for (const r of res) {
  const fmt = (arr) => (arr || []).map((x) => (x.ok ? 'OK' : 'NO:' + (x.why || `d${x.distToB}`))).join(',');
  console.log(r.hop.padEnd(14), '| single', fmt(r.single), '| double', fmt(r.double), '| dash', fmt(r['dash+jump']));
}
console.log(logs.join('\n') || 'no errors');
await browser.close();
