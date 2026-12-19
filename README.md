# MuseCanvas · 让声音，有自己的形状
Give Sound a Shape.

An original local-first AI-assisted dynamic music visual creation studio, with six actual default templates, fifteen composable effects, a full professional editor and a quick creation mode that shares the same editable project. v0.9 adds actual song-specific visual recipes, optional separately approved text and static-image model APIs, and true editable audio-responsive custom picture creation. All core creation and media export remain available offline; no mandatory paid service. The legacy whale remains for early project compatibility, not a seventh current template.

- [Product scope and milestones](PRODUCT.md)
- [Architecture](ARCHITECTURE.md)
- [Core data contracts](DATA_CONTRACTS.md)
- [Agent ownership](AGENTS.md)
- [Stage tasks](TASKS.md)
- [Asset provenance](ASSET_LICENSES.md)
- [QA status](QA_REPORT.md)

No AI video generation. Local music and images remain local by default. Real audio analysis, real procedural render, structured editable commands. No account, server or required paid API. The Aurora Atelier interface and six artwork directions have received user approval. Rendered templates are enabled only after real implementation and testing.

## v1.1 · perceptible motion and a new Starry Reverie composition

This update focuses on visual presence, not additional unrelated features. Starry Reverie uses the user-selected D lake composition, with separately authored sky-flow, star-halo and water-reflection motion fields and protected trees, village, horizon and boats. Under Two Moons has more readable near/far motion and galactic texture flow; Bloom Within has clearer independent petal wind and pollen movement, with the C1 seam defect corrected. Existing project IDs, scene controls, audio isolation, reduced-motion support, local creation and exports remain compatible.

- [Perceptual motion plan](docs/qa/v1.1-perceptual-motion-plan.md)
- [Actual C1 findings](docs/qa/v1.1-perceptual-c1-report.md) and [C2 moon/flower retest](docs/qa/v1.1-perceptual-c2-two-scenes-report.md)
- [D Starry Reverie actual C3 visual evidence](docs/qa/v1.1-perceptual-c3-starry-D-report.md)
- [C3 targeted functional regression](docs/qa/v1.1-targeted-functional-c3-report.md)

The frozen C3 technical candidate has 473/473 unit passes, strict type/build and 63/63 actual targeted functional checks, including all changed-scene parameters, four export ratios, animated GIFs and same-project editor/history/recovery. The v1.0 independent score is historical, not a newly calculated v1.1 score; remaining capture cadence and narrow-screen perception uncertainties are disclosed in the individual report. Formal remote release is determined by the actual Git tag, not a planned version name.

## v1.0 local-first studio

The v1.0 source and runtime contain all six approved dynamic templates, fifteen composable effects, a professional editor and a quick studio that operate on one editable project. A user can start from their own music, keep analysis on-device, optionally approve a configured text-model request and separately approve an image request, then edit the resulting static image and programmatic animation. Core creation remains offline. No model key, account, or paid endpoint is required by default.

The final C2 executable corrects an independently observed weak, high-authored meteor response while preserving the normal/default, silence and reduced-motion rendering paths. The candidate's current actual evidence is indexed in [QA_REPORT.md](QA_REPORT.md) and [the release notes](docs/RELEASE-v1.0.md). Physical display FPS/VRAM, actual end-to-end hardware audio/video latency, real paid providers and native desktop zoom limitations are documented, not assumed. The final release tag and independent score are separate verified release records; an untagged checkout must not be represented as a confirmed publication.

To start an already built local runtime, unzip and use `start-preview.cmd` on Windows with Node.js 22.12+, or `node scripts/preview.mjs` on any supported desktop. Open `http://127.0.0.1:4174`. For source development use `npm ci`, `npm test`, `npm run build`. See [deployment and local data/privacy](docs/DEPLOYMENT.md).

## v0.1 technical verification
```bash
npm ci
npm run typecheck
npm run test:contracts
```
The v0.1 tag preserves concept exploration and independent technical experiments.

## v0.2 actual core workflow

