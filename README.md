# MuseCanvas · 让声音，有自己的形状
Give Sound a Shape.

An original local-first AI-assisted dynamic music visual creation studio, designed as the creator-side complement to 《一年，听成一天》. v0.2 provides the real local core workflow with a provisional first renderer; full professional editing, final visual templates and the remaining features remain under development.

- [Product scope and milestones](PRODUCT.md)
- [Architecture](ARCHITECTURE.md)
- [Core data contracts](DATA_CONTRACTS.md)
- [Agent ownership](AGENTS.md)
- [Stage tasks](TASKS.md)
- [Asset provenance](ASSET_LICENSES.md)
- [QA status](QA_REPORT.md)

No AI video generation. Local music and images remain local by default. Real audio analysis, real procedural render, structured editable commands. No account, server or required paid API. Explicit user approval needed for first design selection before final art/UI.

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
