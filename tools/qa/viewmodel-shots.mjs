// node tools/qa/viewmodel-shots.mjs [baseUrl]
// Drives the ?debug=1 API to capture the drone viewmodel in idle / sprint / dash / jump /
// landing / pound / pause / 4:3 / cluttered-world / look-down / look-up states into
// tools/shots/viewmodel/. All motion tests are state-driven (wait for the actual player
// state) and start from a teleported spot on the 10x10 spawn pad (z 49..59) so nothing
// depends on frame rate.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QA_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(QA_DIR, '../shots/viewmodel');
const BASE_URL = process.argv[2] || process.env.OVERCLOCK_URL || 'http://localhost:5205/?debug=1';

await fs.mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

function meanLum(png) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < png.data.length; i += 16) {
    sum += 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
    n++;
  }
  return sum / n;
}

const frames = new Map();
async function shot(name) {
  const file = path.join(OUT_DIR, `${name}.png`);
  let buf = await page.screenshot({ path: file });
  let png = PNG.sync.read(buf);
  // WebGPU canvases occasionally hand back a blank compositor tile; retake once after settling.
  if (meanLum(png) < 2) {
    await page.waitForTimeout(150);
    buf = await page.screenshot({ path: file });
    png = PNG.sync.read(buf);
    console.log(`shot ${name} (retaken after blank tile, lum=${meanLum(png).toFixed(1)})`);
  } else {
    console.log(`shot ${name} lum=${meanLum(png).toFixed(1)}`);
  }
  frames.set(name, png);
}

async function st() {
  return page.evaluate(() => {
    const s = window.__overclock.getState();
    return {
      state: s.state,
      pos: `${s.position.x.toFixed(2)},${s.position.y.toFixed(2)},${s.position.z.toFixed(2)}`,
      vel: `${s.velocity.x.toFixed(1)},${s.velocity.y.toFixed(1)},${s.velocity.z.toFixed(1)}`,
      fov: +s.fov.toFixed(1),
      grounded: s.grounded,
      isDashing: s.isDashing,
      dashCd: +s.dashCooldownRatio.toFixed(2),
      pitch: +s.pitch.toFixed(2),
    };
  });
}
async function log(tag) {
  console.log(tag, JSON.stringify(await st()));
}

/** teleport onto the spawn pad and wait until standing still, grounded, dash off cooldown */
async function reset(x, y, z) {
  await page.evaluate(([tx, ty, tz]) => window.__overclock.teleport(tx, ty, tz), [x, y, z]);
  await page.waitForFunction(
    () => {
      const s = window.__overclock.getState();
      return s.state === 'playing' && s.grounded && s.dashCooldownRatio >= 1 && Math.abs(s.velocity.x) + Math.abs(s.velocity.z) < 0.05;
    },
    null,
    { timeout: 8000, polling: 20 },
  );
  await page.waitForTimeout(260);
}

/** mean absolute RGB difference between two frames over a region (fractions of width/height). */
function regionDiff(a, b, x0, y0, x1, y1) {
  if (!a || !b || a.width !== b.width || a.height !== b.height) return NaN;
  const X0 = Math.floor(x0 * a.width);
  const X1 = Math.floor(x1 * a.width);
  const Y0 = Math.floor(y0 * a.height);
  const Y1 = Math.floor(y1 * a.height);
  let sum = 0;
  let n = 0;
  for (let y = Y0; y < Y1; y++) {
    for (let x = X0; x < X1; x++) {
      const i = (y * a.width + x) * 4;
      sum += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
      n += 3;
    }
  }
  return n ? sum / n : NaN;
}

