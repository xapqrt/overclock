// node batch.mjs <outdir> <waitMs> <url1> [url2 ...]   (urls may be "name=url")
import fs from 'node:fs';
const [outdir, wait, ...urls] = process.argv.slice(2);
fs.mkdirSync(outdir, { recursive: true });
const W = 'http://127.0.0.1:4444';
async function req(m, p, body) {
  const r = await fetch(W + p, { method: m, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (j.value && j.value.error) throw new Error(JSON.stringify(j.value)); return j.value;
}
const s = await req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
const id = s.sessionId;
const ex = (script) => req('POST', `/session/${id}/execute/sync`, { script, args: [] });
try {
  await req('POST', `/session/${id}/window/rect`, { width: 1280, height: 800, x: 0, y: 0 }).catch(() => {});
  for (const u of urls) {
    const [name, url] = u.includes('=http') ? [u.slice(0, u.indexOf('=http')), u.slice(u.indexOf('=http') + 1)] : [String(urls.indexOf(u)), u];
    const [base, js] = url.split('##');
    await req('POST', `/session/${id}/url`, { url: base });
    await new Promise((r) => setTimeout(r, +wait));
    if (js) { try { const v = await ex(decodeURIComponent(js)); console.log(name, 'js->', JSON.stringify(v)?.slice(0, 600)); } catch (e) { console.log(name, 'js err', String(e).slice(0, 300)); } await new Promise((r) => setTimeout(r, 4000)); }
    const logs = await ex('return (window.__logs||[]).filter(l=>!/^(info|log)/.test(l)).slice(-15)').catch(() => []);
    if (logs?.length) console.log(name, 'logs:\n  ' + logs.join('\n  '));
    const png = await req('GET', `/session/${id}/screenshot`);
    fs.writeFileSync(`${outdir}/${name}.png`, Buffer.from(png, 'base64')); console.log('saved', name);
  }
} finally { await req('DELETE', `/session/${id}`).catch(() => {}); }
