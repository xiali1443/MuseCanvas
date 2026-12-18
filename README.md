# MuseCanvas · 让声音，有自己的形状
Give Sound a Shape.

An original local-first AI-assisted dynamic music visual creation studio, designed as the creator-side complement to 《一年，听成一天》. v0.4 extends the local editor with the first three approved actual dynamic scenes, while retaining editable layers, keyframes, undo/redo, local autosave, recovery and portable project files. Three remaining approved concepts are still static references in v0.4. The legacy whale scene remains compatible with earlier saved projects.

- [Product scope and milestones](PRODUCT.md)
- [Architecture](ARCHITECTURE.md)
- [Core data contracts](DATA_CONTRACTS.md)
- [Agent ownership](AGENTS.md)
- [Stage tasks](TASKS.md)
- [Asset provenance](ASSET_LICENSES.md)
- [QA status](QA_REPORT.md)

No AI video generation. Local music and images remain local by default. Real audio analysis, real procedural render, structured editable commands. No account, server or required paid API. The Aurora Atelier interface and six artwork directions have received user approval. Rendered templates are enabled only after real implementation and testing.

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
