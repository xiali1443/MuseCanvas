# MuseCanvas v0.8 · Editing comfort, lyrics and real timeline controls

This stage improves the existing editor without creating a different project model.

- Native project guide, focus management and scoped shortcuts for save, undo/redo, delete and playback. User input fields, IME composition and dialogs keep normal editing behavior. A manual save restores lost button focus rather than stealing focus from another active control.
- Real fullscreen stage and safe-area overlays (overlays are not exported). Responsive layout reduces tools on smaller screens without pretending that every professional desktop operation fits inside a phone.
- Local raster drop uses the same bounded image decoding as file import, rejects multiple/invalid files and external URI drops with clear feedback; no implicit external image fetching.
- Actual local audio features provide energy-interval candidates and measured spectrum-based palette hints, without inventing verse/chorus/tempo data. Editable loop region uses the same real transport and history; playback entering a loop now synchronizes the visible playhead immediately. Timeline zoom uses a common timeline coordinate for tracks, ruler and loop, while labels remain pinned.
- Actual LRC import validates UTF-8 and time tags/offset, rejects invalid or oversized sources, binds a real local lyric asset to the actual text layer, preserves an empty prefix, and renders fade/slide/static behavior. Reduced motion suppresses decorative transitions without fabricating lyrics. Save/reopen/portable project and explicit undo/redo use original content and actual asset hashes.
- Clear error/notice handling and retry paths protect the user's current project and preserve prior data when storage or import fails.

## Real corrections found by independent QA

C1 exposed actual save-focus loss and uncommitted-field reset after keyboard save warning, and an external URI drag that a browser declined before dispatching a drop event so the rejection lacked explanation. C2 restored real keyboard focus, bound title draft and preserved still-focused field/selection after warnings; external text/URI hover gives an explicit local-only notice while keeping drop rejected; app fullscreen Escape is handled when the key event is available. C2 then exposed an initial out-of-loop visible playhead sample before the first RAF, although audio looping was valid. C3 synchronizes on actual transport seek and play success, and the same strict initial-sample checks pass in the actual recorded C3 risk test.

## Verification boundaries
Browser/headless software evidence is not physical device performance. Actual native browser 200% zoom capability is unverified in this execution environment; responsive CSS viewport and DPR pressure tests are separate. Headless native fullscreen and keyboard behavior are not certification of a physical keyboard/display. The injected IndexedDB quota transaction failure validates rollback logic; it does not prove a real drive can be exhausted on demand.

## Independent stage gate
Frozen C3: 386/386 root unit tests, 9 actual UX groups passed, 0 failed, 1 native desktop 200% group unverified; the separate accurate 683×384/DPR2 layout pressure test passed. The strict UX script records INCOMPLETE because of that unverified native capability. The same frozen build passed full actual LRC and timeline real-PCM zoom/loop supplements, including first playhead samples in range and exact canvas resize restoration. There are no unresolved P0/P1 product defects in the tested scope. [Independent technical QA](qa/v0.8-technical-report.md).
