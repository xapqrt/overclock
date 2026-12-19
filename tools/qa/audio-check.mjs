import { chromium } from 'playwright';

const URL = process.env.OVERCLOCK_AUDIO_URL || 'http://127.0.0.1:5207/src/audio/test.html';
const ZONES = ['intake', 'board', 'finale'];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const errors = [];

page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`page: ${error.message}`));

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('#offline-readout', { state: 'attached', timeout: 10000 });

const results = [];
for (const zone of ZONES) {
  await page.locator(`[data-zone="${zone}"]`).click();
  await page.locator('#btn-offline').click();
  await page.waitForFunction(
    (zoneId) => {
      const text = document.querySelector('#offline-readout')?.textContent || '';
      return text.includes(`OFFLINE ${zoneId}:`) && /peak .* dBFS/.test(text);
    },
    zone,
    { timeout: 30000 }
  );

  const text = (await page.locator('#offline-readout').textContent()).trim();
  const match = text.match(/OFFLINE (\w+): peak ([+-]?(?:\d+\.?\d*|Infinity|-Infinity)) dBFS · rms ([+-]?(?:\d+\.?\d*|Infinity|-Infinity)) dBFS/);
  if (!match) {
    results.push({ zone, text, peakDb: NaN, rmsDb: NaN, nan: true, silent: true, clipping: false });
    continue;
  }

  const peakDb = Number(match[2]);
  const rmsDb = Number(match[3]);
  results.push({
    zone,
    text,
    peakDb,
    rmsDb,
    nan: !Number.isFinite(peakDb) || !Number.isFinite(rmsDb),
    silent: Number.isFinite(rmsDb) && rmsDb < -60,
    clipping: Number.isFinite(peakDb) && peakDb > 0,
  });
}

console.log('Audio offline render check');
for (const result of results) {
  const peak = Number.isFinite(result.peakDb) ? `${result.peakDb.toFixed(1)} dBFS` : 'NaN';
  const rms = Number.isFinite(result.rmsDb) ? `${result.rmsDb.toFixed(1)} dBFS` : 'NaN';
  const flags = [
    result.nan ? 'NaN' : null,
    result.silent ? 'SILENT (<-60 dBFS)' : null,
    result.clipping ? 'CLIPPING (>0 dBFS)' : null,
  ].filter(Boolean);
  console.log(`${result.zone}: peak ${peak} · RMS ${rms}${flags.length ? ` · ${flags.join(', ')}` : ''}`);
}

console.log(`Console/page errors: ${errors.length ? errors.join(' | ') : 'NONE'}`);
await browser.close();

const failed = results.some((result) => result.nan || result.silent || result.clipping) || errors.length > 0;
if (failed) process.exit(1);
