# WebKit screenshot harness (Linux, no GPU needed)

Renders the game in WebKitGTK's MiniBrowser on Xvfb with Mesa llvmpipe. No WebGPU there, so the
game takes its **WebGL2 / low quality** path. Use it for same-camera before/after frames and
smoke tests, not for performance (software rendering runs at a few fps).

```bash
sudo apt-get install -y webkit2gtk-driver xvfb libgl1-mesa-dri   # Ubuntu 24.04
Xvfb :99 -screen 0 1920x1080x24 &
DISPLAY=:99 WebKitWebDriver --port=4444 &
tools/qa/webkit/serve.sh                     # build, copy dist to /tmp/qadist with a console hook
(cd /tmp/qadist && python3 -m http.server 4180 --bind 127.0.0.1 &)
node tools/qa/webkit/scenario.mjs tools/qa/webkit/base.json /tmp/shots   # 8 named screens
python3 tools/qa/webkit/sheet.py /tmp/shots /tmp/sheet.png                # contact sheet (Pillow)
```

`base.json` / `end.json` drive the `window.__overclock` debug API (startLevel, teleport, setHeat,
pause). Capture-mode shots: `batch.mjs <outdir> <waitMs> name=http://127.0.0.1:4180/?capture=1&level=board&shot=board-trace-dolly`.
Waits are long because the game clock runs slowly under software rendering.
