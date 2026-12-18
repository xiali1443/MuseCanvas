# Vinyl Memories – v0.9 C4 subtle audio-response extension

The approved composition, real 33⅓/45 RPM, actual-duration stylus tracking, light, room, cover art, camera, and existing default audio-response channel remain unchanged. In independent C3 T3 tests, true low-energy, high-frequency and strong-beat audio produced nonzero image differences but too little area above two RGB byte levels; peak and true silence passed. This is not a reason to reduce the original T3 gate.

Supplement only the actual shadowed, direction-dependent black-vinyl groove reflection, with no new geometry or render pass. The authored `audioResponse` default (0.3) and lower values have the original lighting path, including byte-for-byte arithmetic for zero supplemental gain. Above default, use a continuous gain multiplier `(response - 0.3) / 0.7` and a bounded soft response to the real smoothed energy and frequency envelopes:

```
presence = .55 * energy + .20 * low + .15 * mid + .10 * high
grooveLift = gain * .24 * (1 - exp(-3 * presence))
trebleLift = gain * .22 * high * (.45 + .55 * energy)
beatLift = gain * .06 * energy * beatPulse
```

All features are finite-clamped 0–1. The supplement is zero for exact silence, zero response, or reduced motion. The underlying lamp exposure is not amplified by the new channel. The existing cool secondary directional reflection responds separately to high-frequency content, with a maximum 22% local linear gain. Detected real beats modestly lift only the playable outer grooves of the existing reflection, gated by the smoothed energy envelope, capped at 6% local linear gain; an isolated pulse on silence cannot flash. Onset alone, artificial beat timers and global flashes are absent. Broad warm groove reflection rises by less than 24% in linear terms (plus a possible bounded 6% within the narrow playable outer band on a detected beat); those bounds are **not** statements about full-frame luminance or captured pixels. No RPM or stylus variables depend on audio.

## CPU diagnosis

Running the application's `analyzePCM` and `sampleAt` on the C3 independent QA original PCM at 48 kHz, t=3.16 s gives:

| Input | Energy / low / mid / high (approx.) | Groove / treble / beat supplement at authored response 1 |
|---|---|---:|
| Silence | 0 / 0 / 0 / 0 | 0 / 0 / 0 |
| Low-energy | .267 / .222 / .131 / .070 | .115 / .009 / 0 |
| 6 kHz high-frequency | 1 / .00027 / 0 / 1 | .206 / .220 / 0 |
| Actual 120 BPM pulse | .374 / .192 / .323 / 0 | .140 / 0 / .022 |
| Peak | 1 / .808 / .505 / .302 | .219 / .067 / 0 |

These are CPU diagnostic samples of the original fixture, not measurements of the browser-decoded/resampled file, shader pixels, or C4 pass evidence. Existing C3 screenshots have a broad warm groove reflection, including the independently defined record-outer ROI. A softly increased reflectance is intended to make low responses visible there rather than brighten the whole scene. Unit tests protect authored default/zero/reduced/silence, bounded and smooth response, monotonic fixture separation, and unchanged mechanical geometry. Exact frozen C4 real WebGL T2/T3 and whole/ROI comfort guard checks remain independently required before release.
