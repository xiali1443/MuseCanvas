# Third-party notices
MuseCanvas is an independent project. Open-source runtime components are incorporated under their own licenses; these notices do not grant a license to the original MuseCanvas code or art.

| Runtime dependency | Version | Upstream / license |
|---|---:|---|
|Vue and @vue runtime packages|3.5.48|https://github.com/vuejs/core · MIT; [notice](licenses/vue-MIT.txt)|
|Three.js|0.187.0|https://github.com/mrdoob/three.js · MIT; [notice](licenses/three-MIT.txt)|
|gifenc|1.0.3|https://github.com/mattdesl/gifenc · MIT; [notice](licenses/gifenc-MIT.txt)|

Toolchain development dependencies: Vite 8.4.4, @vitejs/plugin-vue 6.1.2, TypeScript 5.8.3, vue-tsc 3.4.3, Vitest 5.1.2, @types/three 0.187.0. Exact transitive versions are locked in package-lock.json. Development dependencies are not shipped as runtime dependencies. Any additional runtime component introduced later requires license review, appropriate attribution, version lock and actual usage verification.

No external paid AI, commercial music, proprietary brand assets or online source media are distributed. Original static artwork and procedural graphics generated for the project are catalogued in ASSET_LICENSES.md; original demo music synthesized by src/audio/demo-synth.ts.
