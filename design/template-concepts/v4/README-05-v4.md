# 数字回声 / Digital Echo · v4 方向重置

> 用户在前 3 轮仍认为数字回声“还是很奇怪，或许是方向错了”。前轮声音雕塑、纤维曲面、几何抽象的语言没有得到确认；因此第四轮不再微调同一种抽象外形，改从音乐如何在一个可理解世界中留下信号、空间秩序和记忆出发。都是原创**静态概念图**，不是实际运行、视频生成、最终选定模板或可发布授权。保留旧版与独立文件 SHA256（manifest-05-v4.json）。

## 三套不同叙事

| 方案 | 视觉叙事 | 未来可能的真实音频映射（未实现） | 主要取舍 |
|---|---|---|---|
| A 信号之城 / Signal City | 安静、宏大的数据都市和有秩序的建筑灯窗；近处低矮模块建筑、右侧高耸塔群、中央水道通向雾中的地平线，暖灯与冷灰层次构成明确节奏 | 使用独立低多边形/实例化建筑、可控高度的不同频段塔群、局部窗灯与地面走光；32个谱带分配到建筑群灯序，不让整栋楼硬缩放；真实 onset/beatPulse 平滑传播至下一街区，能量控制水面反射；静音时只保留稀疏基础信号和水流 | 直接将数字节奏变成可识别空间；大规模灯光易失控，必须保留冷静材质、深度和限幅，不变成霓虹赛博朋克或普通城市。 |
| **B 记忆档案 / Memory Archive** | 暖黑空间中的透明影像记忆板：主帧日落海面，雨窗、暖色窗户、暮色车站的次帧分布于不同纵深；渐淡残像向深处延伸，光路把它们串起来。音乐不是一张抽象的形状，而是唤醒记忆 | 由独立矩形层/透明 plane 及可替换的用户自带图片构成；变化参数为层位置、横向/纵深偏移、克制透明度和光边。低频驱动主帧微幅“呼吸”，中频在辅助记忆板间传递，真正 beatPulse 触发有衰减的层间 residual echo，高频只改变局部边缘折光。用户可添加自己的图片、调节记忆数量/停留时长/残影强度，绝不声称根据音乐自动识别真实历史或场景 | 与其他五套差异最鲜明，用户图片可替换价值最大，情感化叙事强。需要严密控制玻璃层透明排序及材质，不让画面成为堆砌的屏幕 UI。是设计 Agent 首选，不代表用户选择。 |
| C 信号长廊 / Signal Corridor | 大尺度暗石/石墨矩形建筑逐级延伸，有明确远端蓝光出口；地面金色分段信号逐一传递，侧壁点状光槽形成可数的回声节奏 | 真三维重复 frame / grid，固定相机。以绝对时间计算空间信号波旅行（不是整体镜头冲刺），每个格点为独立局部 emissive，beatPulse 在前方发射柔和信号并逐级衰减；频谱分组决定壁灯与地面条亮度；用户调节回声密度/传播速度/衰减 | 更明确的程序化秩序和深度，容易验证信号与音乐关系；透视消失点叙事同公路略有重复，过于极简可能不够有人情味。 |

三套均为内置 imagegen **静态生成**，各一次独立原创提示词，非付费第三方 API、无用户图像引用、无 AI 视频、未引用商业品牌。PNG 源图原处保留，保存 WebP 保持 1672×941 像素几何（仅编码）。逐张目视确认构图、独立焦点、颜色与负面约束，大体符合；A/C 故意克制，A 市景较接近现实建筑，但未来真实信号变化会定义数字性。B 是情感叙事 + 原图可编辑性的不同路径。

## 真正实现后的约束

1. 不使用静态概念图作为动画原料整体平移/拉伸；可独立程序化材质、结构/图片板、光序列，使用固定 source-of-truth 的 renderer 与实际 PCM 分析。信号本身必须从绝对时间与真实分析特征确定，重复 seek 得到同一画面。
2. 缓动与衰减避免整屏曝光闪变、快速镜头、粒子堆积；主相机稳定。音乐越强只影响有限区域内信号或板层，不做高频大面积亮暗。
3. 16:9 静态概念不等于竖幅最终 framing；1:1/9:16/4:5 应重新组织关键主体、透视、记忆板和边缘光，不硬裁主体。
4. 未获用户明确选择前不把任何 v4 图锁定至生产目录/场景。涉及用户图片/音频全程本地，用户素材不会进入公共仓库。

