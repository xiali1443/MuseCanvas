# MuseCanvas · 让声音，有自己的形状
Give Sound a Shape.

An original local-first AI-assisted dynamic music visual creation studio, designed as the creator-side complement to 《一年，听成一天》. Static visual exploration and technical experiments (v0.1) are in progress; no production app is claimed yet.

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
The current public contracts, standalone experiments and browser proof are independent of final UI choice. They are not a full application; production build/launch follows v0.2.
