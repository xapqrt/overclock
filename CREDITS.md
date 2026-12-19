# OVERCLOCK — Assets & Open-Source Credits

## Textures (CC0 1.0 Universal — Public Domain)
All PBR textures stored in `public/assets/textures/` at 1K JPG resolution from **Poly Haven** (https://polyhaven.com/textures), licensed under **CC0 1.0 Universal**:

- **Metal Plate** (`metal_plate`) — Diffuse, Roughness, Normal (OpenGL), Metalness  
  Source: https://polyhaven.com/a/metal_plate · License: CC0 1.0
- **Metal Plate 02** (`metal_plate_02`) — Diffuse, Roughness, Normal (OpenGL), Metalness  
  Source: https://polyhaven.com/a/metal_plate_02 · License: CC0 1.0
- **Brushed Concrete** (`brushed_concrete`) — Diffuse, Roughness, Normal (OpenGL)  
  Source: https://polyhaven.com/a/brushed_concrete · License: CC0 1.0
- **Rusty Metal 04** (`rusty_metal_04`) — Diffuse, Roughness, Normal (OpenGL)  
  Source: https://polyhaven.com/a/rusty_metal_04 · License: CC0 1.0

## Code & Rendering References
- **Three.js** (`three` r187 — `three/webgpu`, `three/tsl`, `RenderPipeline`, `SSRNode`, `GTAONode`, `BloomNode`, `DepthOfFieldNode`, `FXAANode`, `FilmNode`, `RoomEnvironment`)  
  Source: https://github.com/mrdoob/three.js · License: MIT
- **threejs-conference** by ektogamat — WebGPU `RenderPipeline` MRT, WebGPU limits query, and edge-concentrated chromatic aberration pattern adapted in `src/render/renderer.js`  
  Source: https://github.com/ektogamat/threejs-conference · License: MIT
- **Rapier Physics** (`@dimforge/rapier3d-compat`)  
  Source: https://github.com/dimforge/rapier.js · License: Apache-2.0
- **Three.js addons used by the render pipeline (wave 2)**: `TRAANode` (temporal AA), `DepthOfFieldNode` (Vogel-disc bokeh), `GTAONode`, `BloomNode`, `FXAANode`, `PMREMGenerator.fromScene` for the procedural studio IBL (`src/render/zoneLook.js`). Fiberglass-weave and brushed-metal maps are generated procedurally in `src/render/materials.js` (no external assets).  
  Source: https://github.com/mrdoob/three.js · License: MIT
