# AI-assisted creation and engineering evidence

This project is an AI-assisted engineering and design collaboration, not a
claim that its human owner hand-wrote every implementation. Distinguish
three types of evidence.

| Role | Contribution | Evidence |
| --- | --- | --- |
| Project proposer / human owner | Defined product goal (music visual creation), prioritized actual rich visuals and editable controls, requested no AI video generation or default paid model service, reviewed and explicitly chose the Aurora Atelier design and final artwork directions, directed iterative refinements and accepted/rejected concepts. | Original product brief translated into PRODUCT.md, design/DECISIONS.md, dated design/preview history. |
| Native development agents coordinated by the assistant | Proposed technical paths, generated original static concept references, separated usable materials, programmed Vue/TypeScript/WebGL2 scenes and layers, genuine audio analysis, local storage, rendering and media functions; integrated incrementally and repaired independently observed defects. | Source history, module docs, actual render screenshots and tests. |
| Independent QA agents | Reproduced the actual application from frozen build, exercised real controls and outputs, recorded unsuccessful checks and limits, re-ran same thresholds after fixes, provided release gate evidence. | docs/qa/ and corresponding evidence hashes; never inferred a production pass from a static concept or module alone. |

## Technical route selection

Original static artwork may be generated for approved visual direction and
separate texture layers. We deliberately avoid AI-generated finished videos in
the application and product demonstration: deterministic local motion is
editable, reproducible, inexpensive to iterate, can adapt to arbitrary user
music and supports explicit time/parameter control. The actual video is a
recording or real program output of the product, not a generated representation
of a feature that does not exist.

1. Design references → human selection → independent source artwork and
   original static textures → separate procedural geometry/particles/shaders.
2. Local image/music upload → real audio feature analysis at absolute time →
   evaluated parameters and audio mapping → one actual compositor for preview
   and export.
3. Local rule assistance → typed proposal → validation → real visual
   before/after preview → explicit local apply → one undoable transaction.
   Optional external model integration is not default; its actual service tests,
   configuration and limitations belong to its own stage report.

## Proposals and review history

- Three original product design alternatives were compared. The owner chose
  B / Aurora Atelier and asked for deeper aesthetics rather than generic UI.
- Marine theme shifted from the early whale technical preview to fewer,
  independently animated marine organisms. The whale renderer was retained
  as a compatible legacy file format, not substituted silently.
- The owner explored fractured planetary concepts and ultimately rejected
  the fracture direction, chose complete dual moons and realistic starry sky.
  Painterly starry-coast theme replaced digital/CPU imagery.
- Product review prioritized genuine motion over screenshot quality alone,
  revised too-flat or harsh motion, preserved the original visual direction
  when parameters were fixed. Examples: v0.4 reduced road motion not sufficiently
  reduced; C2 tiny particle maximum did not meet predetermined full-frame
  coverage; C3 corrected upper-range response only, actual default frame hashes
  preserved. See actual QA report rather than claiming intuition was proven.

## Milestone and safety discipline

Exact version tags and source hashes are recorded in the changelog and QA.
Real user interaction tests were performed separately from development.
An accepted intermediate milestone is not the same as final 92/100 product
acceptance, actual physical hardware certification, or user adoption data.
No real user research metrics, hardware FPS, actual paid model provider behavior
or private audio rights are inferred without direct evidence. Do not include
private messages, user media, account credentials or private task configuration
in the public repository. Specific agent runtime model identity/effective
reasoning should not be asserted without a verifiable observation.
