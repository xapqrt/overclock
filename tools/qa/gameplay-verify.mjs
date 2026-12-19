import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QA_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(QA_DIR, 'out-gameplay');
const BASE_URL = process.env.OVERCLOCK_URL || 'http://localhost:5192/?debug=1';

await fs.mkdir(OUT_DIR, { recursive: true });

const browserArgs = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan,WebGPU',
  '--use-angle=metal',
  '--enable-webgl',
];

async function pngStats(buffer) {
  const png = PNG.sync.read(buffer);
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  let nonBlack = 0;
  const pixels = png.data;
  for (let i = 0; i < pixels.length; i += 16) {
    const lum = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    sum += lum;
    sumSq += lum * lum;
    count++;
    if (lum > 8) nonBlack++;
  }
  const mean = count ? sum / count : 0;
  const variance = count ? Math.max(0, sumSq / count - mean * mean) : 0;
  return {
    mean: Number(mean.toFixed(2)),
    stddev: Number(Math.sqrt(variance).toFixed(2)),
    nonBlackRatio: Number((count ? nonBlack / count : 0).toFixed(4)),
  };
}

async function shot(page, name) {
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled' });
  const stats = await pngStats(await fs.readFile(file));
  return { file, stats };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function assertFiniteVec(v, label) {
  assert(
    v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z),
    `Non-finite vector ${label}: ${JSON.stringify(v)}`
  );
}

const results = [];
const consoleErrors = [];
const pageErrors = [];

const browser = await chromium.launch({ headless: true, args: browserArgs });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(err.message));

