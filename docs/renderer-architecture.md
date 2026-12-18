# MuseCanvas · 图形渲染架构设计（v0.1）
**状态：方案与风险验证，尚未冻结最终美术或完成生产模板。** 第一轮视觉确认前仅保存可展示的原创概念图、图形接口和独立技术实验。设计要点：声音具有形状而非全屏频闪；用户修改可验证的参数，而不是改一条黑盒视频。

## 1. 依赖选型与证据（2026-12-18 UTC 查询）
图形与 UI 分离，主工程 Vue/TypeScript/Vite；只引入一套主图形框架，避免 Three + Pixi 两个大型渲染器争抢资源。使用公开官方来源及本机 `npm view <package> version license peerDependencies --json`，缓存移至可写临时目录；下列版本为查询时发布版本，最终以项目 lockfile 与实测兼容性为准。

| 依赖/已核实最新版本 | 许可证、维护/适配证据 | 方案 |
|---|---|---|
| Three.js **0.187.0 (r187)** | MIT；[官方 release](https://github.com/mrdoob/three.js/releases/tag/r187)、[包注册信息](https://registry.npmjs.org/three/0.187.0)、[WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer) | **建议采用**，相机/Geometry/材质、ShaderMaterial、RenderTarget、InstancedBufferGeometry、CanvasTexture，适合三维水母/花瓣/轨道/唱片和二维全屏 shader；WebGLRenderer 已不支持 WebGL1，WebGL2 功能检测必须做。 |
| PixiJS **8.23.0** | MIT；[release](https://github.com/pixijs/pixijs/releases/tag/v8.23.0)、[包注册信息](https://registry.npmjs.org/pixi.js/8.23.0)、[官方 render architecture](https://github.com/pixijs/pixijs/blob/dev/src/rendering/__docs__/rendering.md) | 不引入：很适合 2D Sprite/滤镜编排，但本项目旗舰真实 3D 几何为主，简单图层可由同一 GPU compositor 处理。WebGPU 的设备兼容另行验证。 |
| React Three Fiber **9.8.2** | MIT；[release](https://github.com/pmndrs/react-three-fiber/releases/tag/v9.8.2)、[peer/package](https://registry.npmjs.org/@react-three%2Ffiber/9.8.2)；React/ReactDOM >=19 <19.4 | 不引入：React 声明式绑定，并非提升图形品质必要条件；避免 Vue 工程再加入 React reconciler。 |
| Drei **10.7.9** | MIT；[release](https://github.com/pmndrs/drei/releases/tag/v10.7.9)、[peer/package](https://registry.npmjs.org/@react-three%2Fdrei/10.7.9)；依赖 React19、R3F9 | 不引入：灯光、辅助几何、控制器在固定机位内部可直接 Three 实现。 |
| postprocessing **6.39.6** | **Zlib**；[release](https://github.com/pmndrs/postprocessing/releases/tag/v6.39.6)、[peer/package](https://registry.npmjs.org/postprocessing/6.39.6)；Three >=0.168.0 <0.188.0 | 暂不引入；可参考低分辨率 blur/bloom 及合成技术，实际只保留少量受控 shader pass。非必需滤镜增加内存带宽与闪光风险。 |
| WebGL2 (GLSL ES 3.00) / Canvas2D | 浏览器 API，无第三方媒体服务；v0.1 实际 Chromium WebGL2 验证见附录 | WebGL2 主渲染；Canvas2D 负责文字光栅化、简化后备场景和编码暂存。GLSL 2.0/1.0 不混写。无 WebGL2 时明确提示“简化预览”，不伪称高级效果可用。 |

许可证须随采用版本保留原始许可证；不复制外部作品、商业素材或开源 demo 的未授权媒体。性能差异尚未做统一硬件基准，不能仅根据作者宣传判断某库“更快”。Three 的自定义资源释放参见 [官方释放说明](https://threejs.org/manual/pages/how-to-dispose-of-objects.html)。

## 2. 确定性接口与职责隔离
以主 Agent 冻结的 `src/contracts/types.ts` 为唯一业务合同。图层有序 bottom→top，若有 scene 则唯一且在最底层。计划实现 `src/renderer/`、`src/scenes/`、`src/effects/`、`src/shaders/`、`src/materials/`、`tests/renderer/`，不自行改写公共 Project 结构。AI 命令不进入 GLSL/JavaScript eval，只经公共事务+parameter validation 更新项目。参数描述符草案 `design/renderer-params-proposal.json`（21 ID / 135项），现阶段不表示功能已实现；待独立渲染验证后才逐项暴露控件。

```ts
const renderer = await createRenderer(canvas, assetResolver);
await renderer.prepare(project, signal);    // 读取本地 Blob，decode + GPU prewarm
renderer.renderAt({
  timeSec, audio, project, viewport:{width,height},
  quality:'high', motion:'normal', transport:'export',
});
const frame = renderer.readFrame();         // 真实完成合成的像素 canvas
// 必须在下一次 renderAt 之前同步采样；若需异步编码先 drawImage 到暂存画布
renderer.dispose();
```

* `RenderInput` 为同一次不可变快照：项目、逻辑画布、明确输出像素、秒、seed、32个音频频带及 0..1 energy/low/mid/high/onset/beatPulse。播放、拖动定位、暂停以及离线逐帧导出都使用同一个渲染函数；同输入、同 runtime/GPU 应稳定重现，无渲染内部 `Date.now()` 或 `Math.random()`、无依赖前一帧粒子状态。
* 时间轴公共 evaluator 先解析关键帧的 hold/linear/easing，再应用显式的 bounded AudioMapping。每种模板/效果还拥有清楚记录的内置音频关系；其 `audioResponse` 控制内置调制强度，0 即仅基础动画，外部 Mapping 为可选创作者自定义操作，不暗中叠加同一默认关系。UI 解释这两个层次。
* 以 seeded hash(seed,particleId,channel) 初始化参数，生命周期根据绝对时间、索引/固定轨迹计算，fractal noise 或 sin/curl 作为连续场。颗粒跨界时按生命周期平滑淡入出；不逐帧重采随机数。真实音乐只读取音频 Agent 的平滑分析特征及谱数组，测试 fixture 必须标明合成。
* 对速度/角速度型关键帧，尽量解析积分 authored speed curve（预计算确定性前缀积）；不要直接 phase=time*speedAt(time) 导致修改/跳转相位大跳。音频只有当前平滑特征时，原生低频用有界位移/振幅调制，不虚构对未知历史积分，也不改播放时钟。
* `transport` 不启动隐式私有 RAF：UI 音频播放时钟提供显式 timeSec；paused 帧锁定时间，scrubbing 精确采样，export 离线按固定 `start+i/fps`。黑胶明确按时间同步，若要求暂停瞬间有物理停转尾巴，则必须由 UI 显式提供 preview-only、可复现的 transport 参数（暂停经过秒数/角度），不能偷偷读现实时间。首版目标是正确 seek/paused 状态、确定性角度，起终点 easing 可基于 media duration；待后续独立验收过渡手感。
* reduced 模式取消内置高速、光闪和大范围 temporal 变化，局部响应按稳定时间/明确强度处理，保留作者显式时间轴及可访问的编辑动作；用户可为导出选择 motion。视觉敏感程度因人而异，不做医学安全承诺。

## 3. 实时场景与图层合成
建议单 GPU context，逻辑画布 top-left origin，transform 采用中心锚点/顺时针旋转。输出 viewport 像素明确传入，比例由 stage framing/camera adaption 决定，不拉伸完整艺术图。最终渲染需满足 16:9/9:16/1:1/4:5 真比例。固定机位、场景构图重新适配：保持主体完整、视野以画幅短边约束，禁止横板机械裁掉水母/花朵关键部分。

1. **Background → 逐层求值**：填充 Project.canvas.background；读取已验证 layer visibility/range/opacity；隐藏/离区间无需 draw；素材图片根据 cover/contain/stretch 选裁切（stretch 只在用户明确选择自定义图层时）。Scene 使用独立 camera/geometry/material，构图锚点响应宽高。
2. **GPU passes**：每一层在可复用 scratch target 绘制透明颜色；全屏双缓冲 render target 被 compositor 顺序写入。普通图层按 alpha 和 normal/screen/multiply/add 做明确数学混合；色彩在线性工作空间统一、末端一次输出 sRGB，不随意重复 gamma。确保效果层能看到准确“其下层已合成”像素，水波纹以 UV 位移采样上一 target、边缘发光基于局部 Sobel/alpha 梯度，光影保留暗部；不得把最终效果贴成静态 sprite。所有层尊重 geometry、transform、range 与 blend。
3. **文字层**：使用 Canvas2D 离屏栅格化到 CanvasTexture；固定 font family/fallback 和排版函数，透明度、描边、阴影、对齐、文字与 LRC 逐行时间都是真像素。歌词内容仅本地加载。仅在文字内容/属性/尺寸变化时重新生成纹理；行内动画可用 shader 参数。这避免 DOM 编辑层假装导出结果，而图层排序可将某个 effect 真正作用于其上的文本/图片。编辑器选框、guides、handles 是 DOM/SVG 覆层，不进入导出。
4. **输出**：高低画质影响 mesh 数量/采样、不能改变用户要求的导出分辨率。预览阶段可传较小 viewport，再 CSS 等比展示，导出提供精确 pixel viewport。使用最终 GPU canvas，`readFrame()` 在同次 renderAt 后立即消费；编码器同步 drawImage 到复用的 Canvas2D，再异步编码，不能持有前后帧共享 GPU surface。不同 origin 处理只允许授权本地或内置 asset (Blob)。导出独立 Renderer 和不可变项目 snapshot，避免编辑中断；context 受限时显式报错/取消，而非偷偷修改当前播放。
5. **资源生命周期**：prepare(project,signal) 只解码局部真实素材，不默认网络请求；缓存 ImageBitmap/Texture 按 asset ID + content hash/builtin key；AbortSignal 防旧模板覆盖新模板。Scene cover binding 只接受项目内已校验 image（黑胶）；缺图提示并用明确占位，不默默丢失。切换清理 Geometry/Material/Texture/RenderTarget，dispose`ImageBitmap.close()`，释放对象引用。webglcontextlost 让用户看到简化/恢复提示，恢复后重建 GPU cache；不在后台保留 render loop。

## 4. 六套旗舰视觉（必须独立几何和至少三种实际运动）

| 模板 | 预览概念 / 美术资产计划 | 程序化真实运动 | 真实音频映射（内置基础，另可自定义） | 主要风险/校验 |
|---|---|---|---|---|
| 深海来信 | 原创环境背景/远景剪影、水母伞体的纹理、光源渐层资源；概念图见 design/template-concepts/01...；确认后生成不带主体的水下背景与可重复的独立纹理 | φ/θ 采样出伞体径向曲面，伞缘轻柔缩张并带细纹透光；每根触须按弧长/seed/phase 的控制曲线摆动（不是拉一整张水母照片）；散射光柱层、水面焦散扰动，分层解析浮游粒子/泡泡 | low→伞体小幅 pulse；mid→触须曲线幅度；high→浮游微动；energy→光柱小范围照度；beatPulse→微弱局部水波 | 半透明重叠、触须连接、背光和边缘细节；固定窗不抖，3个景深层独立，静音自然浮游。透光 shader 双面/材质深度与混合有明确约束。 |
| 日落公路 | 天空、山脉三层、云、城灯图且不用整幅公路概念图冒充 runtime；路面可重复纹理 | 三维道路地面、标线独立 UV 随时间推进，常驻静止相机；多层山峦视差/天空云层独立缓动；太阳位置固定、湿地路面高光动态 | low→有界道路相位偏移（不伪造历史积分）；beatPulse→小范围路面高光；high→微弱城灯细点；energy→轻微天空色温，高能量→光影深度 | 地平线连续、线段消失点、标线无突跳，竖版保持太阳与路中轴，避免跨面闪光。 |
| 花的独白 | 已有明确独立花瓣结构的宏观艺术概念；后续产一张可重复的花瓣纹理/花蕊微表面，而非完整图片 | 各层花瓣都是从同一花心向外展开的独立曲面 mesh（参数化长度、扇宽、曲率，根部固定）；从基部柔和舒展收缩，内外层 phase 延迟；边缘透光/花粉独立粒子 | low→整体呼吸小幅；mid→花瓣舒展/曲率；high→花粉低速释放/点亮；energy→柔和透光颜色而非整屏闪 | 花瓣根部锚点、重叠穿模、双面薄片折光，设计需要至少2轮真实逐帧视觉审核。 |
| 破碎星辰 | 核心裂隙与粗糙岩石的材质方向；独立生成可重复的岩石/晶体噪声贴图与背景星野（非整图移动） | seed 生成不同大小的低面数岩石几何和表面不规则起伏，用椭圆轨道与角速度解析位置；角速度/倾角控制真实深度和转动；局部轨道尘、核心裂光的流动，短暂有界径向扩散 | low/beatPulse→小幅轨道半径/散开波；mid→局部扭矩；energy→核心缝隙暖光；high→尘埃散射 | 密度不等于独立 GPU draw 数，InstancedMesh/InstancedBufferGeometry；不能大片亮闪或碎片穿过核心。 |
| 数字回声 | **纯程序**，v0.1 实际实验已输出 design/template-concepts/05...，无 AI 图片 | 三层流场 ribbon、曲面交织 + 点阵位置变形 + 沿曲面传播的频带亮度；后续融入实际 spectrum、参数调节与 layer pipeline | 32 bins 沿 u 方向影响振幅/局部带宽；low→曲面波峰；mid→扭曲；high→点阵微亮；energy 控制局部 tonal band | 真频带数据而非随机假 FFT；低质量减点，保留轮廓。减少动态模式冻结固有相位。 |
| 黑胶时代 | 原创模拟器材静态概念；确认后背景桌面、木/金属/纸纹 + 几何独立唱片、唱盘与唱针；`Scene.coverAssetId` 使用显式顾客图片贴图，不接受任意URL | 真圆盘按 33⅓/45RPM 时间函数旋转；唱针机械 pivot 与 track progress 同步；唱片沟槽 shader/独立高光反射 + 暖色环境光；暂停/seek 确定性状态 | transport/time→唱盘/唱针；energy→局部环境光细微变化；low→沟槽反射轻微起伏（不是假歌曲可视化） | 圆盘/唱针接触视觉正确、播放暂停一致、图片贴在封套/唱片标签时保持 UV；暂停惰性必须明确额外 preview-only 时钟，不能影响导出。 |

### 通用动态效果，不用 15 张相同滤镜截图充数
色彩、数量（normalized density）、速度、尺度、方向、强度、内置音乐响应只在真实可调且有意义时显示；透明度、混合方式、时间范围、顺序由 BaseLayer 提供。草案中各 effect 参数接口为后续逐一验证；以下描述 **目标实现**：
- rain：不同深度的线粒子、明确重力/风向，远淡近长，短而局部的下落轨迹，high 小幅变化。
- snow：随机种子确定初相位、缓慢摆动风场，前景尺寸/模糊级差。
- fireflies：解析漂移弧线与柔和局部发亮 envelope，避免同步齐闪。
- petals：真实花瓣单独 mesh 或透明贴图旋转、不同长短摆幅，速度方向/大小可控。
- bokeh：少量焦外光斑和慢速多深度位移，偏透明渐变，非满屏随机圆堆。
- grain：细密固定种子纹理，用户改变 grain 强度/尺度；默认低幅，避免每帧闪噪。
- ripple：下层纹理像素受局部平滑折射 UV 场，无灯光闪白；若没有可采样内容须提示效果限制。
- stars：深度分层星点缓慢漂移、极轻局部亮度变化。
- spectrum：32真实频带、可线性/圆形/镜像；静音落到零幅度基线，未解析音频不模拟伪谱。
- edge-glow：由合成层像素的 Sobel/alpha gradient 提取边缘、低分辨率扩散，不凭空绘制全图大光晕。
- dynamic-light：噪声风场驱动软光带、方向及范围；仅低强度色温/局部亮度调制。
- meteors：种子确定时间窗口与起方向，运动轨迹与拖尾长度，fade 生命周期；高频触发设最大频率。
- fog：低分辨率多层 noise flow，方向/稀疏/速度可编辑，透明度边界柔化。
- aurora：连续弯曲色带 mesh + 程序化噪声位移，两色可调，保持场景明暗层次。
- dust：细小稀疏漂浮物会随光源位置轻微亮暗，避免规则均匀散布。
所有图层在关闭、删除、隐藏、调整时必须观察实际画面；未落地不暴露伪控件。

## 5. 性能与舒适度质量边界
- 建议预览三档：high 尽目标 60fps（最大有效 framebuffer 按实际 viewport/纹理限制动态挑选），balanced 降采样/粒子与较低 preview viewport；low 目标30fps，最大约 0.6–0.9 MP preview、保轮廓/颜色与可用性。上述是设计预算 **不是实测承诺**。导出请求尺寸固定，quality 只调整内部细节。
- GPU draw 数和 ping-pong pass 最小化；相同几何共享 instancing/buffers；阴影、体积光以可控低分辨率/合成方式处理。纹理按使用位图尺寸解码、WebP 优先，单次异步 prepare 且 visible 时渲染；未启播放用需求驱动重绘，pause/hidden 停止循环，UI 独立于渲染、避免每帧触发 Vue 全树响应式更新。
- 时间变化由明确音乐位置驱动；图层开关/reorder 不强制重算整个大型资源；频带峰值由音频 Agent 平滑，固有调制绝对值限制。不放大到整页背景骤亮/黑场，快速拖动 timeline 可降低纯装饰性 motion，释放后精确定位；用户以前反馈“太晃眼”，必须实际检查正常音频瞬态/静音/暗亮切换。慢速画质自动降档应使用连续数帧观测的 hysteresis 且说明状态，避免每帧跳档。
- QA 执行真实浏览器实际图像采集、正反顺序 seek 同帧复现、无 WebGL 时降级说明、用户图片旋转/遮罩与文本在导出的像素验证、重复切换50次/30分钟资源释放和峰值内存、不同画幅构图、mute/reduced-motion/快速 scrub 与停止。GPU/driver 不同不承诺字节严格一致；同运行环境、同输入哈希应重复。跨平台按视觉和可接受色偏评估。实际平均/P95帧时间需明确硬件、分辨率、模板和特效数，不将软件 GPU 或执行时钟的 FPS 误报为真实硬件能力。

## 6. v0.1 独立技术实验（已实测）
`experiments/renderer/digital-echo.html` 是原生 WebGL2/GLSL ES 3.00 的几何点线曲面，未安装外部依赖，直接 HTTP 运行。主 ribbon 每档 high 15,691 点、low 3,636 点，3 层同样 mesh 解析位移/叠加；固定机位。实验以显式标注 synthetic AudioFeatures fixture 定义只是艺术样例，无实际音频分析。使用 Playwright + Chromium 158 / ANGLE SwiftShader Vulkan 软件 WebGL2 实际验证，见 `experiments/renderer/verify_echo.py` 与 `verification.json`：
- 同时间=3.2、同参数初帧 -> t=9.8 -> 返回 3.2 -> 改390×844 -> 恢复1672×941，三次图像哈希一致（c479bd80）；t=9.8 不同。
- 静音 fixture、合成高特征、低质量等实际像素 hash 分别不同；reduced 模式静音 t=3.2 和90结果相同；实际画布手机尺寸390×844；无外部请求、无页面错误、WebGL error 0。
- 该实验仅验证可用/WebGL2 属性、显式参数的确定性和静音/低动态、质量路径，**尚未验证最终编辑器集成、真实音频响应、硬件60FPS、其他5套动态模板或导出流程**。只有数字回声这张概念是实际技术探索截帧，其余5张为静态概念图，不冒充真实运行效果。

## 7. 资产成本控制
已使用内置静态图像生成恰好5次，各一张有明确模板意义的概念（不含外部参考媒体），数字回声纯程序化。六张同为1672×941 WebP 概念图，全部复用在三套 UI 对照，不再重复图生。等待首次视觉确认后才生成最终环境/可复用纹理与独立透明素材，尤其深海/花瓣/黑胶必须分结构生成或建模而非完整图变形。优先手工参数化 mesh、物体遮罩、可复用噪声/渐变/背景通过 shader，不使用 AI 视频，不使用商业音乐。所有发布资产加入主 Agent 统一 ASSET_LICENSES 清单；概念图来源和指引见 design/template-concepts/README.md，公开发布需用户确认。

## 8. 人工反馈后的 v0.1 第二轮（未确认前保持候选）
用户要求鲸鱼取代水母、星辰宏大规模、公路增加参照物、数字回声改版。原方案与原图保留在 design/template-concepts/，新增四张 v2/ 图。此处的第二轮优先方向以最终用户确认替代 §4 对应模板，不能继续把弃选的水母伞体/触须参数作为鲸鱼功能宣称。
- **鲸鱼**：独立真实鲸体的分段参数化曲面/骨骼兼顾腹纹、头、鳍、尾。长度归一 x，控制多段骨骼根部固定、尾端相位延迟的周期起伏（依据绝对时间低幅度呼吸），胸鳍为附属 flap mesh 有独立局部旋转和物理轮廓；鲸皮肤/海底无主体背景与远景鱼群为分层素材。低频控制尾鳍 stroke，mid 控制 fin sway/body flex，高频影响远距鱼群/漂浮物，energy 仅光柱。鲸主体必须保持完整且自然，禁止全身简单图像变形、机械摆动或卡通替代。复杂几何风险高，先做真实独立技术 prototype 验证形体/性能，再生成可复用纹理。参数草案已对应 whaleColor, swimSpeed, bodyFlex, tailStroke, finSway, lightStrength, planktonDensity, fishSchoolDensity, audioResponse。
- **宏观星辰**：增加真球形巨行星的云带材质、微光边缘与倾斜环带平面（环带由有隙噪声/色带纹理决定），维持远月/中景次级碎裂卫星与岩石碎片、近景尘埃三类尺度。动态是行星缓慢自转、卫星轨道/环尘分层、局部 U/V 纹理偏移；受控音频只影响局部裂隙光与小幅轨道散开，不移动整个场景或爆亮。尺度构图响应画幅。
- **公路**：少数路边电线杆、路肩标志、远方车尾灯作为观看参照，由真实透视和速度逻辑驱动（默认开，可单独关闭），避免在行进时意外长跳/堆叠遮挡。
- **数字回声**：新版实际 WebGL2 声音雕塑实验由显式连续封闭曲面、独立法线材质、两个回声轨迹和点阵层组成。中心负空间与完整主体比初版加强。最高档主曲面30240真实三角面，每层点阵15400点，低档2500点；v2实验使用 synthetic fixture，Chromium软件GPU同参数同时间->seek->返回、分辨率切换后 hash b80da17d 相同、不同时间/音频fixture不同、reduced静音相同、0外部请求/页错/GPU error；详见 experiments/renderer/verification-v2.json。非硬件FPS或正式产品的保证。
- 第二轮 design/renderer-params-proposal-v2.json 包含21 ID/145个明确描述符（**仍未全部实现**），首轮备份保留。等用户确认后由主 Agent 更新合同；实际 Renderer 使用公共 src/contracts/evaluate.ts（默认值→关键帧→有限自定义映射），避免重复 evaluator、冲突时间语义。
