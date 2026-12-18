# 06 黑胶时代 · Vinyl Memories
This is a **scene-module development probe**, not a product entry point or a claim that the editor release has activated the template. The probe imports the actual module and production LayerCompositor. It does not display the concept artwork.

## Reproduce
```sh
npm run typecheck
npx vitest run --config vitest.config.ts tests/renderer/vinyl-memories.test.ts
python experiments/vinyl-memories/verify.py
```
The browser probe uses Python Playwright, NumPy, Pillow and Chromium, with a local temporary Vite server. Set `MUSE_CHROMIUM` to an installed Chromium executable (default `/tmp/chromium` in the development environment). It uses headless SwiftShader in this development check; this is not a device FPS result. A separate integrated/editor QA gate is required before public activation.

## Art and implementation
- Approved visual reference: `design/template-concepts/06-vinyl-memories.webp`. Runtime never loads the reference image.
- True 3D plinth, separate deck, platter, record, spindle, dial, cueing lever, record sleeve, articulated tonearm, turntable isolation feet, and machined details. All 3D models and material shaders are generated in TypeScript/GLSL.
- Physical arm sweep: fixed tonearm pivot and effective length; solve circle–circle intersection with the playable groove radius determined by actual timeline duration. A missing duration leaves the arm at its outer track, not fake progress. The stylus tip contacts the record top in this idealized geometry. The virtual player does not make a claim about actual vinyl groove mastering/pitch or acceleration. Changing discrete RPM while stopped changes the absolute-time orientation; pause/seek/exports are repeatable, with no hidden transport history or fabricated coast-down.
- Real turntable RPM settings in normal mode. The v0.5 reduced-motion contract freezes all autonomous channels at their initial pose: platter angle, stylus outer-groove position, dust and daylight drift, and built-in audio response. Explicit authored parameters and cover bindings remain active. In normal mode dust and daylight drift are independent ambient motion, and imported audio contributes low/energy measurements to a small bounded warm-light lift; no audio APIs, audio playback, synthetic beat triggers, or internet request from this module.
- Actual square custom cover on sleeve and circular record label uses center-cropped image material with alpha fallback. It is the authorized image decoded by central Assets; this scene never mutates or disposes it.
- Actual private depth and soft shadow render passes, analytic anisotropic groove and multi-scale brushed-metal roughness, reflected virtual rectangular window and interior fill, real near-camera perspective. Landscape/square uses an intentionally cropped album jacket at the right; 4:5/portrait repositions the full jacket below the turntable. The primary record remains wholly inside the frame for all four ratios. Final visual polish replaced broad periodic faux grain with native-resolution quiet irregular walnut fibres and local growth variation; light is warmer with softer shadow penumbra/contact bias. This is an illustrative physically grounded model, not a photograph or ray-traced renderer.
- Runtime outputs the linear scratch layer through a private depth target and screen copy; final display conversion is the production compositor. GPU resources and the four bundled textures are disposed by the scene. Render-target precision and MSAA depend on actual WebGL capabilities.

## Assets and rights
All four static source maps are original project-created mathematical textures/graphic designs, reproducible with `src/scenes/vinyl-memories/generate_art.py` (NumPy, SciPy and Pillow; fixed seed). They are not photographs/stock artwork/AI videos/external album artwork. DejaVu Sans and DejaVu Serif are used **only to rasterize short original text** in two maps, not redistributed as font binaries; DejaVu Fonts license (Bitstream Vera-derived permissive font license) applies to the font source. The resulting graphics are original project art provided without third-party stock or commercial music content. The dependency Three.js and its RoundedBoxGeometry helper retain the existing project's dependency license. The browser probe's synthetic image is test-only and never ships as album art.

## Parameter semantics
| Control | Actual effect |
|---|---|
| RPM | 33⅓ or 45 configured rotation per minute in normal mode (reduced presentation freezes rotation) |
| Natural light | Scene sunlight intensity and soft dust visibility |
| Warmth | Warm-to-neutral direct and ambient color |
| Default label color | Default paper label tint only; never tint custom cover |
| Patina | Walnut, brushed-metal and record microtexture strength |
| Dust density | Real number of independent illuminated points |
| Audio response | Toggle/amplitude for true normalized low/energy brightness lift in normal mode (autonomous response frozen in reduced) |
| Sleeve visibility | Actual jacket meshes and analytic sleeve shadow shown/hidden |

`evidence/verification.json` reports browser output checks and numeric measures. Saved PNGs are actual canvas output. The current images reflect the final second-pass material and camera polish. Do not use them as evidence of integrated activation.

## Final isolated verification (actual run)
26 draws, 17/17 checks passed after v0.5 reduced-motion contract correction, in addition to the 9/9 mechanical/contract/framing unit tests. Tested 1152×648, 648×1152, 800×800, and 720×900 actual outputs. The baseline PNG SHA-256 was `4cbe321630014f927e01212ff72358924855e22b36c2d95deabd6c5f4f10d025`; both out-of-order seek and a roundtrip through alternate parameters/ratios gave exactly the baseline PNG bytes. Actual changed RGB mean in the custom cover samples was 43.06/255 at the rotating disk label and 35.88/255 at the jacket. Mean absolute luma response at full normalized audio was 0.729/255 in normal motion, exactly 0/255 in reduced motion; audio response 0 gave byte-identical quiet/loud output. Across actual audio feature values 0/1 and timeline times 7.37/84.43 seconds, the reduced scene gave byte-identical PNGs, including fixed physical pose, lighting and particle coordinates. Explicit authored light adjustment and cover assignment still changed pixels. The normal-mode baseline remained byte-identical to the approved second-pass output. After disposal the measured GL geometry/texture counts were both zero, with zero borrowed-cover disposal events. No browser console/page errors, GL errors, or external requests. These results are isolated module + compositor checks, not an integrated editor or physical Windows-device performance certification.
