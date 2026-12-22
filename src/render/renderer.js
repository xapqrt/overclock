/**
 * OVERCLOCK — WebGPU + TSL RenderPipeline ("macro product photo" look).
 *
 *   scene pass (MRT: beauty, emissive, packed view normals, velocity)   ← every attachment NaN/Inf-sanitised
 *   → GTAO (high) applied to the non-emissive part of the beauty
 *   → + selective bloom from the emissive buffer only (true light sources)
 *   → TRAA (high) / FXAA after tone mapping (low)
 *   → macro DoF with GPU auto-focus (centre depth readback, smoothed) — bright LEDs become bokeh discs
 *   → heat shimmer / throttle tear / edge chromatic aberration / dash radial blur
 *   → split-tone grade (teal shadows, warm highlights) → vignette → ACES → fine grain
 *   Dynamic resolution keeps ~60 fps. F3 toggles a frame-time overlay.
 *
 * Why the guards: the scene pass renders into RGBA16F. A GGX highlight on a near-mirror metal under a strong
 * point light easily exceeds 65504 → stored as +Inf. Bloom mips and DoF gathers then average that Inf with its
 * neighbours and mix(x, Inf, 0) = NaN, so one pixel blanks the whole frame (and poisons TRAA history forever).
 * We bit-test every MRT output for NaN/Inf and clamp to a finite HDR range before it is written.
 *
 * Edge chromatic aberration pattern adapted in part from ektogamat/threejs-conference (MIT).
 */
import * as THREE from 'three/webgpu';
import {
  pass,
  mrt,
  output,
  emissive,
  normalView,
  velocity,
  vec2,
  vec3,
  vec4,
  float,
  uint,
  uniform,
  uv,
  time,
  sin,
  cos,
  floor,
  fract,
  dot,
  length,
  smoothstep,
  mix,
  step,
  clamp,
  max,
  select,
  rand,
  texture,
  sample,
  floatBitsToUint,
  packNormalToRGB,
  unpackRGBToNormal,
  perspectiveDepthToViewZ,
  renderOutput,
  convertToTexture,
  Fn,
  If,
  densityFogFactor,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { ZONE_LOOKS, buildStudioScene } from './zoneLook.js';

const MAX_HDR = 30000.0; // below half-float max (65504) with headroom for additive blending
const BOKEH_PX_AT_1080 = 5.5; // full-CoC disc radius in pixels at 1080p for aperture 1
const NO_GUARD = typeof location !== 'undefined' && /[?&]noguard\b/.test(location.search); // repro switch for tests

/**
 * Probe the WebGPU adapter once: raise the MRT byte limit when available, and detect software adapters.
 * SwiftShader's WebGPU (what headless Chromium falls back to without a real GPU) cannot present to a canvas:
 * every frame fails with "Invalid Texture ... CreateView" and the canvas stays black even for a plain
 * renderer.render(). Its WebGL2 path works, so we force the WebGL2 backend there. `?webgl` forces it too.
 */
async function probeWebGPU() {
  const forceByUrl = typeof location !== 'undefined' && /[?&]webgl\b/.test(location.search);
  if (forceByUrl) return { requiredLimits: {}, forceWebGL: true, reason: 'url' };
  if (typeof navigator === 'undefined' || !navigator.gpu) return { requiredLimits: {}, forceWebGL: false };
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return { requiredLimits: {}, forceWebGL: false };
    const info = adapter.info || {};
    const desc = `${info.vendor || ''} ${info.architecture || ''} ${info.description || ''}`.toLowerCase();
    if (info.isFallbackAdapter || adapter.isFallbackAdapter || desc.includes('swiftshader')) {
      return { requiredLimits: {}, forceWebGL: true, reason: `software adapter (${desc.trim()})` };
    }
    const supported = adapter.limits?.maxColorAttachmentBytesPerSample ?? 32;
    const requiredLimits = supported > 32 ? { maxColorAttachmentBytesPerSample: Math.min(64, supported) } : {};
    return { requiredLimits, forceWebGL: false };
  } catch {
    return { requiredLimits: {}, forceWebGL: false };
  }
}

// ---------- NaN / Inf guards (bit tests: compilers may assume x == x, but not bit patterns) ----------
const EXP_MASK = 0x7f800000;
const isNonFinite = (x) => floatBitsToUint(x).bitAnd(uint(EXP_MASK)).equal(uint(EXP_MASK));
/** finite, non-negative, clamped HDR colour */
const safeRGB = (c) =>
  NO_GUARD ? c : select(isNonFinite(c.x).or(isNonFinite(c.y)).or(isNonFinite(c.z)), vec3(0), clamp(c, 0.0, MAX_HDR));
