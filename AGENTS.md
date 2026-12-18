# MuseCanvas collaborative project contract
The product is a local-first AI-assisted music visual creation studio. User approval of the first visual direction is required before committing production UI/style or mass-generating final artwork. Initial concept images and prototypes are not shipped functionality.
- Root owns architecture, contracts, package setup, product scope, integration and Git tags. All modules coordinate on src/contracts/types.ts.
- Design agent: design/, src/theme/, src/assets/brand/art.
- Editor: src/editor/, components/, timeline/, layout/, store/; tests/editor.
- Renderer: src/renderer/, scenes/, effects/, shaders/, materials/; tests/renderer.
- Audio: src/audio/, analysis/, audio-mapping/; tests/audio.
- AI/export/storage: src/ai/, export/, storage/, project/; tests/ai, export/project.
- Independent QA: qa/, tests/acceptance/, browser/, performance/, docs/qa/; no business logic changes.
- No public push until specific repository approval; root exclusively handles version tags and remote verification. No private data or music, credentials, vendor-generated video or live user history in source. Never silently hide push failures. Never invent test results or user research.
- One authoritative project revision, JSON-only commands, fixed-time renderer, real PCM features. Neither arbitrary AI JS nor untrusted imported code is allowed. Test changed behavior through real user entry point and state limits. Avoid UI shell claiming functions not implemented.
- Use scoped changes, no edits outside ownership without coordination. Concept prototypes under design/ or experiments/. Preserve actual screenshots and proof, but keep large transient logs/evidence outside tracked source. Independent QA may reject quality.
