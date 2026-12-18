# 流动的星夜 / Starry Reverie — actual independent scene

**Status:** user approved the original coastal impasto art; the independent WebGL2 scene is coded. Both initial and final tuned isolated renders were actually tested with the shared production LayerCompositor. The final shader gently increases sky flow and attenuates water drift; its coordinated rerun completed 32/32 actual draws and all assertions. This is not editor/exports release QA and does not activate the template. Central integration remains the renderer lead's responsibility.

## Source and provenance

- The user-approved original image is `design/template-concepts/v6/05-starry-reverie-coast-B.webp` (1672×941). Original generated static art in the style of historical impasto landscape painting; not an authentic historical painting or licensed third-party image.
- Do not replace the original. The scene directly references that exact image, and the gallery uses its own static metadata.
- The two bundled **data** textures in `src/assets/scenes/starry-reverie/` are produced by `build_maps.py`, not AI video or generated replacement frames: `motion-map.png` and `light-composition-map.png` (836×471 each, combined compressed 426,891 bytes). `maps.json` records exact original SHA-256, data-map hashes, original-pixel star centers, and mask statistics.
- An additional targeted vertical-art generation attempt was rejected at output by the image-generation service without a specific reason. No result or substitute generated artwork exists. Instead, the implemented narrow composition below is entirely drawn in WebGL using the accepted original painted domains.
- Python asset authoring dependencies: Pillow, NumPy, SciPy. They are **not** runtime dependencies. No external API or network requests beyond bundled local assets.

## Actual renderer design

`src/scenes/starry-reverie/index.ts` exports the independent `sceneModule` under stable ID `starry-reverie`. The retired `digital-echo` ID is explicitly separate. It conforms to the shared `SceneModule` / `PreparedScene` contracts and draws one fullscreen indexed quad into the existing transparent linear-RGB layer target. The parent owns final colorspace and blending. Owns/releases three textures, geometry and material; it does not resize/clear the renderer, reset stats, draw editor chrome or load remote services.

One approved artwork is split into **semantically different sampled regions** using authored data masks. An offline structure tensor estimates the actual source pigment stroke directions. Artist-traced curved visual flow and local authored star vortices disambiguate the tangent signs. Both paint and masks use their correct colorspace (sRGB image, raw numeric data maps).

1. **Sky:** frame-local texture advection, two phase-offset sampling paths crossfade continuously; the direction field follows individual painted marks and local star swirls. The still component retains tactile impasto; coherent tiny ribbon highlights add motion without whole-canvas liquefaction or rotation. Narrow edging and star cores are protected.
2. **Stars:** existing 11 painted stellar centers/rings get local radial phase envelopes. Local breath follows existing gold/cream pigment; no new smooth circles or full-screen flashes. True high/mid and onset/beat values modestly affect brightness within those existing halos.
3. **Sea:** independently shaded local horizontal wave displacement and warm reflection pigments' glints. Carefully protected masts/hulls, rocky shoreline and buildings remain stable; no sky texture motion leaks into water or vice versa.
4. **Fixed land:** mountain skyline, village, tree silhouettes and vessel contours have neutral motion-map pixels. Inward feather/guard zones prevent sample bleed. No animated global camera, zoom, rotation, horizon shake or pre-rendered movie frames.

Params: actual sky flow strength, sky flow speed, star-ring breath, sea reflection motion, music response. True shared frame features low/mid/high and onset/beat drive **bounded local amplitude**, never an unobserved audio waveform or synthetic rhythm. Time is absolute and seed phase indexed deterministically; seek and replay recreate the same output. Silent audio retains gentle environmental motion. Native `audioResponse=0` turns all scene-native audio responses off. Reduced motion disables all local flow, breath and glints including audio and seed, displaying the same chosen composition at all times. Central keyframe/audio-mapping evaluation is unchanged. Static mode is real still rendering, not a substitute for moving mode.

## Aspect recomposition (not mechanical crop)

Wide is the source painting. For square, 4:5 and 9:16, two independently uniformly scaled source domains are composed: a right-hand dramatic starry-sky window with the large golden star and local swirls, and a distinct central bay/village/shore window including the houses and three small boats. The independently hand-traced mountain silhouette matte joins the two at the true painted ridge. Sky and ground have different source coordinates and equal x/y scales within each domain. No full pan and scan/canvas stretch. The optional extreme and arbitrary aspects have safe domain bounds; the four requested formats are the reviewed set.

## Verification and evidence

`tests/renderer/starry-reverie.test.ts` — 7 CPU tests passed (including a static catalog/history test) (scene ID/parameter contract, original panoramic bounds + intentionally different narrow domains, deterministic time/seed, audio gating, reduced motion, clamping/control independence). Shared `npm run typecheck` also passed after adding new IDs and metadata.

Actual initial WebGL2 SwiftShader evidence at `qa/evidence/starry-reverie/` (not app-UI screenshots):

