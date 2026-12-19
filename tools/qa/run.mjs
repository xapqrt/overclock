import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QA_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(QA_DIR, 'out');
const URL = process.env.OVERCLOCK_URL || 'http://127.0.0.1:5186';
const LEVELS = [
  { id: 'intake', title: 'INTAKE', row: 'INTAKE' },
  { id: 'board', title: 'BOARD CITY', row: 'BOARD CITY' },
  { id: 'finale', title: 'FRAME COMPLETE', row: 'FRAME COMPLETE' },
];

await fs.mkdir(OUT_DIR, { recursive: true });

const browserArgs = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan,WebGPU',
  '--use-angle=metal',
  '--enable-webgl',
];

async function safeText(locator) {
  return (await locator.textContent().catch(() => null))?.trim() || '';
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function pngStats(buffer) {
  const png = PNG.sync.read(buffer);
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  let nonBlack = 0;
  const pixels = png.data;
  for (let i = 0; i < pixels.length; i += 16) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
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

async function screenshot(page, name) {
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled' });
  const buffer = await fs.readFile(file);
  const stats = await pngStats(buffer);
  return { file, stats };
}

async function measureFps(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const samples = [];
    let last = performance.now();
    const started = last;
    function frame(now) {
      const dt = now - last;
      last = now;
      if (dt > 0 && dt < 250) samples.push(1000 / dt);
      if (now - started >= 5000) {
        const sorted = [...samples].sort((a, b) => a - b);
        const avg = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
        const low = sorted[Math.floor(sorted.length * 0.05)] || 0;
        resolve({ avg: Number(avg.toFixed(1)), median: Number((sorted[Math.floor(sorted.length / 2)] || 0).toFixed(1)), p5: Number(low.toFixed(1)), samples: samples.length });
      } else {
        requestAnimationFrame(frame);
      }
    }
    requestAnimationFrame(frame);
  }));
}

async function waitForCanvas(page) {
  await page.waitForSelector('canvas#c', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1200);
}

async function openTitle(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitForCanvas(page);
  await page.waitForTimeout(3500);
}

