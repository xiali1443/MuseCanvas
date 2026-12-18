# MuseCanvas v0.7 · Real animated WebP and offline music cards

The shared editor export path now supports actual animated WebP and self-contained offline HTML in addition to PNG, JPG and GIF. Exports use the same editable scene, effects, timeline and true local music features as the preview; they are not pre-rendered marketing files.

- Animated WebP: actual frame-by-frame capture, independent timing schedule, budget validation, and native decoded result. It contains no sound. Choose 15 or 30 seconds, a bounded frame rate, dimension and quality; actual exported duration and frame count are verified.
- HTML music card: self-contained local markup with frame bytes and no required external resources; manual play/pause/seek/restart. Audio is omitted by default. Only if the artist explicitly chooses it, the full original local audio bytes are embedded, so the exported standalone file could expose them to its recipient. Playback uses the chosen range.
- All media encoding remains local; explicit limits prevent unexpectedly large jobs. Canceling real in-progress encoding produces no partial download, and retry can export again.
- Native PNG/JPG export captures the current frame at project dimensions rather than taking a screenshot. GIF remains actual multi-frame media. Existing project saving, history and reopening are preserved.

## Measurement boundaries
Independent tests use actual product UI, real native WebP/GIF/PNG/JPG downloads and independently decoded media, and genuine file:// Chromium playback with network off. The measured software audio-clock/frame synchronization is not a measurement of physical speaker, monitor or audio-device latency. No real user music is included in the public QA evidence.

## Independent acceptance
Frozen C1: 341/341 root unit tests and 14/14 actual product UI cases passed; three frozen batches shared the same exact 59 file hashes. 15/30-second WebP and HTML playback output, actual current-frame PNG/JPG, multi-frame GIF, real cancellation/recovery, actual portable project save and reload were verified. Maximum sampled software audio-clock/picture difference 71.421ms, within the predefined 80ms threshold for the tested case. [Independent technical report](qa/v0.7-technical-report.md).
