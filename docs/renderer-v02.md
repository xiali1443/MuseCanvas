# MuseCanvas v0.2 · 实时图形技术实现
**状态：技术候选 C2；鲸主角/场景视觉仍待最终人工确认。** 用户选择 B 极光工作室后开始真正可运行工程。深海早期水母、近景鲸，第三轮两套鲸梦境、第四轮鱼/蝠鲼及后续不同风格都有原始独立艺术记录。用户暂定第三轮 01-B 深海裂谷，后希望聚焦其他海生生物/风格；**当前实际运行不是最终美术交付**，因此 Canvas dataset artStatus=provisional，实际 UI/验收应明确“技术预览·美术待确认”。未实现的其余模板/特效仍是静态预览，不宣称动态。

## 1. 实际代码与入口
- src/renderer/index.ts：异步 createRenderer(canvas,assetResolver)；prepare(project,signal)，同一个 renderAt(RenderInput) 用于真实首页、编辑器和独立导出 renderer，readFrame() 返回真实最终 canvas；支持真实 context 清理、prepare generation/AbortSignal、图层排序及资源释放。getStats() 为只读克隆诊断，canvas attributes 暴露 backend/artStatus/ready/quality/motion/frameCount；submissionMs 仅 CPU 提交时长，不能作为实测GPU FPS。
- src/renderer/compositor.ts：Three/WebGL2 单上下文，从背景到每一透明层 scratch，alpha-composite ping-pong，逻辑 stage transform（位置/宽高/顺时针旋转/透明度）、normal/screen/multiply/add 真实混合；working linear target 与末端输出sRGB；已支持浮点16位 RGBA16F（EXT_color_buffer_float 且≤4MP）,较大尺寸或无扩展时回归RGBA8，控制三缓冲显存。四角实际色精度回归测试在 C2 半浮点从误差2/255改善到完全相同。未假称所有 GPU 同色/同 FPS。
- src/renderer/assets.ts：解析经项目授权 Blob，画像 decode 确实有效，Texture本地缓存，撤销未授权/旧 job 填充，过期资源释放。内置图由静态打包相对 URL 同站点 fetch，未请求网络远程第三方素材。上传不允许可执行图像格式如SVG。
- src/renderer/text.ts：默认明确字体family，文字/换行对齐/字重、字间距、描边/阴影真实 CanvasTexture 合成，基本 LRC 解析与时间选择；未被 UI 暴露的歌词高阶行为不算用户流程已交付。
- src/effects/basic.ts：实际 shader 与 geometry：多深度解析速度雨滴 LineSegments；真实微小发光粒子 Points 并具有独立漂移/有限局部 pulse；带柔高斯光斑的动态光影，尺寸/强度/方向/速度/颜色/音乐响应均有实际 shader uniform 或实际 draw 数量。不是三个相同滤镜换颜色；低质量降低粒子数量，静音保留基础运动，低动态冻结固有时间及音频调制。
- src/renderer/registry.ts：唯一可交互首套模板 deep-sea 与 rain/fireflies/dynamic-light 三套 effect 的已实现描述符；其他 ID 空对象，不可当作实现功能。共享 src/contracts/evaluate.ts 先作 keyframe/default/音频映射纯求值，renderer 不重复对项目数据二次执行同一映射。
- src/scenes/deepSea.ts / whaleGeometry.ts / deepSeaAssets.ts：实际鲸独立纹理→细分三角网格，3397个真实动态顶点，鲸体、尾柄与前/后胸鳍独立解剖权重/角度波形；各 vertex 可独立验证，非全图缩放、非AI视频、非纹理截图轮播。静音绝对时间解析运动；尾速与鳍幅、中低频响应，局部光柱/焦散、远鱼/浮游物分开渲染（未宣称完整3D物理鲸骨模拟）。峡谷背景是单张无动物独立资产；视觉设计用上一轮原创孤立鲸作为技术候选，不能称最终鲸模型。横/竖版重算主体比例/角度、光源及背景 framing，不剪断主体。
- WebGL2 不可用时真实 Canvas2D 基础图片/文字+三简单效果，**不假冒鲸mesh**；主动提示深海动态图形需要 WebGL2，真实可操作范围有限。GPU context loss 可通过 UI 新建 Canvas 重试。