const safeScalar = (x, lo, hi, fallback) => (NO_GUARD ? x : select(isNonFinite(x), float(fallback), clamp(x, lo, hi)));
const finiteOr = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/**
 * Create the WebGPU/TSL renderer and post-processing pipeline.
 * @param {HTMLCanvasElement} canvas
 */
export async function createRenderer(canvas) {
  const gpuProbe = await probeWebGPU();
  if (gpuProbe.forceWebGL) console.info('[renderer] forcing WebGL2 backend:', gpuProbe.reason);

  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    requiredLimits: gpuProbe.requiredLimits,
    forceWebGL: gpuProbe.forceWebGL,
  });

  const maxDprCap = Math.min(window.devicePixelRatio || 1, 1.5);
  let currentDpr = maxDprCap;
  renderer.setPixelRatio(currentDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  await renderer.init();

  const isWebGL = Boolean(renderer.backend?.isWebGLBackend);
  console.info('[renderer] backend:', isWebGL ? 'WebGL2' : 'WebGPU', NO_GUARD ? '(NaN guards OFF)' : '');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04070d);

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 360);

  // ---------- studio IBL (procedural softboxes, one PMREM per zone, cached) ----------
  const envCache = new Map();
  const pmrem = new THREE.PMREMGenerator(renderer);
  function getZoneEnv(zoneId, envDesc) {
    if (envCache.has(zoneId)) return envCache.get(zoneId);
    let tex = null;
    try {
      const studio = buildStudioScene(envDesc);
      tex = pmrem.fromScene(studio.scene, 0.035, 0.1, 60).texture;
      studio.dispose();
    } catch (err) {
      console.warn('[renderer] studio env failed:', err);
    }
    envCache.set(zoneId, tex);
    return tex;
  }

  // ---------- uniforms ----------
  const uHeat = uniform(0.0);
  const uThrottle = uniform(0.0);
  const uDash = uniform(0.0);
  const uWarmTint = uniform(new THREE.Vector3(1, 1, 1));
  const uGrain = uniform(0.014);
  const uVignette = uniform(0.24);
  const uWhiteFlood = uniform(0.0);
  const uFogD = uniform(0.0); // round W: the scene's exp2 fog density, so the emissive target fades with the haze too
  const uReduceFlash = uniform(0.0); // settings → REDUCE FLASHING: no throttle tear/scanline strobe
  let floodLimit = 0.85; // full white (1.0) clipped the whole frame; 0.85 keeps shape. 0.3 with reduce flashing
  const uShadowTint = uniform(new THREE.Vector3(0.95, 1.0, 1.03));
  const uHighTint = uniform(new THREE.Vector3(1.03, 1.0, 0.96));
  const uSaturation = uniform(1.02);
  const uChroma = uniform(0.0);

  const uDofFocus = uniform(2.0);
  const uDofRange = uniform(7.0);
  const uDofBokeh = uniform(BOKEH_PX_AT_1080);

  const uNear = uniform(camera.near);
  const uFar = uniform(camera.far);

  // ---------- lens / look state (CPU side) ----------
  const lens = {
    auto: true,
    focus: 12.0, // smoothed focus distance (m) — crisp opening frame from frame 1
    target: 12.0,
    manualFocus: 12.0,
    manualRange: 28.0,
    aperture: 1.0, // zone default
    manualAperture: 1.0,
  };
  const bloomState = { strength: 0.55, radius: 0.35, threshold: 0.85 };
  const lookState = { exposure: 1.0, envIntensity: 0.85, zoneId: 'board' };

  let qualityMode = isWebGL ? 'low' : 'high';
  /** @type {Record<string, any>} */
  const graphs = {};
  let useDirectFallback = false;
  let highBroken = false;
  let gpuErrorCount = 0;

  /** Build one pipeline (lazily, per quality). Two separate RenderPipelines so TRAA's jitter never leaks into 'low'. */
  function buildGraph(high) {
    const pipeline = new THREE.RenderPipeline(renderer);
    pipeline.outputColorTransform = false;

    const scenePass = pass(scene, camera);
    const safeOut = vec4(safeRGB(output.rgb), output.a);
    // round W: the beauty is fogged per material, but the emissive target was not, so every LED bloomed at full
    // strength through the haze. Fogging it the same way keeps HIGH's AO composite exact (beauty minus emissive is then
    // lit*(1-f) + fog*f) and stops distant glows from haloing.
    const safeEmissive = vec4(safeRGB(emissive.mul(densityFogFactor(uFogD).oneMinus())).min(vec3(400.0)), output.a);
    const mrtNode = high
      ? mrt({ output: safeOut, emissive: safeEmissive, normal: vec4(packNormalToRGB(normalView), 1.0), velocity })
      : mrt({ output: safeOut, emissive: safeEmissive });
    mrtNode.setBlendMode('emissive', new THREE.BlendMode(THREE.NormalBlending));
    scenePass.setMRT(mrtNode);
    if (high) scenePass.getTexture('normal').type = THREE.UnsignedByteType;

    const sceneColor = scenePass.getTextureNode('output');
    const sceneEmissive = scenePass.getTextureNode('emissive');
    const sceneDepth = scenePass.getTextureNode('depth');
    const sceneViewZ = scenePass.getViewZNode();

    // --- lighting composite ---
    let litRGB = sceneColor.rgb;
    let aoNode = null;
    if (high) {
      const normalTex = scenePass.getTextureNode('normal');
      const sceneNormal = sample((u) => unpackRGBToNormal(normalTex.sample(u).xyz));
      aoNode = ao(sceneDepth, sceneNormal, camera);
      aoNode.resolutionScale = 0.5;
      aoNode.samples.value = 8;
      aoNode.radius.value = 0.4;
      aoNode.scale.value = 1.2;
      aoNode.thickness.value = 1.0;
      aoNode.useTemporalFiltering = false;
      const aoV = safeScalar(aoNode.getTextureNode().r, 0.0, 1.0, 1.0);
      // AO darkens reflected/diffuse light only, never the light sources themselves
      const emis = sceneEmissive.rgb;
      litRGB = max(sceneColor.rgb.sub(emis), vec3(0)).mul(aoV).add(emis);
    }

    // --- selective bloom (emissive buffer only, high threshold → only LEDs/beacons/pickups glow) ---
    const bloomNode = bloom(sceneEmissive, bloomState.strength, bloomState.radius, bloomState.threshold);
    bloomNode.setResolutionScale(high ? 0.5 : 0.38);
    const withBloom = vec4(safeRGB(litRGB.add(bloomNode.rgb)), 1.0);

    // --- temporal AA on high (before DoF so the bokeh is computed from a clean image) ---
    let aaNode = null;
    let beforeDof = withBloom;
    if (high) {
      aaNode = traa(withBloom, sceneDepth, scenePass.getTextureNode('velocity'), camera);
      beforeDof = aaNode;
    }

    // --- macro lens ---
    const dofNode = dof(beforeDof, sceneViewZ, uDofFocus, uDofRange, uDofBokeh);

    // --- screen FX: heat shimmer, throttle tear, edge chromatic aberration, dash radial blur ---
    const fxInput = convertToTexture(dofNode);
    const screenFX = Fn(() => {
      const p = uv();
      const centerDist = length(p.sub(0.5));
      const periphery = smoothstep(0.08, 0.68, centerDist);
      const shimmerAmp = uHeat.mul(uHeat).mul(0.0018).mul(periphery.mul(0.75).add(0.25));
      const waveX = sin(p.y.mul(44.0).sub(time.mul(12.0))).mul(shimmerAmp);
      const waveY = cos(p.x.mul(32.0).add(time.mul(7.0))).mul(shimmerAmp.mul(0.55));

      const tStep = floor(time.mul(16.0));
      const bandY = floor(p.y.mul(36.0));
      const bandHash = fract(sin(dot(vec2(bandY, tStep), vec2(12.9898, 78.233))).mul(43758.5453));
      const tearMask = step(float(1.0).sub(uThrottle.mul(0.16)), bandHash).mul(step(0.05, uThrottle)).mul(float(1.0).sub(uReduceFlash));
      const tearShift = bandHash.sub(0.5).mul(0.025).mul(uThrottle).mul(tearMask);

      const baseUV = clamp(p.add(vec2(waveX.add(tearShift), waveY)), vec2(0.001), vec2(0.999)).toVar();
      const offset = baseUV.sub(0.5);
      // lens fringe: zero in the centre, subtle corners only when hot or throttling
      const edgeMask = smoothstep(0.32, 0.78, centerDist).mul(centerDist);
      const chromaStr = uChroma.add(uHeat.mul(0.35)).add(uThrottle.mul(0.45)).mul(edgeMask);
      const caShift = offset.mul(chromaStr.mul(0.015)).add(vec2(tearMask.mul(0.005).mul(uThrottle), 0.0));

      const col = vec3(
        fxInput.sample(clamp(baseUV.add(caShift), vec2(0.001), vec2(0.999))).r,
        fxInput.sample(baseUV).g,
        fxInput.sample(clamp(baseUV.sub(caShift), vec2(0.001), vec2(0.999))).b
      ).toVar();

      // dash: crisp subtle peripheral speed-lines toward the centre; gameplay stays sharp
      If(uDash.greaterThan(0.002), () => {
        const dir = vec2(0.5).sub(baseUV);
        const amt = uDash.mul(smoothstep(0.22, 0.65, centerDist)).mul(0.028);
        const acc = vec3(0).toVar();
        for (let i = 1; i <= 4; i++) {
          acc.addAssign(fxInput.sample(baseUV.add(dir.mul(amt.mul(i / 4)))).rgb);
        }
        col.assign(mix(col, acc.div(4), clamp(uDash.mul(0.35), 0.0, 0.35)));
      });

      const scanline = sin(p.y.mul(520.0)).mul(0.5).add(0.5);
      const scanDark = float(1.0).sub(scanline.mul(0.18).mul(uThrottle));
      const glitchTint = mix(uWarmTint, vec3(1.22, 0.72, 0.68), tearMask.mul(0.65).mul(uThrottle));
      col.assign(col.mul(glitchTint).mul(scanDark));

      // split-tone grade in linear light: teal shadows, warm highlights, slightly restrained saturation
      const lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      const w = smoothstep(0.0, 1.0, lum.div(lum.add(0.18)));
      const graded = col.mul(mix(uShadowTint, uHighTint, w));
      const gLum = dot(graded, vec3(0.2126, 0.7152, 0.0722));
      col.assign(max(mix(vec3(gLum), graded, uSaturation), vec3(0)));

      // vignette (optical falloff) + finale white-gold flood
      const vigDist = centerDist.mul(1.55);
      const vig = float(1.0).sub(smoothstep(0.45, 1.05, vigDist).mul(uVignette));
      const flooded = mix(col.mul(vig), vec3(1.8, 1.65, 1.35), clamp(uWhiteFlood, 0.0, 1.0));
      return vec4(safeRGB(flooded), 1.0);
    });

    // tone mapping + sRGB, then AA (low) and zero-mean film grain
    let display = renderOutput(screenFX());
    if (!high) display = fxaa(convertToTexture(display));
    const grainFn = Fn(() => {
      const c = display.rgb;
      const n = rand(fract(uv().add(vec2(fract(time.mul(0.1373)), fract(time.mul(0.2711)))))).sub(0.5);
      const l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      return vec4(c.add(n.mul(uGrain).mul(mix(1.0, 0.35, l))), 1.0);
    });
    pipeline.outputNode = grainFn();

    // --- auto-focus probe: 5 taps of the depth buffer around the centre → 1×1 float RT → async readback ---
    const depthTex = texture(scenePass.getTexture('depth'));
    const dAt = (x, y) =>
      safeScalar(perspectiveDepthToViewZ(depthTex.sample(vec2(x, y)).r, uNear, uFar).negate(), 0.05, 400.0, 400.0);
    const focusMat = new THREE.NodeMaterial();
    focusMat.fragmentNode = Fn(() => {
      // harmonic mean, centre-weighted: thin things under the crosshair win over the background
      const inv = float(0.5)
        .div(dAt(0.5, 0.5))
        .add(float(0.125).div(dAt(0.47, 0.5)))
        .add(float(0.125).div(dAt(0.53, 0.5)))
        .add(float(0.125).div(dAt(0.5, 0.46)))
        .add(float(0.125).div(dAt(0.5, 0.54)));
      return vec4(float(1.0).div(inv), 0.0, 0.0, 1.0);
    })();
    const focusQuad = new THREE.QuadMesh(focusMat);

    return { pipeline, bloomNode, aoNode, aaNode, dofNode, focusQuad, focusMat };
  }

  function getGraph(mode) {
    if (!graphs[mode]) graphs[mode] = buildGraph(mode === 'high');
    return graphs[mode];
  }

  const focusRT = new THREE.RenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
  let focusPending = false;
  let focusFrame = 0;
  let autoFocusBroken = false;

  function probeFocus() {
    if (!lens.auto || autoFocusBroken || focusPending) return;
    if (++focusFrame % (isWebGL ? 8 : 3) !== 0) return; // WebGL readback stalls more; probe less often
    const g = graphs[qualityMode];
    if (!g) return;
    try {
      uNear.value = camera.near;
      uFar.value = camera.far;
      const prevTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(focusRT);
      g.focusQuad.render(renderer);
      renderer.setRenderTarget(prevTarget);
      focusPending = true;
      renderer
        .readRenderTargetPixelsAsync(focusRT, 0, 0, 1, 1)
        .then((px) => {
          focusPending = false;
          const d = px?.[0];
          if (!Number.isFinite(d) || d <= 0) return;
          // gameplay lens: razor-sharp on the entire playable route; soft bokeh only far behind
          lens.target = finiteOr(d, 4.0, 65.0, 14.0);
        })
        .catch((err) => {
          focusPending = false;
          autoFocusBroken = true;
          console.warn('[renderer] auto-focus readback unavailable, using fixed focus:', err);
        });
    } catch (err) {
      autoFocusBroken = true;
      console.warn('[renderer] auto-focus disabled:', err);
    }
  }

  function updateLens(dt) {
    let focus;
    let range;
    let aperture;
    if (lens.auto) {
      const k = 1 - Math.exp(-dt * 6.0);
      lens.focus += (lens.target - lens.focus) * k;
      focus = lens.focus;
      range = Math.min(80, Math.max(24.0, focus * 2.2 + 12.0));
      aperture = lens.aperture;
    } else {
      focus = lens.manualFocus;
      range = lens.manualRange;
      aperture = lens.manualAperture;
    }
    uDofFocus.value = finiteOr(focus, 0.05, 300, 2.0);
    uDofRange.value = finiteOr(range, 0.25, 400, 7.0); // never 0: smoothstep(0, 0, x) is undefined
    const h = renderer.domElement.height || 1080;
    uDofBokeh.value = finiteOr(aperture * BOKEH_PX_AT_1080 * (h / 1080), 0, 64, BOKEH_PX_AT_1080);
  }

  // ---------- zone look ----------
  function applyLook(zoneId, look) {
    lookState.zoneId = zoneId;
    const env = getZoneEnv(zoneId, look.env);
    if (env) scene.environment = env;
    scene.environmentIntensity = look.envIntensity;
    lookState.envIntensity = look.envIntensity;
    lookState.exposure = look.exposure;
    renderer.toneMappingExposure = look.exposure;
    uShadowTint.value.fromArray(look.grade.shadow);
    uHighTint.value.fromArray(look.grade.highlight);
    uSaturation.value = look.grade.saturation;
    uVignette.value = look.vignette;
    uChroma.value = look.chroma ?? 0; // round J: a faint macro-lens fringe at the frame corners (heat adds on top)
    lens.aperture = look.aperture;
    bloomState.strength = look.bloom.strength;
    bloomState.radius = look.bloom.radius;
    bloomState.threshold = look.bloom.threshold;
    for (const g of Object.values(graphs)) {
      g.bloomNode.strength.value = bloomState.strength;
      g.bloomNode.radius.value = bloomState.radius;
      g.bloomNode.threshold.value = bloomState.threshold;
    }
  }

  const renderCtrl = {
    /** Manual focus (capture / cinematics). range = metres over which blur ramps to full; aperture 1 ≈ 7 px disc at 1080p. */
    setDoF(focus = 2.0, focalLength = 7.0, bokeh = 1.0) {
      lens.auto = false;
      lens.manualFocus = finiteOr(focus, 0.05, 300, 2.0);
      lens.manualRange = finiteOr(focalLength, 0.25, 400, 7.0);
      lens.manualAperture = finiteOr(bokeh, 0, 8, 1.0);
    },
    /** Back to gameplay auto-focus (optionally with an aperture multiplier). */
    setAutoFocus(on = true, aperture) {
      lens.auto = Boolean(on);
      if (typeof aperture === 'number') lens.aperture = finiteOr(aperture, 0, 8, 1.0);
    },
    setBloom(strength = bloomState.strength, radius = bloomState.radius) {
      for (const g of Object.values(graphs)) {
        g.bloomNode.strength.value = finiteOr(strength, 0, 10, 0.55);
        g.bloomNode.radius.value = finiteOr(radius, 0, 1, 0.35);
      }
    },
    setWhiteFlood(amount = 0.0) {
      uWhiteFlood.value = Math.min(floodLimit, finiteOr(amount, 0, 1, 0));
    },
    setExposure(exp = lookState.exposure) {
      renderer.toneMappingExposure = finiteOr(exp, 0.01, 20, 1.0);
    },
    resetCinematics() {
      lens.auto = true;
      uWhiteFlood.value = 0.0;
      renderer.toneMappingExposure = lookState.exposure;
      renderCtrl.setBloom(bloomState.strength, bloomState.radius);
    },
    applyLook,
    /** Debug snapshot (used by tests / F3). */
    debug() {
      return {
        backend: isWebGL ? 'WebGL2' : 'WebGPU',
        quality: qualityMode,
        direct: useDirectFallback,
        dpr: currentDpr,
        focus: +uDofFocus.value.toFixed(2),
        range: +uDofRange.value.toFixed(2),
        bokehPx: +uDofBokeh.value.toFixed(1),
        autoFocus: lens.auto && !autoFocusBroken,
        zone: lookState.zoneId,
        gpuErrors: gpuErrorCount,
        frameMs: +emaFrameMs.toFixed(2),
      };
    },
  };
  scene.userData.renderCtrl = renderCtrl;
  if (typeof window !== 'undefined') window.__ocRender = renderCtrl; // debug hook for QA / tests

  // default look until a level calls applyZoneLook()
  applyLook('board', ZONE_LOOKS.board);

  // ---------- GPU error watchdog: a validation error must never leave a black canvas ----------
  const prevOnError = typeof renderer.onError === 'function' ? renderer.onError.bind(renderer) : null;
  renderer.onError = (info) => {
    const msg = String(info?.message || info);
    console.warn('[renderer] GPU error:', msg);
    // Only errors in our own full-screen passes (plain NodeMaterial quads) justify degrading the post chain.
    // A broken scene material (Mesh*/Line*/Points*/Sprite*) would fail the same way in every graph.
    if (!/renderPipeline_NodeMaterial_/.test(msg)) {
      prevOnError?.(info);
      return;
    }
    gpuErrorCount++;
    if (gpuErrorCount === 3 && qualityMode === 'high') {
      console.warn('[renderer] repeated GPU errors → dropping to low quality graph');
      highBroken = true;
      setQuality('low');
    } else if (gpuErrorCount === 12) {
      console.warn('[renderer] repeated GPU errors → direct render without post');
      useDirectFallback = true;
    }
    prevOnError?.(info);
  };

  // ---------- quality / dynamic resolution ----------
  function applySize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(w, h, false);
  }

  function setQuality(level) {
    // 'auto' (review F, 10): WebGL2 fallback runs low, WebGPU high
    const want = level === 'auto' ? (isWebGL ? 'low' : 'high') : level;
    const next = want === 'low' || highBroken ? 'low' : 'high';
    if (next === qualityMode && graphs[next]) return;
    qualityMode = next;
    const g = getGraph(next);
    g.bloomNode.strength.value = bloomState.strength;
    g.bloomNode.radius.value = bloomState.radius;
    g.bloomNode.threshold.value = bloomState.threshold;
    const cap = next === 'high' ? maxDprCap : Math.min(maxDprCap, 1.0);
    currentDpr = Math.min(currentDpr, cap);
    applySize();
  }

  function setHeat(amount) {
    const h = finiteOr(amount, 0, 1, 0);
    uHeat.value = h;
    uWarmTint.value.set(1.0 + h * 0.14, 1.0 - h * 0.03, 1.0 - h * 0.16);
    uGrain.value = 0.014 + h * 0.024;
  }

  function setThrottle(amount) {
    uThrottle.value = finiteOr(amount, 0, 1, 0);
  }

  /** 0..1 radial dash blur (gameplay drives the ramp; 0 costs nothing). */
  function setDashBlur(amount) {
    uDash.value = finiteOr(amount, 0, 1, 0);
  }

  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applySize();
  }
  window.addEventListener('resize', resize);

  let lastRenderStamp = performance.now();
  let emaFrameMs = 16.6;
  let heldFrames = 0; // frames the game skipped on purpose since the last render (review B, 3)
  let slowFrames = 0;
  let fastFrames = 0;
  let lastDt = 1 / 60;

  // Review B, 3: a 60 Hz display can never get under 14.5 ms, so a drop was permanent. Now a resolution step lost to a
  // slow stretch comes back after 10 s of steady frames, but not above a level that was slow in the last 30 s.
  let steadyFrames = 0;
  let lastDropAt = -1e9;
  let lastDropFrom = 0;
  // Review C, 5: a level that keeps proving slow stays blocked longer each time (30 s, 60 s, 120 s) so the
  // resolution doesn't swing up and down every half minute. Both raise paths respect it.
  let blockMs = 30000;
  function raiseAllowed(next) {
    return !(next >= lastDropFrom - 0.001 && performance.now() - lastDropAt < blockMs);
  }
  function adjustDynamicResolution(dtMs) {
    // Review D, 10: frames up to 120 ms count, so a machine stuck near 15 fps still drops resolution; a lone spike
    // (a frame over 3x the running average, e.g. a GC pause or tab switch) is ignored
    if (dtMs <= 0 || dtMs > 120 || dtMs > emaFrameMs * 3) return;
    const cap = qualityMode === 'high' ? maxDprCap : Math.min(maxDprCap, 1.0);
    if (emaFrameMs > 18.8) {
      slowFrames++;
      fastFrames = 0;
      steadyFrames = 0;
      if (slowFrames >= 36 && currentDpr > 0.85) {
        const now = performance.now();
        blockMs = Math.abs(currentDpr - lastDropFrom) < 0.001 && now - lastDropAt < blockMs * 3 ? Math.min(120000, blockMs * 2) : 30000;
        lastDropFrom = currentDpr;
        lastDropAt = now;
        currentDpr = Math.max(0.85, Math.round((currentDpr - 0.05) * 20) / 20);
        applySize();
        slowFrames = 0;
      }
    } else if (emaFrameMs < 17.4 && currentDpr < cap - 0.04 && ++steadyFrames >= 600) {
      steadyFrames = 0;
      const next = Math.min(cap, Math.round((currentDpr + 0.05) * 20) / 20);
      if (raiseAllowed(next)) {
        currentDpr = next;
        applySize();
      }
    } else if (emaFrameMs < 14.5) {
      fastFrames++;
      slowFrames = 0;
      if (fastFrames >= 75 && currentDpr < cap - 0.04) {
        const next = Math.min(cap, Math.round((currentDpr + 0.05) * 20) / 20);
        if (raiseAllowed(next)) {
          currentDpr = next;
          applySize();
        }
        fastFrames = 0;
      }
    } else {
      slowFrames = Math.max(0, slowFrames - 1);
      fastFrames = Math.max(0, fastFrames - 1);
    }
  }

  // ---------- camera sanity: a NaN camera from gameplay renders garbage; hold the last good pose ----------
  const goodPos = new THREE.Vector3();
  const goodQuat = new THREE.Quaternion();
  let warnedCamera = false;
  function guardCamera() {
    const p = camera.position;
    const q = camera.quaternion;
    if (Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w) && Number.isFinite(camera.fov)) {
      goodPos.copy(p);
      goodQuat.copy(q);
      return;
    }
    if (!warnedCamera) {
      console.warn('[renderer] non-finite camera pose from gameplay; holding last valid pose');
      warnedCamera = true;
    }
    p.copy(goodPos);
    q.copy(goodQuat);
    if (!Number.isFinite(camera.fov)) {
      camera.fov = 75;
      camera.updateProjectionMatrix();
    }
  }

  // ---------- F3 frame-time overlay (DESIGN.md: Plex Mono 11px, ink on image, soft shadow) ----------
  let overlayEl = null;
  let overlayTimer = 0;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F3') return;
    e.preventDefault();
    if (overlayEl) {
      overlayEl.remove();
      overlayEl = null;
      return;
    }
    overlayEl = document.createElement('div');
    overlayEl.style.cssText =
      'position:fixed;left:16px;top:12px;z-index:60;pointer-events:none;white-space:pre;' +
      "font:11px/1.45 'IBM Plex Mono',ui-monospace,monospace;font-variant-numeric:tabular-nums;" +
      'letter-spacing:0.04em;color:#E9E6DC;text-shadow:0 1px 2px #000a;';
    document.body.appendChild(overlayEl);
  });
  // Frame-time statistics over the last 600 frames (all frames, including hitches the EMA ignores) and an
  // F4 60-second recorder: logs p50/p95/p99 + draw calls to the console and copies the JSON (PERFORMANCE_BUDGET.md).
  const FT_N = 600;
  const ft = new Float32Array(FT_N);
  let ftCount = 0;
  let ftHead = 0;
  let rec = null;
  function pct(arr, q) {
    if (!arr.length) return 0;
    const a = Array.from(arr).sort((x, y) => x - y);
    return a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))];
  }
  function perfStats() {
    const arr = ft.slice(0, Math.min(ftCount, FT_N));
    const r = renderer.info?.render || {};
    return {
      p50: +pct(arr, 0.5).toFixed(2),
      p95: +pct(arr, 0.95).toFixed(2),
      p99: +pct(arr, 0.99).toFixed(2),
      drawCalls: r.drawCalls ?? r.calls ?? 0,
      triangles: r.triangles ?? 0,
      dpr: currentDpr,
      backend: isWebGL ? 'WebGL2' : 'WebGPU',
      quality: qualityMode,
      zone: lookState.zoneId,
    };
  }
  if (typeof window !== 'undefined') window.__ocPerf = perfStats;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F4' || rec) return;
    e.preventDefault();
    rec = { t0: performance.now(), frames: [], calls: [] };
    console.info('[perf] recording 60 s…');
  });
  function recordFrame(dtMs) {
    if (dtMs > 0 && dtMs < 5000) {
      ft[ftHead] = dtMs;
      ftHead = (ftHead + 1) % FT_N;
      ftCount++;
    }
    if (!rec) return;
    rec.frames.push(dtMs);
    rec.calls.push(renderer.info?.render?.drawCalls ?? renderer.info?.render?.calls ?? 0);
    if (performance.now() - rec.t0 >= 60000) {
      const f = rec.frames;
      const out = {
        frames: f.length,
        p50: +pct(f, 0.5).toFixed(2),
        p95: +pct(f, 0.95).toFixed(2),
        p99: +pct(f, 0.99).toFixed(2),
        over20ms: f.filter((x) => x > 20).length,
        maxMs: +Math.max(...f).toFixed(1),
        drawCallsMax: Math.max(...rec.calls),
        dprEnd: currentDpr,
        backend: isWebGL ? 'WebGL2' : 'WebGPU',
        quality: qualityMode,
        zone: lookState.zoneId,
        ua: navigator.userAgent,
        // Gameplay telemetry (debug hosts only): physics step time, restart latency, heat by source per zone.
        run: typeof window !== 'undefined' ? window.__overclock?.runReport?.() ?? null : null,
      };
      rec = null;
      console.info('[perf] 60 s result', JSON.stringify(out));
      navigator.clipboard?.writeText(JSON.stringify(out, null, 2)).catch(() => {});
      if (overlayEl) overlayEl.dataset.last = `REC   p95 ${out.p95} ms  p99 ${out.p99} ms  >20ms ${out.over20ms}  (copied)`;
    }
  }

  function updateOverlay(dtMs) {
    if (!overlayEl) return;
    overlayTimer += dtMs;
    if (overlayTimer < 250) return;
    overlayTimer = 0;
    const d = renderCtrl.debug();
    const fps = 1000 / Math.max(1, emaFrameMs);
    overlayEl.textContent =
      `FRAME ${emaFrameMs.toFixed(1).padStart(5)} ms  ${fps.toFixed(0).padStart(3)} FPS\n` +
      `RES   ${currentDpr.toFixed(2)}x  ${renderer.domElement.width}x${renderer.domElement.height}\n` +
      `GFX   ${d.backend} ${d.quality.toUpperCase()}${d.direct ? ' DIRECT' : ''}  ZONE ${d.zone.toUpperCase()}\n` +
      `LENS  F ${d.focus.toFixed(2)} m  R ${d.range.toFixed(1)} m  ${d.autoFocus ? 'AF' : 'MF'}\n` +
      (() => {
        const p = perfStats();
        return `P50   ${p.p50.toFixed(1)}  P95 ${p.p95.toFixed(1)}  P99 ${p.p99.toFixed(1)} ms\n` +
          `DRAW  ${p.drawCalls} calls  ${(p.triangles / 1000).toFixed(0)}k tris\n` +
          (rec ? `REC   ${((performance.now() - rec.t0) / 1000).toFixed(0)} / 60 s` : overlayEl.dataset.last || 'F4    record 60 s');
      })();
  }

  // ---------- frame ----------
  function render() {
    const now = performance.now();
    // Frames the game held on purpose (thermal throttle stutter) are not slowness: spread the gap over them
    const dtMs = (now - lastRenderStamp) / (heldFrames + 1);
    heldFrames = 0;
    lastRenderStamp = now;
    if (dtMs > 0 && dtMs < 250) {
      emaFrameMs = emaFrameMs * 0.9 + dtMs * 0.1;
      lastDt = dtMs / 1000;
    }
    guardCamera();
    uFogD.value = scene.fog?.density ?? 0;
    recordFrame(dtMs);
    updateOverlay(dtMs);

    if (useDirectFallback) {
      renderer.render(scene, camera);
      return;
    }
    try {
      updateLens(lastDt);
      getGraph(qualityMode).pipeline.render();
      probeFocus();
      adjustDynamicResolution(dtMs);
    } catch (err) {
      if (qualityMode === 'high') {
        console.warn('[renderer] high-quality pipeline failed, using low:', err);
        highBroken = true;
        setQuality('low');
      } else {
        console.warn('[renderer] RenderPipeline failed, falling back to direct render:', err);
        useDirectFallback = true;
      }
      renderer.render(scene, camera);
    }
  }

  try {
    getGraph(qualityMode);
  } catch (err) {
    console.warn('[renderer] post-processing init failed, using direct renderer:', err);
    useDirectFallback = true;
  }

  return {
    renderer,
    scene,
    camera,
    render,
    /** Called by the game when it skips a render on purpose (throttle stutter). */
    noteHeldFrame() {
      heldFrames++;
    },
    setQuality,
    setHeat,
    setThrottle,
    setDashBlur,
    /** Accessibility: true removes the throttle tear/scanline strobe and caps the finale white flood. */
    setReduceFlashing(on) {
      uReduceFlash.value = on ? 1 : 0;
      floodLimit = on ? 0.3 : 0.85;
    },
    resize,
    renderCtrl,
  };
}
