// Narrator QA: drive src/ui/narrator-test.html with Playwright and save shots.
// node tools/shots/narrator/shoot.mjs [url]
import { createRequire } from 'node:module';

const require = createRequire('/Users/xapqrt/overclock/tools/qa/package.json');
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:5209/src/ui/narrator-test.html';
const OUT = '/Users/xapqrt/overclock/tools/shots/narrator';
const results = [];
const check = (name, pass, detail) => {
  results.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? ` (${detail})` : ''}`);
};

const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
p.on('pageerror', (e) => errs.push(String(e)));

const lineCount = () => p.locator('.oc-narrator-line').count();
const caretCount = () => p.locator('.oc-narrator-caret').count();
const newestText = () =>
  p.evaluate(() => {
    const els = document.querySelectorAll('.oc-narrator-line');
    return els.length ? els[els.length - 1].textContent : '';
  });
const shot = (name) => p.screenshot({ path: `${OUT}/${name}` });

await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(700);

// 1. idle: no lines, panel hidden
check('idle has no lines', (await lineCount()) === 0, await lineCount());
check('idle panel hidden', !(await p.locator('.oc-narrator').evaluate((el) => el.classList.contains('on'))));
await shot('01-idle.png');

// 2. typing with caret
await p.click('[data-key="level-start-intake"]');
await p.waitForTimeout(450);
const mid = await caretCount();
check('caret visible while typing', mid === 1, mid);
await shot('02-typing.png');

// 3. line completes, caret gone
await p.waitForTimeout(2600);
check('line finished, caret gone', (await caretCount()) === 0 && (await lineCount()) === 1);
await shot('03-line-done.png');

// 4. three critical lines back to back (bypass the 6 s cooldown)
await p.click('[data-key="three-critical"]');
await p.waitForTimeout(4700);
const three = await lineCount();
check('3 visible lines after 3 criticals', three === 3, three);
await shot('04-three-critical.png');

// 5. voice toggle (V key path)
await p.click('[data-key="voice"]');
await p.waitForTimeout(500);
const voiceText = await newestText();
check('voice status line', voiceText.includes('VOICE OUTPUT ON'), JSON.stringify(voiceText));
check('voice readout ON', (await p.evaluate(() => window.__narratorTest.getVoice())) === 'ON');
await shot('05-voice-on.png');

// 6. cooldown: 12 token events in 1.4 s must yield exactly one new line
await p.evaluate(() => window.__narratorTest.restart());
await p.waitForTimeout(200);
await p.click('[data-key="token-burst"]');
await p.waitForTimeout(1900);
const burstLines = await lineCount();
check('cooldown absorbed 11 of 12 token events', burstLines === 1, burstLines);
await shot('06-cooldown-burst.png');

// 7. after the 6 s cooldown the log resumes
await p.waitForTimeout(6400);
await p.click('[data-key="token-10"]');
await p.waitForTimeout(2400);
const resumed = await lineCount();
check('log resumes after cooldown', resumed === 2, resumed);
await shot('07-cooldown-resume.png');

// 8. finale arc: sincere lines
await p.evaluate(() => window.__narratorTest.restart());
await p.waitForTimeout(200);
await p.click('[data-key="level-start-finale"]');
await p.waitForTimeout(2400);
await p.click('[data-key="reveal"]');
await p.waitForTimeout(2600);
check('finale + reveal shown', (await lineCount()) === 2, await lineCount());
await shot('08-finale-reveal.png');

// 9. story bank table
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await p.waitForTimeout(300);
await shot('09-story-banks.png');

const summary = await p.locator('#banks-summary').textContent();
check('all banks 3-6 variants', /out of range: 0/.test(summary || ''), summary || '');

console.log(results.join('\n'));
console.log(errs.length ? `CONSOLE ERRORS:\n${errs.join('\n')}` : 'no console errors');
await b.close();
process.exit(results.some((r) => r.startsWith('FAIL')) || errs.length ? 1 : 0);