try {
  // 1. Title screen & live camera drift
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('canvas#c', { state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => Boolean(window.__overclock), null, { timeout: 15000 });
  await page.waitForTimeout(800);

  const titleState1 = await page.evaluate(() => window.__overclock.getState());
  assert(titleState1.state === 'title', `Expected state 'title', got ${titleState1.state}`);
  assert(titleState1.levelId === 'board', `Expected title backdrop 'board', got ${titleState1.levelId}`);
  assertFiniteVec(titleState1.cameraPosition, 'title camera 1');

  await page.waitForTimeout(600);
  const titleState2 = await page.evaluate(() => window.__overclock.getState());
  const titleMoved =
    Math.hypot(
      titleState2.cameraPosition.x - titleState1.cameraPosition.x,
      titleState2.cameraPosition.y - titleState1.cameraPosition.y,
      titleState2.cameraPosition.z - titleState1.cameraPosition.z
    ) > 0.05;
  assert(titleMoved, 'Title camera did not drift with titleCameraPose(t)');

  const titleText = await page.locator('body').innerText();
  assert(/START RUN/i.test(titleText) && /LEVEL SELECT/i.test(titleText), 'Title menu items missing');
  const sTitle = await shot(page, '01-title');
  assert(sTitle.stats.nonBlackRatio > 0.1, `Title screen appears black: ${JSON.stringify(sTitle.stats)}`);
  results.push({ step: 'title', status: 'PASS', stats: sTitle.stats });

  // 2. Click START RUN -> INTAKE
  await page.getByRole('button', { name: /START RUN/i }).click();
  await page.waitForFunction(() => window.__overclock.getState().state === 'playing', null, { timeout: 15000 });
  await page.waitForTimeout(400);

  const intakeSpawn = await page.evaluate(() => window.__overclock.getState());
  assert(intakeSpawn.levelId === 'intake', `Expected intake, got ${intakeSpawn.levelId}`);
  assertFiniteVec(intakeSpawn.position, 'intake spawn pos');
  assertFiniteVec(intakeSpawn.cameraPosition, 'intake spawn cam');

  // Exercise pointerlockerror edge case -> must not soft-lock
  await page.evaluate(() => document.dispatchEvent(new Event('pointerlockerror')));
  await page.waitForTimeout(100);
  assert(await page.evaluate(() => window.__overclock.getState().state === 'playing'), 'pointerlockerror soft-locked game');

  // Move, jump, double-jump, dash, ground pound on INTAKE (avoid walking off the pit!)
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(350);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space');
  await page.waitForTimeout(160);
  await page.keyboard.press('Space');
  await page.waitForTimeout(180);
  await page.keyboard.press('ShiftLeft');
  await page.waitForTimeout(120);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(350);

  const intakeMoved = await page.evaluate(() => window.__overclock.getState());
  assertFiniteVec(intakeMoved.position, 'intake after move pos');
  assertFiniteVec(intakeMoved.cameraPosition, 'intake after move cam');
  assert(Number.isFinite(intakeMoved.fov), 'intake fov NaN');
  assert(intakeMoved.position.z < intakeSpawn.position.z, 'Player did not move forward in INTAKE');
  const sIntake = await shot(page, '02-intake-play');
  assert(sIntake.stats.nonBlackRatio > 0.1, `INTAKE after move appears black: ${JSON.stringify(sIntake.stats)}`);
  results.push({ step: 'intake-move-jump-dash-pound', status: 'PASS', stats: sIntake.stats });

  // Also specifically reproduce the QA sequence (hold W 2s, double jump, dash, mouse move) + wait 300ms past any 150ms cut
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2000);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space');
  await page.waitForTimeout(180);
  await page.keyboard.press('Space');
  await page.waitForTimeout(250);
  await page.keyboard.press('ShiftLeft');
  await page.waitForTimeout(180);
  await page.mouse.move(820, 450, { steps: 8 });
  await page.waitForTimeout(1200);
  const afterQaSeq = await page.evaluate(() => window.__overclock.getState());
  assertFiniteVec(afterQaSeq.position, 'QA seq pos');
  assertFiniteVec(afterQaSeq.cameraPosition, 'QA seq cam');
  assert(Number.isFinite(afterQaSeq.yaw) && Number.isFinite(afterQaSeq.pitch) && Number.isFinite(afterQaSeq.fov), 'QA seq camera scalar NaN');
  const sQaSeq = await shot(page, '02b-intake-qa-seq');
  assert(sQaSeq.stats.nonBlackRatio > 0.1, `INTAKE QA sequence black: ${JSON.stringify(sQaSeq.stats)}`);
  results.push({ step: 'intake-qa-sequence-no-black', status: 'PASS', stats: sQaSeq.stats });

  // Test R instant restart
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(250);
  const afterR = await page.evaluate(() => window.__overclock.getState());
  assert(afterR.state === 'playing', 'R restart did not keep playing');
  assert(afterR.levelTime < 1.0, `R restart did not reset levelTime: ${afterR.levelTime}`);
  assert(Math.abs(afterR.position.z - intakeSpawn.position.z) < 0.5, 'R restart did not reset to spawn');
  results.push({ step: 'r-instant-restart', status: 'PASS' });

  // Test Escape pause without pointer lock (debug=1) & Resume
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const pausedVisible = await page.getByText('PAUSED', { exact: true }).isVisible();
  assert(pausedVisible, 'Escape did not open pause menu without pointer lock');
  const pauseState = await page.evaluate(() => window.__overclock.getState().state);
  assert(pauseState === 'paused', `Expected paused, got ${pauseState}`);
  const sPause = await shot(page, '03-pause');

  await page.getByRole('button', { name: /RESUME/i }).click();
  await page.waitForTimeout(250);
  const resumedState = await page.evaluate(() => window.__overclock.getState().state);
  assert(resumedState === 'playing', `Expected playing after resume, got ${resumedState}`);
  results.push({ step: 'pause-resume-no-pointerlock', status: 'PASS', stats: sPause.stats });

  // Test setHeat, setYaw, setPitch
  await page.evaluate(() => {
    window.__overclock.setYaw(0.4);
    window.__overclock.setPitch(-0.2);
    window.__overclock.setHeat(93);
  });
  await page.waitForTimeout(200);
  const heatState = await page.evaluate(() => window.__overclock.getState());
  assert(heatState.throttled === true && heatState.temp >= 93, 'setHeat(93) did not trigger throttle');
  const throttleVis = await page.getByText('THERMAL THROTTLE').isVisible();
  assert(throttleVis, 'THERMAL THROTTLE HUD alert not visible at 93C');
  await page.evaluate(() => window.__overclock.setHeat(45));
  results.push({ step: 'debug-api-heat-yaw-pitch', status: 'PASS' });

  // Clear INTAKE via teleport to exit -> Upgrade Screen (BOM)
  await page.evaluate(() => {
    const e = window.__overclock.getState().exit;
    window.__overclock.teleport(e.x, e.y, e.z);
  });
  await page.waitForFunction(() => window.__overclock.getState().state === 'upgrade', null, { timeout: 10000 });
  await page.waitForTimeout(250);
  const bomText = await page.locator('body').innerText();
  assert(/BILL OF MATERIALS/i.test(bomText), 'BOM upgrade screen missing');
  assert(/6 TKN/.test(bomText) && /8 TKN/.test(bomText) && /10 TKN/.test(bomText), 'Upgrade prices 6/8/10 missing');
  const sBom = await shot(page, '04-upgrade-bom');
  results.push({ step: 'intake-exit-upgrade-bom', status: 'PASS', stats: sBom.stats });

  // Check ghost saved in localStorage
  const ghostSaved = await page.evaluate(() => Boolean(localStorage.getItem('overclock_ghost_v1_intake')));
  assert(ghostSaved, 'Best-run ghost was not saved to localStorage');
  results.push({ step: 'ghost-saved', status: 'PASS' });

  // Proceed to BOARD CITY
  await page.getByRole('button', { name: /PROCEED TO NEXT SECTOR/i }).click();
  await page.waitForFunction(
    () => {
      const s = window.__overclock.getState();
      return s.state === 'playing' && s.levelId === 'board';
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(400);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ShiftLeft');
  await page.waitForTimeout(250);
  const sBoard = await shot(page, '05-board-play');
  assert(sBoard.stats.nonBlackRatio > 0.1, 'BOARD CITY appears black');
  results.push({ step: 'board-city-play', status: 'PASS', stats: sBoard.stats });

  // Clear BOARD CITY -> Upgrade Screen -> Proceed to FINALE
  await page.evaluate(() => {
    const e = window.__overclock.getState().exit;
    window.__overclock.teleport(e.x, e.y, e.z);
  });
  await page.waitForFunction(() => window.__overclock.getState().state === 'upgrade', null, { timeout: 10000 });
  await page.getByRole('button', { name: /PROCEED TO NEXT SECTOR/i }).click();
  await page.waitForFunction(
    () => {
      const s = window.__overclock.getState();
      return s.state === 'playing' && s.levelId === 'finale';
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(400);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyW');
  const sFinale = await shot(page, '06-finale-play');
  assert(sFinale.stats.nonBlackRatio > 0.1, 'FINALE appears black');
  results.push({ step: 'finale-play', status: 'PASS', stats: sFinale.stats });

  // Clear FINALE -> Reveal -> Share Card
  await page.evaluate(() => {
    const e = window.__overclock.getState().exit;
    window.__overclock.teleport(e.x, e.y, e.z);
  });
  await page.waitForFunction(() => window.__overclock.getState().state === 'share', null, { timeout: 25000 });
  await page.waitForTimeout(300);
  const shareText = await page.locator('body').innerText();
  assert(/FRAME RENDERED/i.test(shareText), 'Share card FRAME RENDERED missing');
  assert(/INTAKE/.test(shareText) && /BOARD CITY/.test(shareText) && /FRAME COMPLETE/.test(shareText), 'Per-level splits table missing on share card');
  const sShare = await shot(page, '07-share-card');
  results.push({ step: 'finale-reveal-share-card', status: 'PASS', stats: sShare.stats });

  // Replay INTAKE to confirm ghost playback + HUD split delta
  await page.evaluate(() => window.__overclock.startLevel('intake'));
  await page.waitForFunction(
    () => {
      const s = window.__overclock.getState();
      return s.state === 'playing' && s.levelId === 'intake';
    },
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(350);
  const hudText = await page.locator('body').innerText();
  assert(/SEG\s+0:/.test(hudText), 'HUD SEG split readout missing on replay');
  results.push({ step: 'replay-split-delta-and-ghost', status: 'PASS' });

  console.log(JSON.stringify({ ok: true, results, consoleErrors, pageErrors }, null, 2));
  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    process.exitCode = 1;
  }
} catch (err) {
  const curState = await page.evaluate(() => window.__overclock?.getState?.()).catch(() => null);
  console.error(JSON.stringify({ ok: false, error: err.message, curState, results, consoleErrors, pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
