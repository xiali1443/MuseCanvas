# v0.5 底图采样动态效果 · 折射与边缘光

**状态：独立代码复审、8/8单位测试、实际Chromium WebGL2 78 draws / 53 checks 全通过，待正式v0.5集成验收。**
仅 src/effects/imageProcessing.ts、独立测试与 probe 修改；中央 renderer/compositor/registry/editor 不在本审查修改范围。

## 复审和修正
- 两效果读取中央 LayerCompositor 当前完整下层的工作线性色域 premultiplied texture。中央按不透明项目背景 begin，之前任何透明图片/文字/场景已正常合成；sampleColor 先安全反预乘。效果输出直alpha，THREE.NormalBlending 到透明scratch后 premultiplied，再由统一合成器应用图层 transform/opacity/blend；最终屏幕一次sRGB转换。未承诺未来透明输出画布下未定义的透明像素语义。
- stageUV 从效果图层中心原点、局部逻辑宽高、正角度顺时针、top-left stage到 GL bottom-up UV，正好是现有 compositor.merge 的反向查找之逆。普通/竖/方、旋转/平移/缩放/部分出界的多组点 roundtrip实测单位验证。
- 输入纹理为上一完整底图，而非当前scratch。真实 assert feedback guard拒绝同一纹理，包括strength=0；还拒绝未绑定独立GL目标的直接屏幕绘制。强度0透明scratch不进行任何shader draw，真实意义 exact no-op（caller已经清透明）。未拥有的 source texture 从未 dispose，uniform finally 解除引用，失败路径同样；dispose 幂等并禁止之后 draw。中央 ping-pong 合法叠多采样层。
- Ripple 初版位移在极竖长层可能相对短边过大，独立glimmer也会在均匀底图虚造水光。改逻辑短边归一坐标、有限真实位移并从局部坐标转世界查下层，图层边缘及实际stage边缘衰减，UV限制在真实下层texel中心范围，防止平移旋转出画造成重复边缘。水光颜色只在实际折射导致原位/位移色差时出现；完全均匀实际输入无glimmer/coverage、精确不变；不是叠加程序正弦纹冒充折射。
- Edge Glow 初版使用固定输出像素kernel、不同输出分辨率相对宽度不一致，且只考虑luma可能漏掉等亮度彩色边。改为短边逻辑尺寸归一kernel，仅小画面保留最低texel采样，真实两尺度8邻域RGB/luma联合梯度，纯色底无梯度无亮光，实际不同色边可检测。方向光波局部短边度量与水波一致。色彩、强度、灵敏度、大小、速度、方向均为实际shader输入；局部软边及源边缘mask，避免背景虚光和假轮廓。
- absolute time, seed与sanitized features统一，不积累状态；speed=0冻结原生时变；audioResponse=0门控原生输入；reduced=0时间与0音频调制（保留用户有限状态下静态效果及正式共享合同的 authored mapping）。画面有界不承诺真实水体物理模拟、3D光线追踪或硬件FPS。

## 实际验收准备
tests/renderer/image-processing.test.ts 8/8 PASS：原4组 + 任意画幅/出界/旋转映射逆、禁止feedback/direct screen、零强度/borrowedtexture dispose、模拟GL提交失败清理。项目严格 typecheck PASS。
experiments/renderer/image-processing/{index.html,probe.ts,verify.py} 使用实际中央 LayerCompositor 与实际模块，真实图片/均匀2x2/等亮度异色/透明图已合成底图/原创夜海环境图输入。实际 Chromium 软件GPU 验证准备：两个效果均匀底图/强度0/opacity0精确、真实图案变化、固定时刻A→B→A、音频gate/reduced/speed0、所有用户参数逐像素变化、局部/竖版/出界mask外精确、反馈保护后正常渲染、两效果串联、低/高输出尺度相对核宽、真实艺术输入。真实结果如下；actual failure.json 和实际帧保留。此为开发探针；正式产品入口、所有图层/存储/导出需独立 v0.5 QA。


## 实际 WebGL2 复验结果
- 使用真实 Chromium + SwiftShader（软件GPU，不是实机GPU帧率证明）、Vite dev、中央生产 LayerCompositor 和本模块，0外部请求。
- 初次真实运行检出初版共同 GLSL helper luminance 与 Three 内置同名，导致 shader compile failure、GL1282。experiments/renderer/image-processing/attempt1/failure.json 与成功的早期输入/zero帧保存。修正名称 sampleLuma，不降低任何测试门槛。
- 第二次真实完整 78 draw calls（脚本draw动作数，非GPU单帧draw call性能数）、53项检查全部通过，0 GL/page/console/remote errors。完整现有实拍与 result.json 在 experiments/renderer/image-processing/attempt2/。
- 纯色底图 ripple 与 edge-glow **逐像素exact (MAE=0)**；各自 strength0、opacity0、A→B→A、speed0、audioResponse0 高低特征、reduced 不同真实时间/高音频均逐像素exact。故不是独立贴一层假水波或虚构边缘光。
- pattern实际差异：ripple MAE=2.9271/255，edge-glow MAE=11.2610/255；实际不同时间 MAE5.6976 /1.5693；合成audio fixture响应实测 MAE1.3196 /1.0516。输入正是已合成的真实下层纹理，不是新的随机图；真实音乐/导出另由后续产品验收。
- 所有可编辑参数 min/max 或两个明显不同颜色/方向均实际改变像素；最小的 ripple color MAE=.028147、changedGt2=.003339，大于此前独立QA通用 .005/.0005 门槛。强度零精确无变。实际等亮度异色红绿边 edge MAE6.6087；左右两大片均匀区域完全不变；旋转平移后的局部区域若落在纯色左半边，也不会错误导入远处真正色边（两个效果exact）。
- landscape旋转局部/出画/portrait旋转局部的mask外像素严格全相同：265656、272017、177100 个像素各自最大差0；mask内真实变化。tiny极窄层未GL错误，实际支持有限位移。分辨率0.5x/1x/2x直线edge相对宽度 .033333/.033333/.031944，没有随输出变成不同量级。
- 实际feedback guard故意传当前scratch纹理拒绝，之后合法draw与原画面exact；两个采样effect串联较单一edge不同且重复exact。真实透明图片合成后纹理边缘参与，远离边缘的均匀区域不变。
- 目视实际 pattern: ripple 真正使竖条和圆弯曲，不是发光图层；edge-glow 实际提取轮廓，在最大强度是较高对比、可调节的图形轮廓（不宣称真实物理Bloom/体积光）。原创夜海环境下实际折射、岩石与水光边缘随参数改变，MAE1.55814 /3.65998，纯色效应不会虚造图案。供用户/QA可看 base.png、ripple-normal.png、edge-glow-normal.png、ripple-art.png、edge-glow-art.png、{ripple,edge-glow}-portrait.png、chromatic-edge.png，均为实际输出，非效果图生成。
