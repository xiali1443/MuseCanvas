# MuseCanvas v0.6 · Editable creative assistance

The local-first editor now exposes the actual creative assistant. It turns explicit Chinese instructions about visual effects, scene, numeric parameters, time ranges, keyframes, music mapping, text and canvas composition into typed operations using the same validated project model. The default is a local rule-based engine, not an LLM.

## User workflow
- Open 创作助手, describe a concrete modification or select a supported suggestion.
- Read the warnings, independent operation differences, and actual same-time before/after render. Reject ambiguous or conflicting requests; if only part is understood, apply only after explicit partial confirmation.
- Apply one validated transaction. Every change remains editable in the normal layer inspector and timeline; one undo/redo restores the complete transaction.
- Optionally configure your own compatible Chat Completions endpoint, model and ephemeral key. View destination, exact body and potential cost/privacy consequences before separately confirming a single request. No default model, required payment, automatic fallback, automatic retry, or credential persistence.

## Visual correctness repair
Independent C1 observed a real text region mismatch after landscape→portrait→landscape reflow and reload despite identical saved project content. Canvas texture dimensions now allocate a new backing texture and dispose the previous allocation when dimensions change, preserving same-size caching. C2 root unit tests explicitly cover A→B→A texture identity and same-size content update. The exact native image after the reproduced C2 reflow and reopening is pixel-identical in the targeted regression.

## Limits
The optional protocol is tested with a local controlled mock, not an actual third-party provider, model intelligence, billing, or retention policy. AI-assisted editing does not generate video or imply that the local rule engine is a language model. All six default templates and legacy compatibility remain.

## Independent gate
Frozen C2 passed 52/52 local-product instructions and 8/8 controlled loopback model protocol cases; all four groups passed actual saving, portable download, and reopening. 306/306 root unit tests, strict typing and the build passed. The first C1 failure was retained and C2 replayed at the same native image threshold, with zero changed pixels. See [independent report](qa/v0.6-technical-report.md).