- `wide-silent-t1.png`, `wide-silent-t8.png` two different frames; seek returns original hash. `square.png`, `portrait.png`, `four-five.png` actual independently composed canvas captures. Visual review: clear sky flowing curves, magnificent gold star, retained bay and village, no evident pasted-line seam.
- `wide-sky-only.png`, `wide-halos-only.png`, `wide-water-only.png` use independently isolated actual shader controls; compared in pixel-space to `wide-reduced-t1.png`.
- Same-time maximum audio fixture and actual original demo music PCM analyzed by the shared analyzer both create real output differences relative to silence. Zero native response yields identical output with and without nonzero features.
- 155,733 conservative fixed-region pixels had **0 changed pixels** across all checked timing, audio and isolated-control comparisons. Sky-only changed 259,493 of 263,277 interior sky pixels plus 0 of 50,429 interior water pixels; halo-only changed 60,844 sky pixels plus 0 water pixels; water-only changed 50,334 interior water pixels plus 0 sky pixels. These are historical initial shader results; the successful final tuned revision is documented below.
- Initial browser received no page/console or GL errors; after actual dispose, WebGL renderer texture and geometry counts both zero. Full reported values are in `verification-initial.json`.
- GPU fence-only numbers are not reliable actual rendering latency and must not be turned into FPS claims. Corrected final probe measures actual canvas readback inclusive wall time in addition to submission/fence-return. SwiftShader software rendering is not physical desktop GPU or Windows/browser user-device performance.
- Quality variants use the same tiny single-pass art shader to preserve pose and texture. Scene remains within the parent target's pixel limits; initialization and readback dominate and hardware GPU performance/export throughput remain unverified. No claim 60fps/4K editing.

## Final tuned shader independent actual GPU rerun (32 draws PASS)

2026-12-18 20:17 UTC; `verification.json` contains exact inputs, source SHA-256, full observed metrics. New screenshots: `wide-silent-t1.png`, `wide-silent-t4.png`, square, portrait and 4:5 at t4.3 and t9.3. Actual visual check shows stronger but controlled sky pigment flow while retaining the original impasto and calm shoreline without visible seam. Steady foreground interior changed 0 / 155,733 pixels wide, 0 / 91,304 square, 0 / 161,702 portrait, 0 / 93,638 4:5. Two normal wide frames changed 262,135 sky pixels / 263,277 and 50,309 water pixels / 50,429. Separate sky-only / halos-only / water-only controls changed 260,311 / 60,844 / 50,307 pixels in their own respective regions, with unrelated interior regions zero changed. At same time audio response0 and reduced were pixel-identical across audio levels; low/high/balanced at identical actual canvas dimensions preserved exact poses. Actual analyzed demo PCM at t12.5 changed pixels vs same-time silence; feature values low 0.4031 / mid 0.3362 / high 0.00629. At maximum audio input, whole-frame average signed luminance delta0.167/255, mean absolute luma delta0.798/255; local response remains subdued (not a complete temporal safety proof). No errors; aborted preparation was AbortError; final textures and geometries both 0.

Measured hot-frame wall time including actual CPU readback in SwiftShader software renderer: 84.3ms median at 960×540 (5 samples), 359.4ms median at 1920×1080 (3 samples). These include the compositor and browser pixel copy; they are not real GPU FPS or hardware throughput, and physical-device performance remains unverified. No other browser work was conducted during the C3 QA window; the browser and Vite process exited before returning the GPU. Scene activation/independent whole-product QA remain central.

## Reproduce the actual entry point

From project root, first build maps only when art data/matte deliberately changes: `python experiments/starry-reverie/build_maps.py`. The generated maps are deterministic (exact source + authored coordinates). Run `npm test -- tests/renderer/starry-reverie.test.ts` and `npm run typecheck`.

Run the browser probe on the same isolated computer shell/network namespace:

```sh
./node_modules/.bin/vite --host 127.0.0.1 --port 49285 --strictPort &
VITE_PID=$!
trap 'kill "$VITE_PID" 2>/dev/null || true' EXIT
# Wait until the Vite server is ready before starting the probe.
STARRY_PORT=49285 CHROMIUM=/tmp/chromium python experiments/starry-reverie/verify.py
```

Probe uses real Chromium WebGL2, actual `sceneModule.prepareScene`, shared `LayerCompositor`, real render target output readback, and the shared original demo PCM analyzer. Formal integrated app/exports QA remains pending lead activation. No GPU benchmark was continued during exclusive concurrent project QA; final rerun took the explicit window released by independent QA.

## Integration handoff

Registrar should only activate `starry-reverie` after its own integrated release test; shared registry/index not altered by this independent module. Catalog now contains approved static thumbnails of `starry-reverie` and `luminous-reef`. The six final concept list excludes legacy deep-sea and abandoned digital-echo; old lookup metadata is retained. Any style recommendation text, editor project default or migrated state referring to the old digital echo/whale idea must be reviewed by its respective owner before release. The original asset provenance entry should use the same approved source path (no new copyrighted assets).
