# Standalone render workbench: Afterglow Highway / Bloom Within

These are original MuseCanvas scene implementations, prepared independently
of the v0.3 release; do not include these scenes in that version's release
archive. The shared registry and module activation are the renderer lead's
responsibility, after v0.4 quality acceptance.

## Source and art provenance

Both user-approved concepts were generated for this project and reside at:
- `design/template-concepts/v2/02-afterglow-highway-v2.webp` — cinematic
  sunset road, central solar disk, layered mountains, sparse roadside
  reference objects.
- `design/template-concepts/03-bloom-within.webp` — macro blushing rose
  flower, tactile translucent overlapping petals, gold stamens and sparse
  drifting pollen, dark negative-space background.

No remote assets, screenshots, videos, copyrighted samples or external
stock images are used by the scene modules. The runtime assets are original
project material derivatives; they follow the project's asset licensing
policy. The asset build scripts are reproducible offline (Python + Pillow,
NumPy, SciPy). They do not generate a fake animation by panning the concept
image. The highway source is split into distant valley/sky plate and a
separate original cirrus straight-alpha layer; original road, poles, car
are removed from the plate. The world-material asphalt tile is derived by
unprojecting a stripe-free original patch, removing baked illumination and
encoding aggregate/specular/pit data. The flower's approved concept is **not** used as a full-screen static
texture: it was hand-traced into nineteen separate visible surface masks
(eighteen individual petal/rear-whorl surfaces and one golden stamen
cluster). Each has a tight source crop, unique root, whorl depth, distinct
mesh and straight-alpha texture. Hidden margins are extended only into
areas occluded behind nearer petals; no duplicated full flower image. A
separate dark negative-space plate has all flower pixels and original bright
dust removed. The original fiber data map/24-surface fully procedural 3D
attempt is retained as research only, not loaded by the shipped default.

### Runtime implementation

- `src/scenes/afterglow-highway/index.ts` (`afterglowHighwayScene`):
  fixed perspective low-eye road mesh, true repeating world-ground material,
  center and edge paint with distance filtering; separate translating sky
  cirrus layers, pinned distant mountains and sun; world-coordinate poles,
  distance-faded feathered cables, roadside reflectors, cabin/body geometry and red tail lamps on
  distant moving vehicle. Ground illumination is rough specular reflection
  from sun and tail lamps. Camera is fixed at all times, including audio.
- `src/scenes/bloom-within/index.ts` (`bloomWithinScene`):
  hand-traced photoreal 2.5D petal surfaces on independent real subdivided
  mesh grids. Each patch has a base/root anchor, independent phase, radius,
  and depth ordering. Opening changes per-vertex radial curvature and
  ripple changes local edge displacement; no single finished image rotates,
  pans or scales. Flower surfaces naturally occlude one another through
  cropped alpha and protected hidden margins. A separate stamen cluster
  bends locally around its root, and pollen points have independent
  seed/time-based trajectories, life/size and front/back occlusion. Art
  color/edge translucency is modulated by actual audio and params, not a
  whole-screen flash. See segmentation trace `petal-segmentation.webp`.
  `threePrototype.ts`, `geometry.ts`, `shaders.ts` and two actual
  `evidence/bloom-3d-study-*.png` captures preserve the original 24-petal
  procedural 3D approach as a documented rejected visual research option.
  It had real vertex deformation and depth/lighting but did not look close
  enough to the chosen photoreal cinematic artwork. It is not activated,
  nor advertised as the default.
- Both modules use `SceneFrame` solely (timeline time, seed, evaluated
  params, actual audio, aspect/quality/motion). They draw into the lead
  compositor's current linear-premultiplied scratch. Bloom's final layered geometry draws directly into the scratch in
  explicit back-to-front order; both active scenes preserve original target,
  clear color/alpha and autoClear state. All allocated resources are
  disposed on close; no hidden transport clock/per-frame history.
- Reduced motion freezes both scenes' intrinsic time and audio response,
  retaining the seed and evaluated authored parameters (including deliberate
  keyframe changes). Normal motion does not introduce camera shake or
  whole-image transforms. Audio modulation is
  bounded and only touches light/material/petal openness/point appearance,
  never jumps route speed or camera coordinates.
- Width/height responsive: road keeps solar geometry and horizon at same
  vertical normalized position and narrows landscape field of view at
  portrait sizes; bloom changes source-space orthographic framing to
  retain the heart/anthers in portrait while allowing macro petal crop.
  Source-edge vertices are softly pinned to prevent exposed cutouts/black
  bars when an outer petal is cropped by the original image.
