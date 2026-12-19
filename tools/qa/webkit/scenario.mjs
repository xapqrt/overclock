// node scenario.mjs <scenario.json> <outdir>   scenario: {url, wait, steps:[{js?, wait?, shot?}]}
import fs from 'node:fs';
const [sf, outdir] = process.argv.slice(2);
const sc = JSON.parse(fs.readFileSync(sf, 'utf8'));
fs.mkdirSync(outdir, { recursive: true });
const W = 'http://127.0.0.1:4444';
async function req(m, p, body) {
  const r = await fetch(W + p, { method: m, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (j.value && j.value.error) throw new Error(JSON.stringify(j.value).slice(0, 400)); return j.value;
}
const s = await req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
const id = s.sessionId;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await req('POST', `/session/${id}/window/rect`, { width: sc.w || 1280, height: sc.h || 800, x: 0, y: 0 }).catch(() => {});
  await req('POST', `/session/${id}/url`, { url: sc.url });
  await sleep(sc.wait || 12000);
  for (const st of sc.steps) {
    if (st.url) {
      await req('POST', `/session/${id}/url`, { url: st.url });
      await sleep(st.loadWait || sc.wait || 12000);
    }
    if (st.js) {
      try { const v = await req('POST', `/session/${id}/execute/async`, { script: `const done=arguments[arguments.length-1];(async()=>{${st.js}})().then(v=>done(v===undefined?null:v),e=>done('ERR '+(e&&e.stack||e)))`, args: [] }); if (v !== null) console.log(st.shot || 'step', '->', JSON.stringify(v).slice(0, 800)); }
      catch (e) { console.log('js fail', String(e).slice(0, 300)); }
    }
    if (st.keys) {
      // [["down","w"],["pause",800],["up","w"]] -> WebDriver key actions (real keydown/keyup events)
      const map = { space: '\uE00D', shift: '\uE008', esc: '\uE00C' };
      const actions = st.keys.map(([type, v]) => (type === 'pause' ? { type: 'pause', duration: v } : { type: type === 'down' ? 'keyDown' : 'keyUp', value: map[v] || v }));
      await req('POST', `/session/${id}/actions`, { actions: [{ type: 'key', id: 'kb', actions }] }).catch((e) => console.log('keys fail', String(e).slice(0, 200)));
    }
    await sleep(st.wait ?? 1500);
    if (st.shot) {
      const png = await req('GET', `/session/${id}/screenshot`);
      fs.writeFileSync(`${outdir}/${st.shot}.png`, Buffer.from(png, 'base64')); console.log('saved', st.shot);
    }
  }
  const logs = await req('POST', `/session/${id}/execute/sync`, { script: 'return (window.__logs||[]).filter(l=>!/^(info|log)/.test(l)).slice(-25)', args: [] }).catch(() => []);
  if (logs?.length) console.log('logs:\n  ' + logs.join('\n  '));
} finally { await req('DELETE', `/session/${id}`).catch(() => {}); }