try {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__overclock), null, { timeout: 20000 });
  // Boot loads Board City behind the title menu; let that settle before starting a level.
  await page.waitForFunction(() => window.__overclock.getState().state === 'title', null, { timeout: 20000 });
  await page.waitForTimeout(800);
  await log('title');
  await shot('00-title');

  await page.evaluate(() => window.__overclock.startLevel('board'));
  await page.waitForFunction(() => window.__overclock.getState().state === 'playing', null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  await log('idle');
  await shot('01-idle');

  // ---- moving (walk at 8.8 m/s; bob amplitude saturates at that speed): mid-stride shot
  await reset(0, 0.64, 57.8);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => {
    const s = window.__overclock.getState();
    return s.grounded && !s.isDashing && s.velocity.z < -8.2;
  }, null, { timeout: 4000, polling: 10 });
  await log('moving (before shot)');
  await shot('02-moving');
  await log('moving (after shot)');
  await page.keyboard.up('KeyW');

  // ---- dash from standstill, straight forward: 57.6 -> ~50.3 (pad edge is 49, incl. decel)
  await reset(0, 0.64, 57.6);
  await page.keyboard.press('ShiftLeft');
  await page.waitForFunction(() => window.__overclock.getState().isDashing, null, { timeout: 2000, polling: 8 });
  await log('dash (before shot)');
  await shot('03-dash');
  await log('dash (after shot)');
  await page.waitForFunction(() => {
    const s = window.__overclock.getState();
    return s.grounded && !s.isDashing && s.dashCooldownRatio < 0.8;
  }, null, { timeout: 3000, polling: 20 });
  await log('after-dash (before shot)');
  await shot('04-after-dash');
  await log('after-dash (after shot)');

  // ---- jump from the middle of the pad: capture while rising, then on touchdown
  await reset(0, 0.64, 53.5);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => {
    const s = window.__overclock.getState();
    return !s.grounded && s.velocity.y > 2;
  }, null, { timeout: 2000, polling: 8 });
  await log('jump (before shot)');
  await shot('05-jump');
  await log('jump (after shot)');
  await page.waitForFunction(() => window.__overclock.getState().grounded, null, { timeout: 3000, polling: 10 });
  await log('jump-land (before shot)');
  await shot('06-jump-land');
  await log('jump-land (after shot)');
  await page.waitForTimeout(500);

  // ---- ground pound: drop from 12 m, press C in the air, shoot during the -32 m/s plunge
  await page.evaluate(() => window.__overclock.teleport(0, 12, 53.5));
  await page.waitForFunction(() => !window.__overclock.getState().grounded, null, { timeout: 2000, polling: 8 });
  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => window.__overclock.getState().velocity.y < -20, null, { timeout: 3000, polling: 8 });
  await log('pound (before shot)');
  await shot('07-pound');
  await log('pound (after shot)');
  const landed = await page.evaluate(() => window.__overclock.getState().grounded).catch(() => false);
  if (!landed) {
    await page.waitForFunction(() => window.__overclock.getState().grounded, null, { timeout: 3000, polling: 8 });
  }
  await log('pound-land (before shot)');
  await shot('08-pound-land');
  await log('pound-land (after shot)');
  await page.waitForTimeout(700);

  // ---- pause menu must hide the viewmodel
  await page.evaluate(() => window.__overclock.pause());
  await page.waitForTimeout(350);
  await log('paused');
  await shot('09-paused');
  await page.evaluate(() => window.__overclock.resume());
  await page.waitForFunction(() => window.__overclock.getState().state === 'playing', null, { timeout: 3000 });
  await page.waitForTimeout(400);

  // ---- 4:3 aspect sanity (narrower viewport)
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(700);
  await log('4x3');
  await shot('10-4x3');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(600);

  // ---- cluttered spot (right in front of a capacitor + traces), then look straight down/up
  await page.evaluate(() => window.__overclock.teleport(0, 2, 0));
  await page.waitForTimeout(500);
  await log('cluttered');
  await shot('11-cluttered');
  await page.evaluate(() => window.__overclock.setPitch(1.25));
  await page.waitForTimeout(500);
  await log('look-down');
  await shot('12-look-down');
  await page.evaluate(() => window.__overclock.setPitch(-1.25));
  await page.waitForTimeout(500);
  await log('look-up');
  await shot('13-look-up');

  // ---- restart the level: dispose + re-create the viewmodel, back at the spawn
  await page.evaluate(() => window.__overclock.setPitch(0));
  await page.evaluate(() => window.__overclock.startLevel('board'));
  await page.waitForFunction(() => window.__overclock.getState().state === 'playing', null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  await log('restarted');
  await shot('14-restarted');

  // ---- frame differences vs the idle frame (bottom 34% of the frame = arms + lip + floor)
  const R = [0, 0.66, 1, 1];
  console.log('\nframe delta vs 01-idle over bottom 34% (mean |RGB|, 0-255; includes world since the camera moved):');
  for (const name of frames.keys()) {
    if (name === '00-title' || name === '01-idle') continue;
    const fr = frames.get(name);
    if (fr.width !== frames.get('01-idle').width) continue;
    const d = regionDiff(frames.get('01-idle'), fr, ...R);
    console.log(`  ${name.padEnd(16)} ${Number.isFinite(d) ? d.toFixed(2) : 'n/a'}`);
  }
  const sameSpot = regionDiff(frames.get('01-idle'), frames.get('14-restarted'), ...R);
  console.log(`\n01-idle vs 14-restarted (same camera spot, only idle breathing/LED pulse should differ): ${sameSpot.toFixed(2)}`);
} catch (err) {
  console.error('FAILED', err);
  process.exitCode = 1;
} finally {
  console.log(errors.length ? 'CONSOLE ERRORS:\n' + errors.join('\n') : 'no console errors');
  await browser.close();
}
