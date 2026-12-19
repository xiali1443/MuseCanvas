# Asset provenance and cost
Only original concept/static AI art, programmatically generated visual/textures and internally synthesized demonstration audio are planned. No AI-generated videos, externally licensed commercial music, brand marks or unauthorized third-party artwork. No user songs/images are included in public source/demos.
| Asset | Origin | Purpose | Permission/reuse | Review |
|---|---|---|---|---|
|Brand marks, UI mockups|Original programmatic design|v0.1 concept, not final lock|Project-authored; public after project authorization|Pending visual decision|
|Six template concepts|Original static artwork, created for this project|Creative exploration; not a shipped animation|Reuse as reference or thumbnails only after selection and review|Pending; per-file record by creative agent|
|Audio fixtures|Original deterministic synthetic signal|Algorithm verification|May distribute original fixtures; not commercially licensed songs|Algorithm fixtures and demo verified by audio agent; see docs/audio-architecture.md|
|Dependencies|Upstream open-source packages|Runtime/build|Record exact versions and upstream license in final inventory|Pending module review and lockfile|

Generation rule: choose visual concepts first. Derive reusable background/subject/texture assets from approved directions; no mass generation at random. Save prompt, output name/hash, creation method, intended layer/scene, original source, allowed public-use assessment, review. Art generation alone does not prove dynamic template; animation is real procedural geometry/shaders. Record image generation only when actually made. Every bundled asset reviewed before public push.

- Verified original generated example music **潮汐之间 / Between Tides**, source function `src/audio/demo.ts`, 30s, stereo WAV, 96 BPM. Synthesized entirely in code, no external music or recordings; no user-private samples.
- Detailed per-template concept origin, prompt and files: `design/template-concepts/manifest.json` and `PROMPTS.md`. v1/v2 concepts remain exploration, especially rejected art 1/4/5. Original static design/reference only; not an AI video or animated functional product.

## v0.4 runtime artwork

The original three approved art directions become independent runtime scenes,
not full-screen animated concept images:

- Luminous Reef: generated subject-free environment and original isolated RGBA manta and jellyfish; independent geometry, fish school, tentacles, sea fan and GPU light. Provenance and exact asset hashes: `src/assets/scenes/luminous-reef/manifest.json`, technical detail `docs/renderer-luminous-reef.md`.
- Afterglow Highway: synthesized road/markings/poles/car with static original valley and cirrus layers. Texture/source construction recorded in `experiments/highway-bloom/`. Procedural camera perspective and road movement.
- Bloom Within: original concept segmented into 19 separate petal/stamen layers with individually anchored deformation; original hidden surface guard pixels and independent particles. Layer masks, origin and hashes recorded in `src/assets/scenes/bloom-within/petals/manifest.json`, generation in `experiments/highway-bloom/`. The retained fully 3D prototype is design process evidence, not default output.

Only the scene modules actually integrated and independently verified are enabled.
All public fixtures are synthetic; private music/audio/video is never bundled in
the source repository.

## v0.5 additional scenes and effects

- Under Two Moons: original v10 concept, subject-free galaxy sky, alpha
  terrain/person plate and two independently prepared crater maps. Provenance
  in `src/assets/scenes/two-moons/manifest.json` and
  `docs/renderer-two-moons.md`. Runtime shader resolves analytic spherical
  illumination and independent movement; no footage or astronomy photo reuse.
- Starry Reverie: original painterly concept, independent derived motion and
  light maps in `src/assets/scenes/starry-reverie/maps.json`.
  `docs/renderer-starry-reverie.md` records actual separate region validation.
  v1.1 selected D (“星夜·湖上沉浸”) is original generated static art from a
  descriptive prompt, not the user's reference screenshot. Exact source SHA
  and provenance: `design/template-concepts/v11/manifest-starry-v11.json`;
  new independent hand-authored masks and stroke/halo data maps:
  `src/assets/scenes/starry-reverie/maps-v11.json`. The original v6 concept
  and its maps remain archived. v1.1 runtime/comfort QA is separate from
  static art approval.
- Vinyl Memories: original programmatic geometry, generated wood and brass
  texture/material, record label/sleeve art generated in
  `src/scenes/vinyl-memories/generate_art.py`. Optional user cover stays local.
- All fifteen effects: original programmatic particles/shaders. Ripple and
  edge glow sample the user's underlying local project frame, not external art.

Actual bundled runtime licenses are in `public/licenses/`; source copies are
in `licenses/`. Dependency versions are exact in package-lock.json. Upstream
dependency licenses do not grant or imply a license for this project's original
artwork or source. Private user media is not distributed in any public version.
