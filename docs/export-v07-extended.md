# v0.7 扩展导出：原生动画 WebP 与离线 HTML 音乐卡片

## 生产模块、接入与实际行为

新增 `src/export/{extended-settings,frame-export,webp,card,card-player}.ts`。不修改原有 PNG/JPG/GIF exporter、项目协议或 UI；待主分支集成公共格式与界面。零新增编解码器依赖，不使用 AI 视频、预录视频、MP4/WebM 或伪 MIME。

    import { exportProjectWebP } from '../export/webp'
    import { exportProjectCard } from '../export/card'
    import { validateExtendedSettings, EXTENDED_EXPORT_LIMITS } from '../export/extended-settings'

    const job = {
      project,
      settings,
      rendererFactory: () => createRenderer(document.createElement('canvas'), assetResolver),
      sampleAudioAt: t => sampleAt(frozenAnalysis, t),
      signal,
      onProgress
    }
    const artifact = settings.format === 'webp'
      ? await exportProjectWebP(job)
      : await exportProjectCard({
          ...job,
          audioBlob: settings.embedAudio ? await assetResolver(currentAudioAsset, signal) : undefined,
          confirmedEmbedAudio: settings.embedAudio && userExplicitAudioConsent
        })

`artifact`: blob、filename、mimeType、width、height、frameCount、durationMs；HTML另包含 embeddedAudio、embeddedAudioBytes。只有成功返回，才生成实际下载；失败/取消不得提供部分文件。用户选中实际导出格式后调用对应模块；原有验证器不识别新增格式，所以 UI 需要路由 `validateExtendedSettings(settings, project.duration, format)`，而不是先经过 GIF/PNG/JPG 专用 validator。建议主分支为扩展格式显示「画面序列本地编码」提示，而非视频导出。

两个格式使用 **独立实际 production Renderer**、冻结 JSON 工程快照、真实分析采样、固定时间帧调度。renderAt 后同步读取最终 WebGL 画布并复制至 Canvas2D（不跨异步保留 WebGL framebuffer）。实际 browser canvas WebP 编码，完整处理一帧才进下一帧；不保留巨量 RGBA 帧，不触碰用户当前预览 renderer。每帧前让出浏览器事件循环，支持 AbortSignal；原生 `toBlob/convertToBlob` 一旦开始无法中断，取消会在该原生回调返回后立即丢弃输出、释放独立 renderer。进度以真实完成阶段和帧数回报。所有异常路径释放 renderer/stage。若浏览器将不支持 WebP 的编码静默回退为 PNG，检查实际 MIME/签名失败，明确拒绝，不伪称 WebP。

## 格式与安全预算

| | 动态 WebP | HTML 音乐卡片 |
|---|---:|---:|
| 时长 | 1–30s | 1–30s |
| 帧率 | 5–30 fps | 5–30 fps（音频推荐20–24fps） |
| 最长边 | 1280px | 960px |
| 单帧像素 | 1,000,000 | 600,000 |
| 总像素样本 | 260,000,000 | 70,000,000 |
| 最多帧数 | 900 | 900 |
| 输出大小上限 | 80MiB | 44MiB（包含 Base64 与脚本） |
| 音频 | 不支持 | 默认无音频；本地原始音源≤16MiB |

以上必须同时满足；比如 30s / 30fps / 1280 边通常不满足像素预算。另强制单帧原生 WebP≤12MiB。逐帧预测并累加 Blob/编码长度，达到上限停止并拒绝返回部分文件。毫秒累计边界量化，误差≤0.5ms；合并最后不足11ms的小余量以避免某些播放器强制拉长短帧。真实采样时刻为 start + frameIndex/fps，未生成的最后亚帧尾部保持前一帧。用户可选 JPEG/WebP 质量参数（现有 settings.jpegQuality，无新 contract 字段），建议 UI 文案改用「图像质量」。

### 真正的动画 WebP

`parseNativeWebP` 检查静态浏览器编码结果 RIFF 长度/签名、VP8/VP8L keyframe 头、实际像素尺寸、VP8X/ALPH 结构、块边界/填充、非法动画和重复图像块。只提取实际 pixel chunks，丢弃无关元数据。由 `muxAnimationFrame` 组装完整画布 0,0 的 ANMF，帧时长 uint24，B=1 无 alpha 混合（透明新帧覆盖旧帧不留拖影）；最终 VP8X/ANIM/ANMF RIFF 容器，loop=0（无限循环），声明实际透明通道。不能将视频或静态文件重命名冒充动画图像。

### 真正的离线 HTML 音乐卡片

HTML 由真实 renderer 导出的逐帧静态 WebP 序列构成，不是可再次编辑的工程文件，不假装为实时生成引擎。打包独立帧是为了可控的播放、暂停和音频时钟同步（普通 animated img 无可靠精确 seek）。文件单独保存，断网通过 file:// 即可打开。固定 CSP 哈希脚本，禁止网络连接、外部脚本/iframe、表单、对象；数据 JSON 转义与纯文本标题，只有本次真实渲染像素，不收录工程 JSON / 素材路径。播放器 canvas 画面来自独立 WebP 帧，最多3个在途解码、当前邻域有界缓存，释放 ImageBitmap。真实画面与音频以同一选定区间和毫秒帧边界同步。停止到结尾可重播，支持进度拖动；页面切换不可见自动暂停。无音频时以 performance.now 单调时钟播放；有音频时以 HTMLAudioElement.currentTime 为唯一主时钟，帧落后则跳到最新所需画面，而非拖慢音频。用户**点击播放**才启动声音/画面；无自动声音。低FPS是有意离散帧采样，5–12fps可能超过80ms同步目标；跨浏览器/慢设备解码也可能发生额外延迟。默认建议20–24fps音画、较低分辨率。不得将单次浏览器测量外推到所有设备。