## 2. v0.2 实际迭代修正
C1 真实技术样例：普通海水背景与独立鲸体可动、图层/特效核心通过。开发及独立视觉复验发现：
1. 海水体积光旧版呈半透明低对比的刀片/瓣形，降低真实感；改为连续高斯角度衰减的局部软体积光（亮度在有限面积/幅度变化），无底部大瓣轮廓。
2. 远鱼旧版过粗像矩形像素；改鱼形 shader 含梭形鱼身/细尾/角度少量差异，远鱼亮度降低，竖版依短边约束大小。仍为远距程序轮廓，不伪称真实近景3D鱼模型。
3. 独立鲸 alpha 边缘粗糙，加入软透明值抑制、Mipmap过滤，暗部色阶用可选16F线性工作缓冲。
4. 极限尾/胸鳍动作初次三角面测试实际发现了局部翻折；将相邻权重点扩宽并减小极限有界转角，保持独立局部运动，**未降低测试期望**。最终实际高密度3397顶点 mesh，4 seeds × 8 time samples × 全部最大动作/音频，全部三角面2D有向面积为正；这不代表全时域数学证明，未来新主体/纹理需独立复验。
5. 根据用户暂定 01-B 裂谷，新增一张复用无主体峡谷背景，保留原拱、深海附着发光珊瑚与右上光口；删除鲸/鱼/浮游水母，交由真实几何绘制。临时鲸体缩小主体占幅和角度，以保留巨大海底空间，手机构图依据画幅调整主体并偏移环境景别。新版仍 clearly provisional：用户还希望尝试其他海洋生物及风格。

## 3. 实际测试（开发验证，不替代独立QA）
- 单元: tests/renderer/renderer.test.ts 11/11 PASS (真实GPU所用几何 position buffer 构造、逐时间求值、独立尾/胸鳍、静音、实际 max amplitude 三角面验证、相同时间复现、低动态、feature gate、registry当前能力、LRC parser)。
- Chromium 158 + ANGLE SwiftShader Vulkan 软件GPU，实际 Vite加载 production src 模块，不编写替代 renderer，检查 31 次实际 draw 和读最终 canvas。运行 experiments/renderer/verify_runtime.py（需已安装 Playwright Python 与可运行 Chromium 路径；脚本使用云端现有 /tmp/chromium），原始 JSON runtime-verification.json。
- 4 个真实上传 PNG 色角 [240,32,48],[32,224,80],[32,80,255],[255,224,48] 与原输入完全相同（C2 half-float）；真实文字叠层像素改变；雨/萤火虫/动态光影每套 strength=0/隐藏 hash 均等底图 20762bc5，strength=1 三套像素变化，t2.4→t9.4→t2.4 每套复原；reduced 在不同时间固定。图片不依赖概念图。
- 真实鲸 C2 t=0 hash 20f5c7cc → t=8 93d1b715 → 返回0仍20f5c7cc。reduced 静音同秒不同实际时间 32001cf1，显式合成高 feature fixture 后 50fd0981。8draw calls、6562三角面、3397 whale vertices、76 个渲染粒子（balanced档当前默认粒子数；不是全部功能上限），明确不同尾部/胸鳍真实几何位移诊断。390×844 真输出 hash db1305d, 光源/背景视野和独立主体均适配。
- 实际截图 runtime-deep-technical-preview.png / runtime-deep-mobile-preview.png（C2峡谷，非最终艺术）。C1、C2-open 保留在独立子目录，source-hash/path版本参考 root QA candidate。0 WebGL error、0 console/page errors、0 外部请求（本地 Vite资产服务）。色彩精度支持当前软件GPU；实际设备/所有Chrome/Safari不可验证，硬件性能不推测。
- 独立导出 Agent 已对更早候选真实 renderAt→readFrame→PNG/JPG/GIF 通过6/6，C2换色精度/层资产后由独立QA重新验证。开发验证不宣称正式v0.2全部产品已验收。
- 本技术环节没有视频生成、没有音乐生成模型、没有付费API。音频测试数据明确是 silence/explicit synthetic feature fixtures，实际 PCM 字段由音频Agent单独接入验证。

## 4. 暂定资产绑定与来源（不代表最终视觉）
- experiments/renderer/provisional-whale/environment.webp (初轮去除主体海水背景，已不再绑定v0.2 C2)
- experiments/renderer/provisional-whale/whale-isolated.png (1774×887 RGBA，真透明alpha；非透明约436,218 px，其中alpha≥250约394,112；基于同项目 v2鲸图定向独立主体层，未用第三方图。边缘少量蓝晕真实观察并作 shader/纹理过滤修正)
- experiments/renderer/provisional-whale/canyon-environment.webp (1672×941，基于同项目 v3/01-deep-canyon-B 静态概念定向编辑生成，真实无鲸/鱼/水母主体；留存附着珊瑚与多层岩拱/光口，主体独立GPU绘制，可后续更换鲸、蝠鲼、鱼流等)
- 前两张是在用户选择新版鲸方向后尝试的原环境/主体；因后续多轮反馈不冻结该最终美术，保留为可复现验证。第三张是唯一额外背景，用于用户暂定峡谷方向实际质量提升，亦是主体选择无关的可复用层。
- 原创静态图生成全部从同项目概念或用户需求描述出发，没有AI视频/商业音源、没有外部参考内容。需要用户明确确认最终方向和公开发布；source/mime/sha以及实际截图仅为当前内部技术记录。最终资产许可由主Agent统一管理。