```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Open the loopback URL shown by the development or preview server. Production static output is dist/. The optional local preview launcher serves dist at http://127.0.0.1:4174, requires Node.js 22.12+ and binds loopback only. Windows: double-click start-preview.cmd. Use an HTTP origin for Vite JS modules, not file://. See docs/RELEASE-v0.2.md for actual capabilities, limitations, and technical art preview status.


## v0.3 local editor

- Real canvas transforms, snapping, multi-selection, layer ordering, visibility and lock, with reversible transactions.
- Five keyframe easing modes, timeline editing, and real image/text composition.
- Local IndexedDB snapshots with transactional persistence, recovery copy, conflict handling, and portable `.musecanvas` files.
- A static, approved concept gallery for the six planned flagship scenes. The legacy whale demo was the only runnable scene in v0.3.
- [Storage design and limitations](docs/storage-v03.md). Visual and independent regression results are documented per release.


## v0.4 real flagship integration

- Three approved visual compositions are now real-time scenes: 夜海生灵,
  日落公路 and 花的独白. Gallery, editor selection and export share their
  actual scene IDs, geometry, local audio and animation.
- Time, layer identity, authored parameters and project recovery remain
  deterministic. Reduced motion stops intrinsic time/music animation
  without discarding explicitly authored settings.
- Old whale files retain their original renderer, and the archived concept
  themes are not presented as playable new templates.
- [v0.4 release notes](docs/RELEASE-v0.4.md) and
  [independent technical evidence](docs/qa/v0.4-technical-report.md).


## v0.5 six actual templates and fifteen effects

- Six approved scenes are now genuinely selectable and editable, including
  the two-moon, painterly starry coast and vinyl turntable modules.
- Real audio-driven image overlays and two underlying-frame sampling effects,
  custom feature mappings, blend modes and local vinyl cover binding.
- The active capability registry and shared renderer are the source of truth
  for preview, projects and real media export. See [v0.5 release notes](docs/RELEASE-v0.5.md),
  [independent QA evidence](docs/qa/v0.5-technical-report.md) and
  [optional static deployment](docs/DEPLOYMENT.md).
- The full AI assistant and extended export UI remain future-stage work in
  this tag; see version changelog, rather than treating all experiment modules
  as production features.

## v0.6 editable creative assistance

- Local rules parse concrete Chinese visual changes into validated, editable transactions with real before/after frames and explicit confirmation. A single undo restores the transaction.
- Optional user-configured model endpoint uses a separately approved exact request; no default paid service. Local mock verifies the protocol, not an external model’s actual quality.
- Corrected a real canvas text-backing resize and reopen defect; independent same-time replay is now pixel-identical. [v0.6 release notes](docs/RELEASE-v0.6.md) · [Independent QA](docs/qa/v0.6-technical-report.md).

## v0.7 extended export

- Real animated WebP, including 15/30-second presets and format-specific bounds.
- Self-contained offline HTML music card, explicit opt-in for the complete local audio source, and real playback, seeking and restart.
- Actual native PNG/JPG/GIF, progress/cancel/retry, save and reopen regression. [Release notes](docs/RELEASE-v0.7.md) · [Independent QA](docs/qa/v0.7-technical-report.md).

## v0.8 editing comfort and real lyrics

- Native guide, scoped keyboard shortcuts, accessible focus restoration, true fullscreen and safe guides, responsive editor layout and local picture drop.
- Actual audio-energy story and editable loop region, exact timeline/ruler zoom, real LRC lyric asset parsing/rendering, history and portable restoration.
- Independent C3: 9 actual UX groups pass, 1 native desktop zoom capability unverified, zero product failures; complete real LRC/resize and audio zoom/loop supplements passed. [Release notes](docs/RELEASE-v0.8.md) · [Independent QA](docs/qa/v0.8-technical-report.md).

## v0.9 song-specific artwork and Quick Studio

- Real local audio feature profile, separately confirmed configurable model and image requests; actual validated images become editable layers and sound-responsive effects.
- Same-project quick and professional workspaces, shared history, playback, editing and output; local default templates remain available without any network service.
- Actual 40/40 independent functional groups on C5, real 30-minute continuous run and measured short software checks; explicit unverified physical and software-clock limitations. [Release notes](docs/RELEASE-v0.9.md) · [Song/Lite QA](docs/qa/v0.9-song-lite-report.md) · [Stability QA](docs/qa/v0.9-stability-report.md).
