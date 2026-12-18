# Core data contracts v0.1
Authoritative TypeScript declarations: `src/contracts/types.ts`. Runtime project validation and descriptor checks are mandatory at boundaries. No module may silently redefine public shapes.

| Entity | Meaning |
|---|---|
|Project|schemaVersion 1; stable id; nonnegative revision; canvas size/background; duration in seconds; asset catalog; ordered layers; keyframe tracks; audio mappings; timeline loop|
|Asset|local/builtin image/audio/lyrics metadata; IDs only. Files resolved via controlled AssetResolver, not network URLs. Blob external to manifest.|
|Scene / Layer / Effect|scene template at bottom, images/effects/text overlay; stable ID, visibility, locked, logical transform, blend, [start,end), typed registry parameter bag; procedural seed.|
|AudioFeatures|t seconds; energy, low, mid, high, onset, beatPulse 0..1; 32 bins log 40..10kHz. Silence → all zero; no fake pulse.|
|AudioAnalysis|decoded duration, sampleRate; actual packed PCM-derived feature frames with declared stride and step, waveform downsampling min/max with stepSec. Frame stride 38 [energy,low,mid,high,onset,beatPulse,32 spectrum bins], step .02 s, analysis sample rate 24 kHz. low/mid/high are normalized independently to shared energy reference; bandBalance denotes power shares. Beats, BPM|null and confidence, high-energy candidates with confidence, band balance. Runtime/cache only; project holds ids/metadata.|
|AudioMapping|nonnegative bounded modulation amount and finite clamp; feature allowlist; target ref validated, numeric only, after keyframe evaluation; no mappings on booleans/strings.|
|Timeline and Keyframe|loop range, track targets layerId and allowlisted param/transform/text, sorted unique times; frame IDs unique; supported easing; nonnumeric/color discrete where needed.|
|AICommand|baseRevision, typed operations, summary/warnings/unsupported. Preview diff on copy, confirmation then commit only if revision matches. Reject unsupported operations and forged arbitrary keys.|
|ExportSettings|format, output size, exact start/end/fps, quality/motion, opt-in audio embedding; immutable captured Project, abort signal & actual encoder progress.|

### Coordinate/time semantics
- Stage origin top left, center-anchored layers; transform degrees clockwise. Canvas resizing: preserve relative position by default, width/height scale coherently; explicit preserve pixels option. Set stage aspect does not stretch images by default (fit cover/contain), safe area considered by renderer.
- Time from 0 to duration; export starts inclusive, excludes end frame to avoid duplicates. At explicit duration final preview samples the end state; visibility [start,end) for effects except explicit end-preview handling. All seek values clamped, no silent invalid NaN.
- Keyframes sorted; numeric lerp/easing, color interpolation explicitly sRGB and clamped; enums/boolean hold rather than illegal interpolation. Same project/time/audio/viewport/quality/motion/transport reproduces scene without random history. Audio feature/mapping amplitude, smoothing verified by independent fixtures.
- Renderer `prepare(project,signal)` after asset changes; `renderAt(input)` pure as to scene evaluation; `readFrame()` returns actual render canvas; `dispose()` stops GPU/CPU resources. No DOM editor handles included.
- Command transaction validate runtime data and expected revision before reduction; copy/validate, apply atomically, revision increments once even multi-op AI. Undo/redo restore authored content but issue a new monotonic revision (never restore a stale revision). Unchanged transaction returns no-change. Locked layer content cannot mutate except unlocking; deleting an asset validates references. On removal clear dependent tracks/maps/asset refs via explicit transaction semantics. No arbitrary assignment path.

### Registry responsibility
Root owns shared interfaces/validation; renderer owns registered real template/effect descriptor proposals and implementations. UI generates only supported controls; AI maps to same descriptors. Avoid dummy controls. Specific per-template design/final assets remain provisional until user approval. Validate key ranges, IDs, enum options, finite values and color formats at project import and command boundaries.

### Test responsibilities
QA verifies exact schema boundaries, illegal URLs/commands/IDs, missing asset detection, conflict revision, stable rendering, typed project roundtrip and actual exports. Agent modules may write adapter/PoC before approved formal UI, but not contradict contracts. Changes to shared contract require notification to all owners and updated QA; no divergent models.

### Fixed-time evaluation and transaction verification
`evaluateProjectAt(project, timeSec, audio, registry, motion)` resolves default and authored parameters, then keyframes, constrained single audio mapping per numeric property, and final visibility. Numeric ease and sRGB color interpolation are explicit. Reduced motion scales mapped modulation to 15% but retains authored values; renderers also limit intrinsic motion. `exportFrameTimes` is inclusive start/exclusive end, bounded number of frames. Dynamic export checks total pixel-frame budget (1.2 billion samples) plus codec-specific streaming limits at encode service.
`applyTransaction` deep-copies bounded finite JSON, exact per-op structural/range/registry checks before applying, validates final reference graph, commits one monotonic revision or returns unchanged. `previewAIPlan` refuses model-controlled asset upload/delete/audio change and other disallowed actions, validates against current revision; confirmation occurs in actual editor, not inside the validator.
Binary asset MIME, hash, decode limits and availability must still be checked by asset/import services; manifest validation does not by itself prove real file bytes or a safe encoder.

### Legacy preview / final template identity (v0.3+)
The v0.2 technical whale preview has persisted stable ID `deep-sea`; do not silently replace a saved whale project or invalidate old authored tracks. New approved luminous ocean ecology uses `luminous-reef`, and the approved starry painting uses `starry-reverie` (historical `digital-echo` and `shattered-orbit` were nonproduction concepts and remain inactive; `two-moons` is the approved intact double-moon concept). Only activated, genuinely implemented current template IDs appear as playable template choices. Legacy compatible preview may reopen with a clear legacy label. The validation context optionally supplies exact supported template/effect ID sets, used for production import and transaction validation; unknown/inactive IDs explicitly reject instead of silently drawing a different scene. Registry descriptor IDs remain stable across updates; new definitions added only when real controls exist.
