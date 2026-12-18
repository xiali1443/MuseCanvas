# Visual exploration decision log
Status: v0.1, first visual-choice gate approved (B) on 2026-12-19 local time. Actual user feedback below; this is not a user study or approval of the entire visual design.

## Round 1 · six independent flagship concepts
Viewed by root and independent QA; five original generated stills and one actual independent WebGL procedural experiment (Digital Echo). These are concepts, not finished dynamic template functionality.

User feedback:
- 「4. 破碎星辰不行，就一个陨石，既然是星辰就应该宏大。日落公路有些单调，加入一点点参照物。数字回声这个还需要改一版」
- 「1. 深海来信最好做的还是鲸鱼」

Decisions for second-round exploration (not final implementation approval):
- #1 Letters from the Deep: huge whale as main subject, not jellyfish; deep water light, structural body/tail/flipper animation and smaller fish for scale.
- #2 Afterglow Highway: keep clean cinematic sunset/highway; sparse roadside reference objects and distant tail lights or similar for scale and motion, not road clutter.
- #4 Shattered Orbit: shift from single asteroid closeup to large celestial core/planet, many scale levels, orbital debris, rings/background stars; macro spatial grandeur without glare.
- #5 Digital Echo: more intentional procedural digital sculpture and defined spatial composition, not generic sheet of waves; keep real Shader/geometry rendering and music mapping.
- #3 Bloom Within and #6 Vinyl Memories: original still concepts retained unless the user requests changes; no final visual signoff implied.

Round 1 files are retained under template-concepts. Round 2 files are stored separately (v2/), to preserve evidence of feedback. The three UI layouts share initial deep-sea artwork to hold comparison variable constant; approved final art will replace placeholders after choice. The user explicitly selected B Aurora Atelier / 极光工作室. Keep A/C as rejected alternatives and preserve the mockups. The revised art is the working direction based on the specific user feedback; continue artwork iteration when the user gives further direction.

## UI selection
The project author selected **B 极光工作室** in the visual choice picker. Preserve the editorial hero, warm black and low-saturation lilac, gallery-style assets, and art-first editor. Style approval unlocks official development. A and C are retained as alternate concepts.

## Round 3 · user requests imaginative re-conception
After seeing second-round art, project author said:
「破碎星辰并没有体现出足够的破碎感觉，发挥你的想象，在我的预想中是应该巨大的破碎新星，还有各种形容不出来的东西，如果不是想象不出来星云破碎的样子我想选星云，深海来信还是得改。数字回声也不行，不要局限于真实生成，发挥你的想象能力」
The B interface choice remains unchanged. For these three art subjects the second-round images are rejected/direction-only. Reopen art exploration: star/nebula rupture, more imaginative underwater narrative, and unconstrained conceptual audio art, two distinct direction candidates each. Static image exploration is not an implementation promise. Continue generic renderer/editor/audio/export while hold final whale art production. Preserve 2, 3, 6. Do not present v2 as approved art.

## Round 3 · UI style approval
- The project author explicitly selected **B / Aurora Atelier** (极光工作室). Brand, warm-black UI, muted lilac accent and exhibition-inspired multi-mode layout are the selected production baseline.
- A / Obsidian and C / Analog Lab remain preserved as non-selected candidate design explorations; no invented user explanation.
- Initial screenshot artwork used the old jellyfish for fair comparison; user feedback directs the newer whale-based art and #2/#4/#5 revisions in the v2 folder. Static gallery thumbnails may show these revised concepts labeled accordingly; homepage moving art must be real renderer output, not a still image presented as gameplay.
- Production design tokens and original icon/brand components now live in src/theme, src/assets/brand and src/assets/art/catalog.ts. This approval authorizes proceeding with the chosen design, not an assertion that the final app/renderers or all visual assets have passed QA.

## Round 4 · author feedback and pending choices
Third-round author response: 「深海来信暂定为2再试试别的，不用局限于蓝鲸，另外破碎星辰换成星球或者是恒星什么的都试试。数字回声 还是很奇怪，或许是方向错了」.
- 01B deep canyon narrative temporarily selected for development baseline; subject not final. Explore other deep-ocean creatures/forms; no final species lock.
- 04: explore distinguishable rocky fragmented planet, stellar plasma rupture, cold celestial fragmentation or similar large-scale alternatives. No single asteroid or purely torn nebula requirement.
- 05: abandon repeating abstract wave/silk sculptures; new digital-world directions with meaningful visual identity. Concepts first, eventual actual code render separate.
- 02/03/06 continue on previously retained directions. User confirmed B UI independent of art iterations.
- Engine and core creative workflow continue in parallel; provisional renderer art is labeled and never claimed as final approved design.

## Round 5 / 6 · creative direction changes
User suggested “微型CPU上的城市” and freedom to rename the prior digital scene; two chip microcity concepts created as v5. Subsequently user explicitly changed #05: “数字什么的好麻烦，改梵高的星空”. CPU/digital concepts are retained as rejected design history, not production direction. New #05 will be an original Starry Night homage (provisional name 星夜来信), emphasizing painterly impasto/flowing brushwork and warm stars, not whole-image transform. Do not claim the static concept is already animated.
User requested #01 focus on marine organisms and try a different art style; v5 luminous ecology and watercolor ecosystem options delivered. #04 temporarily preferred previous rocky planet A but requested a different art style; v5 mineral-ink/fantastic ceramic cutaway options delivered. Both final art choices remain open; the core v0.2 real canyon whale is explicitly a technical preview based on previously temporary canyon direction, not final art approval.

## Author final approval · two visual concepts (2026-12-19 local time)
The user selected the luminous marine life A direction; requested fewer creatures to ease real independent motion. Revised single ray, two jellyfish, modest fish school, simple coral (v6/01-ocean-luminous-life-refined.webp) shown. For #05 user abandoned the digital/CPU direction for Van Gogh's starry night; original painterly coast (v6/05-starry-reverie-coast-B.webp) shown. User explicitly replied 「这俩个可以，定稿」. Both concepts approved for production; preserve former concepts as process evidence. #04 remains pending final style choice (v6 cinematic A/B).

## Later author direction change (after v0.2)
The user developed a two-moon concept, first requesting the aftermath of a collision (v9), then explicitly said 「也不要破碎了，重新定一版星空主题吧，awa」. All broken planet/two-moon collision concepts are retained as rejected exploration. Replace #04 direction with a realistic cinematic starry alien sky (provisional 双月星穹, two unbroken moons in different depths and horizon for scale). Distinguish #05 approved painterly 『流动的星夜』, which stays Van Gogh-inspired. The user explicitly approved v10 「可以，定稿」. The approved intact double-moon concept is now final; old collision imagery is historical. Approved #01 and #05 remain final.
