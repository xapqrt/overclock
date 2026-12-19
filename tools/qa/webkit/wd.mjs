// Minimal WebDriver client for WebKitWebDriver. node wd.mjs <url> <out.png> [waitMs] [jsBeforeShot]
import fs from 'node:fs';
const [url, out, wait = '8000', js = ''] = process.argv.slice(2);
const W = 'http://127.0.0.1:4444';
async function req(m, p, body) {
  const r = await fetch(W + p, { method: m, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (j.value && j.value.error) throw new Error(JSON.stringify(j.value)); return j.value;
}
const s = await req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
const id = s.sessionId;
try {
  await req('POST', `/session/${id}/window/rect`, { width: 1280, height: 720, x: 0, y: 0 }).catch(() => {});
  await req('POST', `/session/${id}/url`, { url });
  await new Promise((r) => setTimeout(r, +wait));
  if (js) { const v = await req('POST', `/session/${id}/execute/async`, { script: js, args: [] }); console.log('js:', JSON.stringify(v).slice(0, 2000)); }
  const logs = await req('POST', `/session/${id}/execute/sync`, { script: 'return (window.__logs||[]).slice(-40)', args: [] }).catch(() => []);
  if (logs?.length) console.log('logs:\n' + logs.join('\n'));
  const png = await req('GET', `/session/${id}/screenshot`);
  fs.writeFileSync(out, Buffer.from(png, 'base64')); console.log('saved', out);
} finally { await req('DELETE', `/session/${id}`).catch(() => {}); }
