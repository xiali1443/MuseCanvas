# MuseCanvas v0.4 · 独立实时场景计划

## 状态与艺术锁定

- v0.2 标签保留真实鲸技术样机与基础合成，不将其美术视作最终“深海来信”。第一次候选与后续版本使用不同文件和独立证据。
- 用户最终确认 `design/template-concepts/v6/01-ocean-luminous-life-refined.webp`：1只魟鱼、2只月亮水母（近大远小）、约12尾有序鱼群、极简前景珊瑚/海葵；相较早期版本减少生物以提高实际动态质量。
- 用户最终确认 `design/template-concepts/v6/05-starry-reverie-coast-B.webp` 星夜海岸，后续原数字回声视觉不进入最终产品；保持历史记录。旧 digital-echo 是尚未激活的历史兼容键，最终星夜用新 stable ID starry-reverie。
- #04 用户多轮探索后明确“也不要破碎了，重新定一版星空主题吧”。破碎行星/双月撞击概念 v1–v9 全部作为历史，不再进入最终模板。v10 全新写实双月银河 `v10/04-under-two-moons.webp` 已由用户确认定稿；与#05厚涂星夜海岸不同。新 stable ID two-moons，旧 shattered-orbit 未实现仅历史，实际新模块独立接入。
- #02 公路、#03 花、#06 黑胶仍保持已选视觉。所有静态概念都仅是审美参照，不得作为完整动态场景直接缩放或伪装成实时渲染。

## 并行开发接口与所有权

`src/renderer/sceneTypes.ts` 是唯一模块接口；共享合成、合同、注册表由主整合/渲染负责人统一管理。每个场景拥有自己的：
- `src/scenes/<slug>/index.ts` 导出 **sceneModule:SceneModule**。可内部拆 geometry.ts, shaders.ts, assets.ts, params.ts 等。
- `src/assets/scenes/<slug>/` 原创、已检查透明度和构图的独立静态图层（绝非整图动画），可使用纯程序资产并自行保存来源和 SHA256。
- `tests/renderer/<slug>.test.ts` 纯函数/真正几何回归；隔离浏览器实验 `experiments/renderer/<slug>/` 可直接调用真实独立模块而不是另写假渲染。
- 描述符随场景模块提供真实 `params`；只展示已实现控制。禁止不同 Agent 分别修改 `renderer/index.ts`、`compositor.ts`、`registry.ts`、`contracts` 或互相文件。

```ts
export const sceneModule:SceneModule = {
  templateId:'luminous-reef',
  artStatus:'approved',
  params,
  async prepareScene(signal) {
    const images=await loadSceneImages({environment:new URL('../../assets/scenes/luminous-reef/environment.webp',import.meta.url).href},signal)
    try { return new ActualScene(images) }
    catch(error){disposeSceneImages(images);throw error}
  }
}
```

`SceneFrame` 是共享合同已求值/净化的同一固定 timeSec、seed、params、audio；纵横比 aspect 和 pixelHeight 取当前逻辑图层而非猜测当前 CSS；quality high/balanced/low；motion normal/reduced；cover 为集中 Assets 已授权非拥有的用户图像（黑胶可选）。`PreparedScene.render(gl,frame)` 同步只画入当前透明 scratch。输出工作色域 linear RGB，普通 alpha source-over 会进入 premul scratch；不再次 colorspace_fragment / tone mapping / final sRGB；不得调用 setSize、清理低下图层、改变 canvas 或全局项目。默认 scratch 无 depth，真实3D如需要可拥有独立 depth target，渲染后恢复原 target + clear state，在工作线性色域合成，不直接输出屏幕；其尺寸和显存应受控，dispose 释放。不调用 info.reset。返回实际 points/vertices/landmarks/details。禁止 wall clock、累计漂移、每帧随机、按 transport 差异而改变可见画面。静音仍有内生慢运动；audioResponse=0 完全排除内部音频调制；reduced 关闭或明显抑制运动和脉冲，禁闪屏。共享合同的用户映射已求值，不做第二遍。prepareScene 遇 AbortSignal 或资源异常应释放部分加载资源；独立 preview/export 资源生命周期不能跨 GL context 共享。

**激活规则：** v0.3 编辑/持久化开发使用 v0.2 已完成运行范围，不提前切换 renderer。所有新模块独立可跑、可截图、可测试；最终中央 aggregator 仅接入已完成并通过浏览器实测的模块。旧鲸技术视觉不得覆盖用户最终新模板；若有 v0.2 持久化项目/鲸参数关键帧/音频映射，需由主合同负责人定义迁移/legacy，禁止悄悄丢失字段或轨道。已定新 stable ID luminous-reef 与 starry-reverie；deep-sea 保留旧鲸技术项目读档能力、digital-echo 保持旧历史未激活。正式模板目录仅列六套新实际完成场景，legacy 仍可读取。

