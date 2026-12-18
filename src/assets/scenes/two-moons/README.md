# 双月星穹 / Two Moons — independent original static assets
基于用户已批准的 design/template-concepts/v10/04-under-two-moons.webp。全部仅内置 imagegen 的原创静态定向分层，没有生成视频或远程 API；不把完整原效果图当动态图。之前撞击与碎片方向 v1–v9 为历史，不使用。

- sky.webp 1672×941：保留原斜向银河、深蓝靛星空，定向移除两月、完整地景与人影、全部月晕，并修复自然延续银河星空。肉眼实际确认没有月影/地景残留。
- ground.png 1672×941 RGBA：独立底部盐地远山与一名渺小无法识别的背影，天空原位置真正透明，保留原构图人物x~.263。shader 仅使用原底部不到约24% 范围，去除其他无意义低alpha残点。地层稳定，视场独立重排，局部近地盐地反光变化。
- moon-near.png 1254×1254 RGBA：重新生成一只独立完整近月圆盘纹理，透明外部，完整可见陨石坑、深浅月海；柔正面光而无大面积baked月相terminator。不是全球背面贴图/科学遥感数据。
- moon-far.png 1254×1254 RGBA：另一只真实不同暗月海和陨坑排列的较小远月独立纹理，实际alpha。两月在真实渲染中各走不同轨迹、不同半径、不同光相；解析球面法线做月相与局部表面天平动，light phase 与材质独立。月暗面实际遮住背后动态和静态星光。
- 像素计数、哈希、透明范围详见 manifest.json。所有月球形状均完整，没有破碎、撞击或星尘残片；不声称物理轨道/整球扫描地图。

## 静态生成提示概要
- Sky: preserve exact diagonal Milky Way realistic starfield and dark lane, remove both moons, halos, terrain and person, fill continuous sky including bottom, no other subjects, original natural navy/indigo/mauve colors.
- Ground: same wide composition with full bottom rocky salt-flat and mountain silhouettes, tiny unidentifiable backpack observer near x=26%, actual transparent PNG above natural horizon, no sky/moons.
- Near moon: original photoreal round full lunar disc diffuse crater plate, front-facing evenly softly illuminated including dark side, distinct gray maria and ejecta rays, clean true alpha; no baked crescent or external glow. Shader calculates phase.
- Far moon: second independently generated sphere-front disc with different broad basin/up-land structure and realistic craters, cooler neutral lunar regolith, same even front diffuse illumination and transparent outer alpha.
