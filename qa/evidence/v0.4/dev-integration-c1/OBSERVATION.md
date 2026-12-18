Developer actual browser smoke C1 (before correction). Frozen v0.4 build was
tested via real UI. Luminous Reef passed fixed-time output, four ratios, real
PNG, reduced-mode checks. Afterglow Highway rendered and switched correctly,
but the reduced 3→7s full-canvas RGB MAE was **1.378602385520935** versus normal
2→6s MAE **1.6895629167556763**; respective changed pixel fractions
.3432511848341232 and .4066224328593997. This is too close to normal movement
despite time-scaling intent. Developer gate (reduced MAE ≤ .4 of normal, or .05)
failed. Stopping test was intentional; subsequent flower/effect checks were not
run in C1. Do not interpret summary.json as an all-pass result.

C2 correction freezes both road and flower intrinsic animation time and audio
input in reduced mode but preserves the author's explicit parameters and seed.
Independent scene module validation: same-seed strong-audio/different-time
reduced pixels exactly equal, author wetness/openness change still visible.
Production-entry C2 is separately independently tested.