## 生成提示词（原样记录）

### A city

```text
Use case: stylized-concept. Asset: a single original cinematic 16:9 landscape artwork concept for "Digital Echo", a music-reactive digital world. Reimagine sound as a quiet, meticulously ordered data metropolis. From a dramatic elevated view above a dark river-like data canal, a vast city of modular matte graphite and brushed slate monoliths steps into distance; varying tower heights follow purposeful rhythmic architecture like an architectural equalizer frozen in time, not literal flat bars. A luminous, coherent procession of warm amber-white small signal windows is travelling along the canal and between blocks, with only a restrained muted cyan on the far horizon. Streets and blocks form a legible rhythm and meaningful sense of scale; fog/atmospheric distance gives deep space, one bold asymmetrical skyline silhouette, strong vanishing-point composition. Premium contemporary architectural visualization, cinematic digital art, emotionally evocative, beautifully crafted material, subdued low-key color, realistic soft lights, elegant atmospheric haze, restrained generative art. No people, no advertising, no signage, no readable text, no logos, no watermark, no user interface, no frames, no neon cyberpunk clutter, no abstract ribbons or wavy sheets, no crystal sculpture. Single actual full-bleed artwork, horizontal 16:9, not a collage.
```

### B memory

```text
Use case: stylized-concept. Asset: a single original cinematic 16:9 landscape artwork concept for "Digital Echo", a music-reactive digital world. A surreal, quietly emotional archive of recorded memories: an immense dark warm-charcoal archive chamber, with a deliberate sequence of architectural thin rectangular memory plates suspended and staggered at different depths. One luminous translucent rectangular archive panel near the center contains a beautiful, ghostly, muted image of a distant sunlit shoreline and quiet horizon; neighboring separate panels contain tiny faded fragments of rain on a window, warm city windows, an empty twilight railway platform—residual images of memories, not literal photographs taped together. Elegant optical glass, satin graphite structural edges, wide negative space, realistic reflection and gentle diffraction, layered perspective receding into deep dark space, coherent motion implied by a trail of fading afterimages. Muted icy violet, blue-grey and delicate warm amber, elegant museum-installation art rather than a busy sci-fi control screen. A poignant clear narrative of music leaving visual traces in memory; distinct readable forms, one dominant focal frame, gallery-quality modern digital artwork. No people, no text, no symbols, no logos, no advertisements, no watermark, no UI, no literal wireframe globe, no flying shards, no luminous silk, no generic neon cyberpunk, no particle pollution. Single full-bleed artwork, horizontal 16:9, not a triptych or collage.
```

### C corridor

```text
Use case: stylized-concept. Asset: a single original cinematic 16:9 landscape artwork concept for "Digital Echo", a music-reactive digital world. A deeply mysterious digital space of signal propagation: an immense underground gallery in which massive precise dark architectural frames, walls made of orderly modular graphite blocks and repeated structural arches create an endless rhythmic perspective. The geometric floor contains a narrow luminous inlaid track composed of separate short pale amber-white light segments, like an encoded signal actually traveling in measured pulses into the distance. A single distant doorway emits an evocative softly diffused blue-white light. On either side, sparse aligned square light slots become successive echoes fading into the infinite grid. A few near-foreground tactile surfaces contrast with the softened depths. Low camera near one side, controlled perspective, symmetrical architecture with subtly asymmetric light to create narrative. Beautiful minimal futuristic architecture, high-end cinematic art direction, stone-like matte material mixed with dark glass, enough legible room for future procedural movement of pulse segments without aggressive flashing. Muted dark slate, graphite, restrained cool blue and pale warm gold. No people, no text, no logos, no watermark, no fake interface, no ads, no rainbow neon, no busy cyberpunk, no wavy abstract sculptures, no particle shower. One full-bleed horizontal 16:9 artwork, not collage.
```
