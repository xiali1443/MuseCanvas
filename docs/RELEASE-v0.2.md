# MuseCanvas v0.2 · Core technology and real creation flow

This is the core engineering milestone, not the final flagship art or the v1.0 product. The user approved Aurora Atelier B; template art continues to evolve in response to feedback. The two-stage art selection and all rejected concepts are documented in design/DECISIONS.md.

## Actual capabilities
- A real browser application with B identity, home artwork preview, local image/audio upload, optional analysis, synthesized original demo, responsive basic editor, real timeline playback/seek and audio features.
- Core renderer supports ordinary image and text composition plus a **provisional** independently deformed whale mesh and canyon background, with separately animated tail/fins, light, fish and particles. It validates the GPU/scene pipeline, not final art subject or style. No pre-rendered video.
- Rain, fireflies and moving light are genuine parameterized effects with separate layers and real changes/visibility; low motion, quality settings, deterministic timeline.
- Actual PNG/JPG and multi-frame GIF using the same renderer and local PCM feature sampler; progress/abort path, audio-free GIF clearly labeled. Independent fixture pixel/decoding evidence.
- Editor root error handling and actual context reloading, local-only audio Worker, no default AI model or required cloud services.
- Full professional layer transforms/keyframes/text/restore, all 6 final templates, 15 effects, local AI assistant and remaining media features follow their milestones. Nonfunctional template art displayed as concept/development only. Do not claim finished capability.

## Verification
Frozen C3: 94/94 root unit tests, strict TypeScript and production build passed. Independent C2 actual user-entry regression recorded 54 successful checks, with mobile screenshot rounding and stale error badge investigations; independent C3 targeted 8/8 passed, including actual native framebuffer mobile measurements, context loss/recovery with old error cleared and pixel-identical viewport, and 1920×1080 PNG decode after recovery. The unchanged C2 core paths plus C3 targeted fix were independently checked, not a new exhaustive 62-unique-case count. Actual sampled normal animation/seek frame luminance changes remained below the 0.10 regression threshold, with capture gaps disclosed. Browser software GPU measurements are not real hardware 60fps assurance. Original soundtrack synthesized in code, no licensed commercial music. See docs/qa/v0.2-plan.md, QA reports, licenses and source.

Runtime freeze: JS SHA256 `1dd7cbf0d141b1c3c934d09c955ef8f3e7d687246b6eb25b45a1fa05949b0cf1`; CSS SHA256 `ffd9d25b5441871db8efe235ee4eb95d59216497ac01eb4794724ad5ae2b8895`. See [independent final C3 report](qa/v0.2-technical-report.md). The author has selected the revised luminous marine-life and original painterly starry night concepts for future independent motion/art implementation. The actual v0.2 scene remains a provisional canyon/whale technical preview, not the selected final ocean art.
