# MuseCanvas v0.3 · Independent project editor milestone

This release expands the real local workflow, not the final six runtime
templates. It follows v0.2's real audio analysis and WebGL2 technical preview.

## New

- Editable layer transforms with pointer and keyboard operation, group selection,
  alignment and snapping, reorder/lock/visibility, atomic undo and redo.
- Image and text layers, editable keyframe timeline and five easing modes.
- Adjustable, collapsible editor side panels and timeline; artwork-only view.
- Browser-local IndexedDB project snapshots, verified asset bytes, transactional
  save, autosave, last-good recovery, competing-tab conflict detection and copy.
- Portable `.musecanvas` project bundle with binary asset digest and validated JSON,
  allowing an independent import and reopen rather than a reference to cached data.
- Six approved static art concepts: Luminous Reef, Afterglow Highway, Bloom Within,
  Under Two Moons, Starry Reverie and Vinyl Memories. The legacy whale is still
  the only enabled actual scene at this milestone. Inactive concepts and effects
  cannot be imported as playable projects.

## How to run

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run preview
```

No server account or paid API is needed. Use the local preview URL; do not
open the bundled JS via file://. User-uploaded music and images stay local.

## Verification and boundaries

Root clean snapshot: 133/133 unit checks, strict types, production build.
Independent browser and report: see [technical QA](qa/v0.3-technical-report.md).
Physical disk exhaustion and physical GPU performance are not claimed verified.
The v1.0 score and complete-template quality gates remain open.
