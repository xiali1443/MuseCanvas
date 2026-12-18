# v0.1 Editor Mechanics Lab

This is a small **isolated technical probe** (not the approved app UI, not an illustrative mock released as functioning product). The visual fixture is deliberately neutral. It tests JSON-only state, typed transaction/history, viewport math, hit-test, direct manipulation, primitive keyframes and a simple deterministic Canvas2D entry with SVG editing overlay. It uses a local probe schema deliberately; production must import the shared contracts in `src/contracts/types.ts`.

## Reproduce tests

Node.js 24 was used; TypeScript 5.8.3. No editor framework, remote API, or paid service is loaded by this page.

```sh
npm_config_cache=/tmp/mc-editor-npm-cache npm exec --yes --package=typescript@5.8.3 -- tsc -p tsconfig.json
npm test
# Requires Python Playwright and Chromium executable:
CHROMIUM_PATH=/tmp/chromium python browser_test.py
```

To open manually after compiling: serve directory with `python -m http.server 18741 --bind 127.0.0.1` and open http://127.0.0.1:18741/; do not double click index.html (module/file origin restrictions). Browser test launches its own in-process loopback HTTP server, including generated JS. Screenshots and raw evidence are in `evidence/` (local artifacts); actual verified result is copied to `RESULTS.json`.

## Scope

The probe's direct manipulation uses native pointer events and stable compensation for zoom, no GPU-renderer integration. All shapes and text visible are internal synthetic fixtures; no music was analyzed or reproduced, no flagship scene was tested, no actual exported media or saved projects are claimed. Keyboard/multi-layer and mobile paths verified only as specified in results; not complete accessibility certification or physical-device tests. In the production editor, canvas rendering and keyframe evaluation must use the shared renderer and contracts, while the SVG interaction overlay and history are separate.
