# Brief for every agent on OVERCLOCK

**What:** a first-person 3D platformer for a contest that closes Dec 25 2026. The judge (founder of a GPU-cloud company, ex-pro LoL player) wants "stunning + realistic graphics" — the bar is AAA. Entry = playable link + demo video.

**Fiction:** you are a bug-sized repair drone inside a GPU that's rendering a frame for an AI agent. Reach the core before it overheats. Zones: INTAKE (fan + heatsink) → BOARD CITY (circuit board at bug scale that reads as a neon cyberpunk city at night) → FRAME COMPLETE (climb the die; reveal the finished frame).

**Look:** macro photography of real PC hardware. Brushed aluminium, copper, gold, solder, black/green PCB, emissive traces, shallow DoF, bloom, film grain. Realism comes from materials, lighting and camera, not heavy models.

**Stack:** /Users/xapqrt/overclock — Vite 8, three 0.187.0 (`three/webgpu`, TSL from `three/tsl`, addons from `three/addons/...`), @dimforge/rapier3d-compat 0.21.0. Plain JS ES modules + JSDoc. Run `npm run dev` / `npx vite build`.

**Hard limits:** 60 fps on an M4 MacBook Air (fanless, 16 GB) in Chrome + Safari. Total download < ~30 MB. Free/open-source/CC0 only, credited in CREDITS.md (append, don't rewrite others' lines). No copyrighted or trademarked content (no NVIDIA/AMD logos or names).

**Rules for agents:**
- Do NOT start subagents. Do NOT git commit, push, deploy, or publish anything.
- Edit ONLY files listed for your role in OWNERSHIP.md. Several agents are editing this repo at the same time.
- Do not run `npm install` in the repo root or edit package.json. (QA agent: use your own tools/qa/package.json.)
- If you start a dev server, use the port given in your task, and stop it when done.
- Before finishing: `cd /Users/xapqrt/overclock && npx vite build` must pass.
- Final report: files changed, what you verified (and how) vs. did not, needed contract changes or deps, known issues. If something's unclear, make a sensible choice and say so.
