import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = '/Users/xapqrt/overclock/tools/shots/intake2';
const URL = 'http://localhost:5201/?debug=1';

await fs.mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan,WebGPU',
    '--use-angle=metal',
    '--enable-webgl',
  ],
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForFunction(() => Boolean(window.__overclock), null, { timeout: 20000 });

await page.evaluate(async () => {
  await window.__overclock.startLevel('intake');
});
await page.waitForFunction(
  () => {
    const s = window.__overclock.getState();
    return s.state === 'playing' && s.levelId === 'intake';
  },
  null,
  { timeout: 15000 }
);

// Wait ~2.2s so level intro overlay fades out cleanly for a clear first-frame visual
await page.waitForTimeout(2200);
await page.screenshot({ path: path.join(OUT_DIR, 'intake_01_first_frame.png') });
const firstState = await page.evaluate(() => window.__overclock.getState());
console.log('First frame state:', JSON.stringify(firstState));

// Shot 2: Close-up on fan blades, KESTREL THERMAL hub, 4-pin PWM connector & PCB SMD edge
await page.evaluate(() => {
  window.__overclock.teleport(0.4, 5.15, 11.4);
  window.__overclock.setYaw(0.0);
  window.__overclock.setPitch(0.28);
});
await page.waitForTimeout(450);
await page.screenshot({ path: path.join(OUT_DIR, 'intake_02_fan_closeup.png') });

// Shot 3: Route shot in Heatsink Fin Canyon (thermal pad, stamped/beveled fins, heat pipes, warning sticker)
await page.evaluate(() => {
  window.__overclock.teleport(0.0, 5.35, -30.5);
  window.__overclock.setYaw(0.0);
  window.__overclock.setPitch(0.05);
});
await page.waitForTimeout(450);
await page.screenshot({ path: path.join(OUT_DIR, 'intake_03_canyon_route.png') });

// Shot 4: Route shot from Upper Manifold Bridge over nickel heat pipes toward exit-visual
await page.evaluate(() => {
  window.__overclock.teleport(0.0, 10.6, -68.0);
  window.__overclock.setYaw(0.0);
  window.__overclock.setPitch(0.04);
});
await page.waitForTimeout(450);
await page.screenshot({ path: path.join(OUT_DIR, 'intake_04_pipes_exit.png') });

// Quick gameplay sanity check: restart, run forward, single jump, double jump, dash
await page.keyboard.press('KeyR');
await page.waitForTimeout(250);
const beforeMove = await page.evaluate(() => window.__overclock.getState());
await page.keyboard.down('KeyW');
await page.waitForTimeout(450);
await page.keyboard.press('Space');
await page.waitForTimeout(220);
await page.keyboard.press('Space');
await page.waitForTimeout(180);
await page.keyboard.press('ShiftLeft');
await page.waitForTimeout(300);
await page.keyboard.up('KeyW');
const afterMove = await page.evaluate(() => window.__overclock.getState());
console.log('Gameplay move deltaZ:', (afterMove.position.z - beforeMove.position.z).toFixed(2));

console.log('Console/Page errors:', errors.length ? errors.join('\n') : 'NONE');
await browser.close();
if (errors.length) process.exit(1);