完整音源的隐私和授权：默认 `settings.embedAudio=false`，不读取传入 audioBlob。带音频要求 `settings.embedAudio=true` 且调用者传 `confirmedEmbedAudio=true`（用户单独明确同意）。嵌入当前工程本地 Blob（verifyProjectAsset 实际音频解码、声明字节数、MIME、哈希/时长验证，若工程有SHA必须匹配；实际浏览器 canPlayType 初检）；不传外部URL。卡片可以提取**完整原始音源**，即便用户仅选择一小段播放，所以 UI 确认与卡片文件显示此事实及共享权责，不会暗中截取或重新编码音乐。原音源超过16MiB拒绝嵌入，可选择不带音频，不会自动上传或降质。

## 验收入口

    node_modules/.bin/vitest run --config tests/extended-export/vitest.config.ts
    node_modules/.bin/tsc -p tests/extended-export/tsconfig.json
    node_modules/.bin/vue-tsc --noEmit
    python tests/extended-export/browser_actual.py --chromium /tmp/chromium --long --scene

目前结构/边界 **35/35 Vitest PASS**、独立 TypeScript 及全局 Vue 类型校验通过。测试包含各帧率精确时间、非法规格/内容/尺寸/alpha/header、RIFF ANMF 编排、HTML文本防注入、确认和异常/取消清理。单元测试中 VP8 头部 fixture 仅校验容器结构，不能代替真实像素解码。浏览器 harness 使用真实产品 WebGL2 renderer+本地原创图/合成 PCM，独立 Pillow/libwebp 解码验证实际动画与 PNG oracle 差异；独立 alpha fixture 仅验证透明帧替换路径（真实 renderer 正常输出带背景），不是声称作品场景有透明背景。浏览器真实子系统验收已完成，结果见下节。此处仍不等于最终产品 UI/跨浏览器验收。


## 实际浏览器验收记录（完成）

执行：`python tests/extended-export/browser_actual.py --chromium /tmp/chromium --long --scene --out tests/extended-export/evidence/run2`。
第一次运行5组 WebP 解码/对照均通过，但 Python 试验器在打开 HTML 的 file URI 前因相对路径报错（`ValueError: relative path can't be expressed as a file URI`）。保留 run1 的 console.log；只将试验器的输出目录转换为绝对路径，没有改生产编码器。完整重跑 **9/9 组通过**。独立 Pillow/libwebp 真实解码，抽样帧与 production Renderer 直接 PNG 参考的 RGB MAE（0–255）：

| 真实输出 | 规格 | 实际帧数 / 不同像素帧数 | 解码时长 | 文件大小 | 参考帧 MAE |
|---|---|---:|---:|---:|---:|
| 图片 + 特效 WebP | 384×216, 20fps | 40 / 40 | 2000ms | 263316 B | 1.032–1.047 |
| 夜海生灵 + 特效 WebP | 384×216, 20fps | 40 / 40 | 2000ms | 748920 B | 2.481–2.491 |
| 透明独立 fixture WebP | 160×96, 12fps | 12 / 12 | 1000ms | 5208 B | alpha 0–255，移动矩形旧像素清除 |
| 图片 + 特效 WebP（长时） | 160×90, 10fps | 150 / 150 | 15000ms | 404080 B | 1.567–1.615 |
| 图片 + 特效 WebP（长时） | 160×90, 10fps | 300 / 300 | 30000ms | 806764 B | 1.567–1.660 |
| 无声音 HTML | 384×216, 20fps | 40 / 40 | 2000ms | 385545 B | 1.032–1.047 |
| 有声音 HTML | 384×216, 20fps | 40 / 40 | 2000ms | 641713 B | 1.032–1.047 |

WebP 解码 loop=0，累计时长与计划完全一致。正常工程渲染带背景，alpha 255；透明替换证明使用独立透明 Canvas2D fixture，非产品渲染背景改变。音频关联工程使用本地真实合成音频分析帧（energy 0.114737–0.917534），长时测试为无声音工程。实际浏览器透明测试独立验证半透明像素及新帧覆盖旧透明区域不拖影。

HTML 两种卡片在断网 fresh Chromium 环境从真实 file:// 打开，独立解码所有内嵌静帧、验证固定脚本 SHA256/CSP 与 title 作为纯文本、无外部请求、无自动播放；通过点击实际动画/音频播放、暂停后像素保持、拖动和重播。带声音文件嵌入完整合成 WAV **192044 B**，实际解码 24kHz mono 4s，源文件 SHA256 与提取字节完全一致；选择区间 0.5–2.5s，真实 HTMLAudioElement.currentTime 驱动帧选择。各16个时钟/显示帧同步测量，带声音最大误差 **64.371ms**，无声单调时钟最大43ms，满足本次样本 <80ms 目标。没有外推低FPS、慢设备、其它浏览器或更长卡片性能；跨设备和集成 UI 最终验收仍需进行。

两种格式真实取消在编码第2帧后，分别 AbortError、无返回文件，WebGL2独立 renderer 只创建/释放各1次、只渲染2帧。全程 0 pageerror、0 外部 HTTP 请求，Vite harness 内部 localhost 请求77。35/35结构单测、独立及全局类型检查通过。完整精简机器可读证据：`tests/extended-export/browser-summary.json`；详尽原始日志及输出保存在本地 ignored evidence/run1、run2（不纳入 source distribution）。均为原创合成测试媒体，未使用用户歌曲/私人项目素材。