async function launch(mode) {
  const browser = await chromium.launch({
    headless: mode === 'headless',
    args: browserArgs,
    viewport: { width: 1440, height: 900 },
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleIssues = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      consoleIssues.push({ type, text: msg.text() });
    }
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { browser, page, consoleIssues, pageErrors };
}

async function enterLevel(page, level) {
  await page.getByRole('button', { name: /LEVEL SELECT/i }).click();
  await page.waitForTimeout(250);
  const row = page.locator('.oc-menu-item').filter({ hasText: level.row }).first();
  await row.click();
  await waitForCanvas(page);
  await page.waitForTimeout(1800);
}

async function fromTitleToLevel(page, level) {
  await enterLevel(page, level);
}

async function pauseGame(page) {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  return page.getByText('PAUSED', { exact: true }).isVisible().catch(() => false);
}

async function restartConfirm(page) {
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(700);
  const stillPlaying = await page.locator('.oc-menu-layer').evaluate((el) => !el.classList.contains('open')).catch(() => true);
  const canvasVisible = await page.locator('canvas#c').isVisible().catch(() => false);
  return { pass: stillPlaying && canvasVisible, stillPlaying, canvasVisible };
}

async function tryMode(mode) {
  const { browser, page, consoleIssues, pageErrors } = await launch(mode);
  const rows = [];
  let titleScreen = null;
  let pointerLock = null;
  let pageErrorsStart = 0;
  try {
    await openTitle(page);
    const bodyText = await page.locator('body').innerText();
    titleScreen = await screenshot(page, '01-title');
    const menuTextPass = /START RUN/i.test(bodyText) && /LEVEL SELECT/i.test(bodyText);

    rows.push({
      name: 'title',
      status: menuTextPass ? 'PASS' : 'FAIL',
      detail: menuTextPass ? 'START RUN and LEVEL SELECT found' : 'Required menu text missing',
      screenshot: '01-title.png',
      stats: titleScreen.stats,
    });

    if (!menuTextPass) return { browser, page, rows, consoleIssues, pageErrors, pointerLock, mode, titleScreen };

    const debugApi = await page.evaluate(() => typeof window.__overclock);
    pointerLock = await page.evaluate(() => ({
      locked: Boolean(document.pointerLockElement),
      debugApi: typeof window.__overclock,
    }));

    for (let i = 0; i < LEVELS.length; i++) {
      const level = LEVELS[i];
      try {
        if (i === 0) {
          await fromTitleToLevel(page, level);
        } else {
          await openTitle(page);
          await fromTitleToLevel(page, level);
        }

        const pointerAtSpawn = await page.evaluate(() => Boolean(document.pointerLockElement));
        if (!pointerAtSpawn) {
          await page.locator('canvas#c').click({ position: { x: 720, y: 450 } }).catch(() => {});
          await page.waitForTimeout(300);
        }
        pointerLock = await page.evaluate(() => ({
          locked: Boolean(document.pointerLockElement),
          debugApi: typeof window.__overclock,
        }));

        const spawn = await screenshot(page, `${i + 2}-${level.id}-spawn`);
        const fps = await measureFps(page);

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
        await page.waitForTimeout(900);

        const after = await screenshot(page, `${i + 2}-${level.id}-after-input`);
        const respawn = await restartConfirm(page);
        const paused = await pauseGame(page);
        const pauseShot = await screenshot(page, `${i + 2}-${level.id}-pause`);

        const blankSpawn = spawn.stats.mean < 8 || spawn.stats.stddev < 2 || spawn.stats.nonBlackRatio < 0.02;
        const blankAfter = after.stats.mean < 8 || after.stats.stddev < 2 || after.stats.nonBlackRatio < 0.02;
        const pass = !blankSpawn && !blankAfter && respawn.pass && paused;
        rows.push({
          name: level.title,
          status: pass ? 'PASS' : 'FAIL',
          detail: [
            blankSpawn ? 'spawn image appears blank/black' : 'spawn rendered',
            blankAfter ? 'after-input image appears blank/black' : 'after-input rendered',
            `respawn ${respawn.pass ? 'confirmed' : 'failed'}`,
            `pause ${paused ? 'visible' : 'not visible'}`,
            `pointer lock ${pointerLock.locked ? 'active' : 'inactive'}`,
          ].join('; '),
          screenshot: `${i + 2}-${level.id}-spawn.png`,
          afterScreenshot: `${i + 2}-${level.id}-after-input.png`,
          pauseScreenshot: `${i + 2}-${level.id}-pause.png`,
          fps,
          stats: spawn.stats,
        });
      } catch (error) {
        rows.push({
          name: level.title,
          status: 'FAIL',
          detail: `Harness error: ${error.message}`,
          screenshot: null,
          fps: null,
        });
      }
    }

    return { browser, page, rows, consoleIssues, pageErrors, pointerLock, mode, titleScreen, debugApi };
  } finally {
    // Browser remains open only until caller closes it.
  }
}

async function writeReport(result) {
  const passCount = result.rows.filter((row) => row.status === 'PASS').length;
  const failCount = result.rows.length - passCount;
  const consoleErrors = result.consoleIssues.filter((issue) => issue.type === 'error');
  const consoleWarnings = result.consoleIssues.filter((issue) => issue.type === 'warning');
  const errors = [...consoleErrors.map((issue) => `console: ${issue.text}`), ...result.pageErrors.map((issue) => `page: ${issue}`)];
  const globalPass = failCount === 0 && errors.length === 0;

  const levelRows = result.rows.map((row) => {
    const fps = row.fps ? `${row.fps.avg} avg / ${row.fps.median} median / ${row.fps.p5} p5` : '--';
    const links = row.screenshot ? `[${row.screenshot}](${path.join(OUT_DIR, row.screenshot)})` : '--';
    return `| ${row.name} | ${row.status} | ${fps} | ${links} | ${row.detail} |`;
  }).join('\n');

  const screenshotLinks = [
    '[01-title.png](out/01-title.png)',
    ...LEVELS.flatMap((level, i) => {
      const n = i + 2;
      return [
        `[${n}-${level.id}-spawn.png](out/${n}-${level.id}-spawn.png)`,
        `[${n}-${level.id}-after-input.png](out/${n}-${level.id}-after-input.png)`,
        `[${n}-${level.id}-pause.png](out/${n}-${level.id}-pause.png)`,
      ];
    }),
  ];

  let hookNote = '';
  if (!result.pointerLock?.locked) {
    hookNote = `Pointer lock was inactive in ${result.mode} mode. Mouse-turn input therefore could not be validated through the real pointer-lock path. Add \`window.__overclock\` with a debug API exposing movement or camera state (for example \`teleport(), setYaw(), getState()\`) so automated gameplay can validate input and respawn deterministically.`;
  } else {
    hookNote = 'Pointer lock was active; real mouse movement was available.';
  }

  const report = `# OVERCLOCK QA First Report

- Overall: **${globalPass ? 'PASS' : 'FAIL'}**
- Browser mode: **${result.mode}**
- Viewport: **1440x900**
- WebGPU flags: \`--enable-unsafe-webgpu --enable-features=Vulkan,WebGPU --use-angle=metal\`
- Title/level checks: **${passCount}/${result.rows.length} passing**
- Console errors: **${consoleErrors.length}**
- Console warnings: **${consoleWarnings.length}**
- Page errors: **${result.pageErrors.length}**

## Pass/Fail

| Check | Status | FPS (avg / median / p5) | Screenshot | Detail |
|---|---|---|---|---|
${levelRows}

## Console and page output

${errors.length ? errors.map((error) => `- \`${error.replace(/`/g, "'")}\``).join('\n') : '- No console errors or page errors.'}

Console warnings:
${consoleWarnings.length ? consoleWarnings.map((issue) => `- \`${issue.text.replace(/`/g, "'")}\``).join('\n') : '- None.'}

## Browser and pointer input

- Debug API detected: **${result.debugApi || result.pointerLock?.debugApi || 'undefined'}**
- ${hookNote}

## Screenshot index

${screenshotLinks.map((link) => `- ${link}`).join('\n')}
`;
  await fs.writeFile(path.join(OUT_DIR, 'report.md'), report, 'utf8');
  return report;
}

let result;
for (const mode of ['headless', 'headed']) {
  const attempt = await tryMode(mode);
  result = attempt;
  await attempt.browser.close();

  const blankLevel = attempt.rows.some((row) => row.stats && (row.stats.mean < 8 || row.stats.stddev < 2 || row.stats.nonBlackRatio < 0.02));
  const renderErrors = attempt.pageErrors.length > 0 || attempt.consoleIssues.some((issue) => issue.type === 'error');
  if (!blankLevel && !renderErrors) break;
  if (mode === 'headed') break;
}

const report = await writeReport(result);
console.log(report);

if (result.pageErrors.length || result.consoleIssues.some((issue) => issue.type === 'error') ||
    result.rows.some((row) => row.status === 'FAIL')) {
  process.exitCode = 1;
}