## 01 夜海生灵 · 实际分层

1. 环境：用已确认精简概念定向移除全部可动生物与两侧大海葵；保留原水面金青光、画面底部岩和珊瑚、深蓝负空间；静态背景只在顶部局部产生水纹折射，其余岩石固定。另有真实连续柔软光束、深海粒子。
2. 魟：单张完整原画透明 alpha（不含尾线），中心体与两翼按独立权重进行逐顶点解析位移，翼根连续、翼尖有相位差，低频仅温和改变翼幅；尾线独立细窄曲带随尾根同变形并逐段延迟，非全图刚体。移动路径缓慢环游而非无休止驶出屏幕。
3. 水母：一张真正带透明外轮廓的月亮水母原画，包含伞帽/数条独立口腕细节，伞盖区域收缩/舒展，口腕根据向下距离有相位滞后不同摆动；部分透明组织由 shader 保持/调节，避免厚塑料感。细触须是离散实际曲带模型随伞缘锚点与尾段涌动；近/远两只复用纹理但独立网格、轨迹和不同频率/相位，远景衰减与不同尺寸。禁止整只匀速透明度脉动替代真正呼吸。
4. 鱼群：约12尾的同向队列，真实细长鱼身/尾/鳍/局部金色反光纹理由 instanced quad shader 或小网格绘制；循柔弧阵型，独立摆尾，密度/距离/剪影大小真实变化。不可用粗白矩形或随机粒子替代鱼。
5. 底部：保留锚定的小型静态礁石，左右各一小簇实际柔性海葵，独立连续带状触手，根固定、尾部弯曲和极轻微光珠；亮度变化局部；不会增添更多大型动物。
6. 横版还原参考各主体份量，竖版重新布局中心与安全边距：魟上部横跨完整翼展，近水母中部左偏、远水母下部右侧，鱼弧则中右斜移；礁石背景 cover 重新取景且前景海葵在可见范围锚定；不将整图拉伸/裁切。1:1 同样按短边控制个体尺寸。
7. 拟定真实控制：waterColor, creatureGlow, mantaGlideSpeed, mantaWingFlex, jellyPulse, jellyDrift, fishSchoolDensity, lightStrength, planktonDensity, reefSway, audioResponse。默认值与最终实际呈现一起定；只有影响真实几何/颜色/密度或音频强度的控制进入模块。最终实现须实际验证 min/max/隐藏、静音/reduced、seed 同时刻重复、seek A→B→A、最大动作网格无翻折采样及三种画幅下不截断主体。体态深蓝/金光参考已确认画面，不承诺复制每个原画像素。

## 05 星夜海岸 · 独立模块

原创星夜风格海岸构图保留静态远山/小村与可读岸线；天空单独笔触流场（明确结构化方向、非整图 warp），星/星晕细笔触分层真实旋转/呼吸，颜色变化为局部低幅度，海面高光沿透视水纹运动、逐星反射区域柔化；真正远景/天空/水面不同局部运动，保持厚涂质感。音频映射细微星晕/水纹/方向场局部，不随鼓点全屏亮灭。模块资源独立、预览和导出共享；不生成 AI 视频或把静态星夜整图缩放。

## 02、03、04、06 各自独立实现方向

- 公路：透视道路/远山/日落背景固定，路面近远纹理按透视深度移动，路边稀疏杆与车辆尾灯各自参照、云层/远景轻移、夕阳光局部，车辆不每拍突然跳变。画面仍是一条宁静公路而非速度刺激。
- 花：近景花瓣层独立形变或真正低面曲面，缓慢呼吸/开合与微摇曳，花心固定独立颗粒，后景虚化/光斑独立；不允许一张完整花图缩放代替。音频局部花瓣幅度/光。
- 星空：用户确认 v10，独立真实模块 two-moons。完整双月使用独立原始正面 crater 纹理、解析球面法线真实光相、独立缓慢位移和克制月面天平动（仅小幅表面投影，不声称整球背面地图或物理轨道模拟）。银带静态原画和动态局部云尘分开、真实星粒子、固定独立地景和旅人参照，分别按横竖构图，不整体画面缩放。
- 黑胶：程序生成唱片/沟槽、实际独立封面贴图（项目可选图片且授权）、唱针固定或小摆，唱片角度按显式时间旋转，温暖灯光局部移动，噪点可控；纸套/桌面构图不相同旋转。尊重已选复古色调，不使用第三方唱片品牌或未授权音乐。
