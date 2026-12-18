# Luminous Reef（深海来信 / 夜海生灵）原创分层素材
用户最终确认 v6 精简夜海生灵概念，1魟、2水母、一队约12尾鱼、极简礁石海葵。以下三个静态原创资产单独生成，不包含最终画面合图，不调用生成视频。
- environment.webp 1672×941。输入 v6 已确认图，定向移除全部魟鱼（水母/尾线/口腕/鱼群）与底部大海葵，保持水面金青色光、深水、原岩石远山、固定珊瑚，不可动生物无残影。画面主体将由实际 geometry 合成。
- manta.png 2172×724 RGBA，实际透明底、完整两片翼及原始头/身体，去掉长尾，由实时细窄曲带从尾根生成。实测真透明像素 1,097,974；近不透明纹理仍保留原画，边缘软着色防止白边/蓝边；逐顶点两翼不同相位波动。
- jelly.png 1199×1312 RGBA，实际透明外轮廓、一只月亮水母（三维倾斜伞帽和口腕原画）、细丝触须后用实时曲带。零alpha 722,680，partial alpha 850,380；其中相当大部分组织虽然原画呈半透明色彩、alpha实际上接近不透明，所以真实材质 shader 对组织/透水作局部透明度处理；不声称原始图本身完整光学透明度。近、远两只使用同一静态纹理但两套独立实际网格和相位/尺寸，非一张全场景截图。
- 鱼群、尾线、长触须、海葵、浮游点与局部水光全是代码实时生成，无更多动物图生。
- 原文件来源、尺寸、哈希和 alpha 实测详见 manifest.json。无外部版权素材/音乐或第三方API。

## 生成提示词记录（仅静态原画）
所有参考均为项目内自有 v6 approved concept（`design/template-concepts/v6/01-ocean-luminous-life-refined.webp`）；使用内置 imagegen。
1. Subject-free BACKGROUND plate: same 16:9 framing, original vibrant blue gouache atmosphere, golden/cyan water-surface opening, deep reef and small coral silhouettes, remove entire manta, both jellyfish and tentacles, fish school, only big luminous bottom anemones. Reconstruct coherent blue water, no traces/ghosts, preserve original colors, no new life, no UI.
2. Single isolated manta ray, preserve same elegant oblique frontal underside pose and detailed gills, blue/turquoise gorgeous gold caustic wings; full wing silhouette, remove long tail for procedural motion, no external glow/sky/water/fish; horizontal safety margin, genuinely transparent PNG alpha.
3. Single isolated large-left moon jellyfish, tilted bell with glowing golden four-petal gonad structure and delicate radial blue/amethyst ribs, complete scalloped blue-purple oral arms; remove long hairlike tentacles for real curves, one animal on genuinely transparent PNG, preserve tissue details, no scenery/no fake checkerboard/no watermark.