- Quality levels reduce far road object count and cable detail; independently
  reduce petal grid subdivision counts and particle counts.
  High/low are actual geometry/render differences; no synthetic FPS estimates.

### Parameter registry descriptors (all animatable)

Road `afterglow-highway`:
`driveSpeed` 0–18 m/s default 5.8;
`sunTint` #FF8950;
`sunGlow` .47,
`wetness` .63,
`cloudDrift` .35,
`roadsideDensity` .65,
`audioResponse` .32 (latter numeric 0–1).
Low / beat / energy actually affect rough reflectivity and tail-light warmth;
low and energy are not simulated waveform values. The drive and cloud
displacements are evaluated absolute time × currently-evaluated speed/drift;
they are stateless rather than integrated across historical keyframes.

Bloom `bloom-within`:
`petalColor` #E8ABA6;
`openness` .72,
`breathingSpeed` .32,
`edgeFlutter` .27,
`backlight` .66,
`pollenDensity` .24,
`pollenDrift` .35,
`audioResponse` .34 (all numeric 0–1).
Low affects opening, mid affects local petal flutter, high affects warm
transmission/particle glow/lift, beat subtly warms the heart and stamens.
No flashes; zero response disables all scene-specific audio modulation.
The default pollen drift .35 and all lower values retain the approved tiny
particle appearance. Higher explicitly selected drift smoothly increases
trajectory speed (up to 1.40x), particle radius (up to 1.70x) and alpha (up
to 1.15x, capped .94), never increasing particle count. This preserves the
default visual restraint while making the full control range perceptible
in a compact preview.

Precise descriptor step sizes and labels can be imported from each
module's `.params`, avoiding duplicate registry data.

## Reproduction

```sh
npm run typecheck -- --pretty false
./node_modules/.bin/vitest run --config vitest.config.ts tests/renderer/highway-bloom.test.ts
# in repo root; coordinate with other GPU QA:
./node_modules/.bin/vite --config experiments/highway-bloom/vite.config.ts --host 127.0.0.1 --port 5197 --strictPort
python experiments/highway-bloom/browser_probe.py preview
python experiments/highway-bloom/browser_probe.py full
```

The browser probe runs in real Chromium using SwiftShader, the same shared
LayerCompositor and standalone scene modules, not a mock HTML screenshot.
The PNG captures are runtime pixel evidence, while asset thumbnails are not.
Software GPU testing is function/appearance proof, **not** hardware FPS
qualification. No claim of real-device mobile performance is made.

## Final standalone acceptance (frozen v0.4 candidate)

After the visual review, the flower's default uses the approved manually
segmented artwork; the earlier fully procedural 3D render is rejected as
the primary art style. Follow-up visual review of 9:16 and the closed
extreme found source-edge exposure; the final build pins global source
edges without suppressing local interior deformation. Road wires were
feathered in actual projected pixel width to avoid subpixel dotted alias.

Final checks performed after those fixes:
- TypeScript whole project typecheck: passed.
- tests/renderer/highway-bloom.test.ts: **13/13 passed**.
- Actual Chromium / SwiftShader browser_probe.py full: **33/33 passed**
  (16 highway / 17 bloom checks), no WebGL/console errors. Each scene
  changed actual pixels when time, seed, individual authored params, audio,
  quality and reduced-motion settings changed; the same time after seeking
  back exactly matched the original hash. Reduced motion froze all intrinsic
  movement and audio response: reduced 3s/silent and 7s/loud frames exactly
  matched; evaluated wetness/openness changes still changed the actual scene
  pixels, preserving author control. Audio response zero caused silent
  and loud input frames to hash identically.
- Four requested aspect ratios (960×540, 450×800, 600×600, 480×600)
  actually rendered. Manual inspection of the final portrait and closed
  flower frames confirmed the corrected border composition. All renders
  preserved the scratch target/clear state.
- Pre-aborted prepare rejected correctly for both scenes. Disposing each
  twice plus compositor resulted in renderer-reported geometries 45 → 0 and
  textures 26 → 0 (actual measurements).
- Evidence from this final run: evidence/full-results.json, evidence
  files *-landscape.png, *-portrait.png, *-square.png, *-4x5.png,
  *-later.png, and bloom-closed.png. Earlier *-initial.png and
  *-study-*.png are visual development history, not final claims.

This proves the isolated scene module + shared compositor behavior, not a
full v0.4 product acceptance or hardware mobile/FPS benchmark. Shared
integration and release remain the root/renderer lead's responsibility.
