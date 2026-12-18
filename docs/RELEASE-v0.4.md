# MuseCanvas v0.4 · First three actual flagship visual scenes

This milestone replaces the default early whale preview with the approved
Luminous Reef art direction. The former whale template remains compatible
with saved projects and is available through an explicitly labeled legacy
entry. No existing persisted scene ID silently changes meaning.

## New actual scenes

- **夜海生灵 / Luminous Reef** — independent deformable manta, two jellyfish,
  separate tentacles and fish school, small sea plants, localized lighting and
  floating particles. Original subject-free scenery with isolated transparent
  subject art.
- **日落公路 / Afterglow Highway** — depth-projected road geometry, animated
  lane texture and markers, independent roadside poles/reflectors and vehicle,
  original landscape and cloud layers, localized audio-responsive lighting.
- **花的独白 / Bloom Within** — 18 individually deformable petal layers and
  separate stamens, with independently moving pollen and localized reverse-light
  response. The original 3D approach is retained as documented design evidence.

Three other approved concepts are still static-only in this release, until
their individual runtime modules complete formal integration and QA. The
gallery only offers genuinely active scene buttons. All new scenes use the
same project, time, local audio, layer, save/restore and export architecture.
Absolute seek is deterministic; reduced motion freezes intrinsic scene movement
and music response while preserving explicitly authored parameters/keyframes.

## Versioned integration

ScenePool prepares scene resources atomically; stale asynchronous preparations
cannot overwrite the latest selection. The registry maps actual scene modules
to parameter descriptors. Gallery selection, new-project selection and in-editor
template change now use the actual stable template ID. Template switch is an
undoable authored operation, including cleanup of incompatible prior parameters,
tracks and mappings; a failed asset load is made explicit, and Undo restores
the previous project.

See [technical source](renderer-v04-plan.md), [runtime integration](renderer-v04-integration-plan.md),
[art provenance](../ASSET_LICENSES.md) and [independent QA](qa/v0.4-technical-report.md).
This is an intermediate milestone, not the final 92/100 product acceptance.
