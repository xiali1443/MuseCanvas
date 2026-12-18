# MuseCanvas v0.1 — 本地创作助手、工程持久化与媒体导出技术验证

**状态：v0.1 隔离原型已验证，不是已完成的正式编辑器或六套模板。** 真实用户数据未进入测试，所用画面为确定性 Canvas 测试图；音源是本地程序生成的短 WAV。UI 设计由独立视觉方案决定。本模块只负责可编辑的参数计划、项目存储和真实媒体编码，不生成 AI 视频、不请求付费服务、不上传素材。

## 1. 采用的依赖与取舍

2026-12-18/19 查询 npm registry 与官方项目文档。npm 发布时间不等于 GitHub 最后提交日期；GitHub API 请求本环境超时，故不声称已核验最新 commit。

| 组件 | 核验的版本 / 发包记录 | 许可证、技术特征 | 选择 |
|---|---|---|---|
| [gifenc](https://github.com/mattdesl/gifenc) | 1.0.3，2021-03-07；0 运行时依赖，实际安装 ESM 9,098 字节 | MIT；量化、索引、LZW 逐帧写入，可在 Web Worker 中执行；npm 版本较老 | **P0 选用，锁版本及包完整性**；自建一帧在途 worker 协议、自主管理终止/时序，测试真实 GIF 解码；发行附许可证 |
| [gif.js](https://github.com/jnordberg/gif.js/) | 0.2.0，2016-12-06 | MIT；内建 worker、帧量化与抖色；npm 发包时间更老 | 不重复引入，作为后续调色质量备选 |
| [Canvas `toBlob`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) / `OffscreenCanvas.convertToBlob` | 本环境实查 PNG/JPEG/WebP MIME 全部真正生效 | 浏览器原生 encode；请求不支持的格式可能得到 PNG fallback，因此必须检查实际 MIME/文件魔数 | **P0 PNG/JPG + P1 WebP 画面压缩** |
| [WebP RIFF spec](https://developers.google.com/speed/webp/docs/riff_container) | 规范页面 2025-08-07 更新；本原型自行实现小型封装器 | 复用原生静态 WebP 像素编码，组装动画扩展头、全幅帧控制区块；未使用视频模型或原始视频 | **P1 动态 WebP**，严格 RIFF 长度/像素尺寸/合法帧校验，独立 Pillow 解码验证 |
| [ffmpeg.wasm](https://ffmpegwasm.netlify.app/docs/faq/) | `@ffmpeg/ffmpeg` 0.12.15、`@ffmpeg/core` 0.12.10，均 2025-01-07；core npm unpacked 64,689,644 B | wrapper MIT、核心按 FFmpeg 及外部库许可证，registry core GPL-2.0-or-later；重 payload、浏览器 CPU/内存负担、线程版本部署约束 | **P0/P1 不引入**；若以后确需视频格式转换，单独评估实际构建及许可证 |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | 1.66.8，2026-12-15，近期发包 | MPL-2.0，TypeScript、WebCodecs 音视频编码与封装、可 tree-shake；[官方文档](https://github.com/Vanilagy/mediabunny/blob/main/docs/guide/supported-formats-and-codecs.md) 未提供此次首选的 GIF/WebP 写入流程，[维护者议题](https://github.com/Vanilagy/mediabunny/issues/384) 仍讨论 GIF/WebP 动画 | P2 可选 MP4/WebM 候选。不能将它声称为已经完成的 GIF/WebP 支持，不能牺牲 P0/P1 |
| [WebCodecs VideoEncoder](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder) | Chromium 158 探针存在接口；未实际验证所有 AVC/VP9 支持 | 安全上下文、编解码支持依浏览器/平台、输出编码块还需容器 | P2 才作 `isConfigSupported`、真实文件解码和音画同步；本次无视频编码依赖 |

P0 唯一新增运行依赖建议为 `gifenc@1.0.3`，其他全部浏览器 API 与自主逻辑；正式根 lockfile 安装后记录包 SHA/许可证。旧包风险通过隔离 worker、版本锁定、有限输入与回归测试控制，不以历史发布日期认定仍获维护，也不盲目为新依赖而替换。P1 WebP 若浏览器不支持真实 WebP encode，应提示不可用并选择 GIF，不把 PNG 假称 WebP。

## 2. 统一 AI 执行协议

依赖根 `src/contracts/types.ts`、`validate.ts`、`transaction.ts` 作为唯一项目/参数语义。`experiments/ai-export/ai.mjs` 使用注册描述符注入及明确的 Command 数据结构，所有计划必须经过真实共享事务校验。当前测试读取 `design/renderer-params-proposal.json` 验证计划语义，不等于该参数已实现视觉渲染；正式运行时只提供实际已实现、已通过验收的描述符与模板。界面如果找不到可用模板/参数/选中目标，必须报告未支持。

### 2.1 本地规则辅助（默认免费；不能称作真实 LLM）

入口预期：

```ts
parseLocalIntent(prompt, { project, registry, selectedLayerId, highEnergySegments })
  // -> AICommand {baseRevision, operations, summary, warnings, unsupported}
validateAndPreview(plan, project, sharedReduceCommands, registry)
  // -> before, after, changes, canApply, requiresPartialConfirmation
commitConfirmedPreview({preview, currentProject, confirmed, confirmedPartial, reduceCommands})
  // -> new validated Project (one history transaction; editor responsible for persistence)
```

规则按中文词组识别模板、雨滴/雪/花瓣等 15 类特效名称、加入/移除/关闭、颜色、密度/速度/强度、音乐响应映射、时间区间、画布比例、取景 `contain`、文字内容/字体/字号/字重/对齐、混合模式、花朵开合与明确起止时间＋起止值的参数关键帧。最终值来自当前项目参数（或注册默认值）和明确规则；不是凭空构造数值分析结果。粒子“少一点”默认相对减少 35%，提示并展示真实新旧值，指定百分比按实际数值计算。具体 UI 语言在 v0.6 用户测试后打磨。

- **未提供可靠音段不伪造副歌。** “副歌时出现流星”需要真实分析提供高能量候选段；若有，注明只是能量候选不是副歌/歌曲结构识别，并要求确认。如果没有，明确未支持，不把流星安排在任意时间。
- “改竖版，主体不裁切”产生 `setCanvas` + 现有图片 `updateImage.fit='contain'`；不声称 AI 识别了语义主体或可自动解决任意遮罩/模板构图。锁定图片无法改变取景时提示受限。
- `baseRevision` 只在预览建立时记录。预览在副本执行，主工程与历史不变；差异表同实际 before/after 计算，不依赖模型的成功声明。确认时再次检查项目 ID、revision 与内容，陈旧计划必须重新预览。含未支持子句需单独确认只应用有效部分；完全未支持/冲突/无差异时禁止提交。
- 拒绝矛盾操作（添加又删除同一层、不同值重复写同一属性）、越界值、恶意对象字段/访问器/任意属性路径、执行脚本、联网/读取任意文件/付费指令。禁止自动 `putAsset/removeAsset/setAudio/setSceneCover/setTitle`、擅自绑定现有私人歌词或改变图层锁定状态。模型输出提示词/文字只以文本显示，不注入 HTML。共享 reducer 进行 ID、类型、参数、图层锁定、轨道、范围、seed 和数据总量校验。
- Editor 负责在真正的确认按钮按下后把全部 operations 作为一个事务提交；历史撤销用共享 `restoreContent` 恢复原内容并增加单调 revision，保证后续编辑、撤销及旧预览交叉场景不会出现静默覆盖。

### 2.2 可选真实模型适配器（未接入、无默认调用）

`generateModelPlan({prompt, project, registry, adapter, approved, signal, timeoutMs})` 是接口验证。默认拒绝真实调用，必须另由用户明确授权和配置适配器。正式候选可以是用户控制的本地服务或明确同意的 HTTPS 转发服务；服务密钥在用户控制的服务端，不写进前端/仓库/导出工程/IndexedDB。不得在生产静态包中提供可偷偷付费的默认 URL；无配置仍完整走本地规则路径。

调用前 UI 展示真实模式、授权情况、传出的数据（用户本次输入、画布/时间范围、匿名化图层类型和已注册参数，不包含音频 Blob、图片 Blob、素材名、工程名及用户文字层内容、账户令牌）。返回严格 JSON；超时默认 15s，AbortSignal，错误提示并继续手动编辑或本地解析。即便模型返回结构化数据，仍走同一 allowlist＋共享事务校验和显式预览确认。测试仅为注入假 adapter 以验证拒绝未授权、超时、字段脱敏、无效 JSON 和恶意命令；**没有调用或测试真实 LLM**，本地规则也不冒充真实 LLM。

## 3. 工程文件与 IndexedDB 设计

### 3.1 持久化

IndexedDB 数据库结构独立版本 `DB_VERSION=1`，对象仓库：

- `heads`：`{id, revision, previousRevision, title, savedAt}` 最新已提交指针，供最近项目。
- `revisions`：主键 `[id,revision]`，冻结结构化 manifest，保留上一完好版本。
- `blobs`：主键 SHA-256，存真实 Blob、字节数、规范 MIME。相同内容跨素材 ID、跨版本去重。

先在事务外校验/计算真实文件 SHA，构造完整快照；然后单个读写事务 `heads + revisions + blobs` 比对预期持久版本，写入缺失内容、版本快照、最后更新 head。仅事务完成才显示保存成功；浏览器支持时请求严格 durability（仍不承诺断电前已物理落盘）。多窗口旧 revision 冲突不自动覆盖。注入写入内容后、更新 head 前异常，事务回滚旧 head/旧数据不变；真实刷新重开数据库并重新验证 Blob 哈希。缺失/损坏素材报告具体 ID，允许浏览此前完好版本或从原工程包恢复，不自动以空内容冒充原作品。

正式 v0.7：防抖自动保存（例如 0.8s）、串行 save queue、dirty/正在保存/已保存/失败标签；新修改在写入期间排队而不覆盖快照。素材导入时计算并验证一次 SHA，Blob 不可变，反复仅编辑参数时复用已验证 hash，避免每次 autosave 重读大音频；跨持久化记录验证按需进行。保留最后 5–10 个已提交修订与手动检查点，其余清理时以所有保留工程引用的 hash 作事务式安全 GC；不可删除仍被引用素材。先检测 `navigator.storage.estimate()` 作为近似提示，真正 catch `QuotaExceededError`；`persist()` 需浏览器允许且不能保证。不同浏览器/不同 origin（含 localhost 端口）存储独立，浏览器清理、隐私模式、配额/硬件异常仍需手工工程文件备份。v0.1 已实测事务中断、同 ID 重复保存与真实刷新，**未实测系统断电、浏览器清站、真实配额耗尽和多物理设备**。

### 3.2 自包含 `.musecanvas` 二进制容器

避免 base64 膨胀和 zip 解压路径/压缩炸弹；将纯 JSON 工程和素材原始字节封装，无可执行内容。`bundle.mjs` 的明确布局：

```
[8 byte magic ASCII MCANVAS + NUL]
[4 byte little endian container version = 1]
[4 byte little endian manifest UTF-8 byte length]
[manifest JSON UTF-8, <= 2 MiB]
[record 1 raw blob bytes] [record 2 raw blob bytes] ...
```

manifest = `{format:'MuseCanvas', version:1, project:Project, assetRefs:[{id,sha256}], records:[{sha256,mime,byteLength}]}`。每个声明的素材（包括确实依赖的内置素材）须经 AssetResolver 提供真实字节；按 hash 去重，清单中 record 顺序确定 payload offsets。`builtinKey` 必须在共享已编译白名单，调入新版本时不允许从未知地址下载。工程文件数据结构与本地项目一致，可继续编辑，不把一张合成 PNG 当作工程。`schemaVersion`/容器版本不同职责；当前拒绝未知版本而不偷偷迁移，未来只增加显式、纯函数、可测试迁移与备份。

导入边界：最大 96 个素材、单素材 64MiB、项目文件 256MiB（含清单），拒绝超深/巨大 JSON、重复 ID、未引用 records、缺失 records、截断/尾部多余字节、非法 magic/version、危险对象字段/访问器等。素材 MIME 不信任扩展名；图片 PNG/JPG/静态 WebP 魔数和像素头预检限制最大 8192 单边/32MP，JPEG 有限头部扫描、压缩数据实际解码校验；静态上传原型不导入动态 WebP（不能无说明吞帧）。SVG/HTML/脚本不作为图像素材；音频有魔数预筛查并交由音频模块真实解析，歌词 UTF-8 纯文本限 1MiB。必须传入共享 `assertProject` 以及导入图片/音乐实际解码检查器；测试 PNG 和 WAV 实际解码、元数据与尺寸/时长相符。对恶意压缩音频超长/过多声道，正式音频导入层应先做格式/metadata时长检查，再按时长、采样率、声道与内存预算实际解码；不能仅依赖 MIME 魔数。

SHA-256 核验完整内容和回传一致性，可检测损坏，不是数字签名或作者身份认证。导入后若工程实际字体/内置资源版本不兼容，显式提示。用户意图确认前先返回 import preview（工程名/素材数/总大小/缺失或冲突），不修改现有已保存工程；需要时复制成新 ID，不能自动覆盖。

## 4. 实时渲染导出

正式 v0.2 目标接口（v0.1 已验证独立编码组件，待接实际 renderer）：

```ts
exportProjectMedia({ project, settings, rendererFactory, sampleAudioAt, signal, onProgress })
  // -> Promise<{ blob, filename, mimeType, width, height, frameCount, durationMs }>
```

`settings` 使用根 `ExportSettings`，先共享验证再进行格式特定预算检查。`rendererFactory` 生成**独立** renderer 实例（脱离编辑器预览的同尺寸 canvas，与当前素材 AssetResolver），`prepare(snapshot,signal)`，固定项目快照/素材引用/分析结果。每帧按照确定时间 `t_i=start+i/fps` 读取真实音频特征 `sampleAudioAt(t_i)`，调用 `renderer.renderAt({timeSec,audio,project:immutableSnapshot,viewport,quality,motion,transport:'export'})`，立即从 `readFrame()` 复制到复用 Canvas2D staging buffer，再异步编码；不在浏览器合成交换后读取 WebGL 默认缓冲，不调用 WebGL canvas 的 2D getContext。不做 DOM 截图，不暂停/扭曲用户正在编辑的画布，不改变用户播放指针。末帧按区间实际长度量化（GIF 10ms tick、WebP 1ms tick，避免浏览器过短帧延时兼容问题）。指定整秒区间的 15/30 秒已实际解码核验。

- PNG/JPG：静态尺寸最大 4096 单边/16MP；1080x1080、1080x1920、1920x1080、1080x1350 等高质量输出在预算内。PNG保留真实 alpha；JPG需显式背景色 flatten，质量 .92 建议。
- GIF：真实透明度有限，P0选择画布背景 flatten（说明不支持音频）。每帧传 transferable RGBA8 给一个 worker，gifenc量化、索引并逐帧编码，严格帧顺序。只有一个 RGBA 帧在途，不缓存所有原始全幅帧；有增量文件上限。`terminate()` 可以中断工作线程。当前 PoC 每帧局部色表，GIF 256 色限制造成色带、帧间色表可能轻微跳色；真实六模板 QA 需对渐变/肤色/星光进行定量检查，必要时以少数采样帧形成稳定全局调色板对比（或建议 WebP）。不能用 GIF 假称无损。
- Animated WebP：复用 native canvas WebP 编码，然后仅提取有效像素 chunk（VP8/VP8L 与必要 alpha），根据 WebP RIFF 规范封装 VP8X、ANIM 和独立全幅 ANMF 帧。校验尺寸、长度、帧时间、alpha flag，不携带 EXIF、远程地址或用户敏感元数据。支持真实 alpha；全幅无 blend 覆写，不重叠上一帧。只保留压缩输出 Blob，不保留原始帧。低端设备若 native WebP encode 不支持，明确禁用该格式并推荐 GIF。
- P0 动态预算（比根通用约束更严格）：1–30sec、5–30fps、最长边≤1280、单帧≤1MP、≤900帧、总像素工作≤260MP、输出≤80MiB。推荐默认 360–480px / 12FPS，15s；长 30s 或较大场景建议调低 fps/尺寸。实时估计使用确定像素工作量，文件大小需试编码后才可估算并注明场景相关，不能承诺具体 MB。静态选择 1080 或 1440 等不牺牲动态。真实 GPU 资产、CPU 量化、设备内存细节需 v0.2–0.9 复测；最终不假称任何硬件性能。
- 进度为可信的阶段 `prepare/render/encode/pack/complete` 与已完成帧数/总帧数；不要以固定假时间走进度条。用户取消则 AbortController 传入准备/渲染/编码，GIF worker terminate，原生 `toBlob` 不一定可立刻中断：完成后检查 signal、丢弃结果，**没有半文件下载**。重试新任务及资源清理；导出结束释放独立 Renderer、Worker、staging canvas、临时 Blob URL。导出结果只有在实际成功返回 Blob 后创建下载链接，下载后撤销 URL。

### 4.1 P1 可离线 HTML 动态音乐卡片

真实离线 HTML，不将提前导出 GIF/视频当作实时交互。正式版独立静态构建入口，把同一 Renderer、确定性评估逻辑、内置/经用户确认素材、画布比例、快照等打包为自包含可信 JS/CSS + 数据。PoC 用同一个 `renderDemoAt` 可信本地函数测试 `file:` 离线行为和结构化 JSON 转义；用户数据绝不作为可执行 JavaScript（包括模型输出、工程文本、`</script>`）。限制 CSP `connect-src 'none'`、谨慎开放必要 img/media `data:/blob:`、无网络模块/CDN/外传。正式 bundle 使用编译产物，不以用户字符串 `eval`。分享 HTML 文件而非伪造云端作品链接。

默认无音频的卡片以确定性自然基础动画运行；若用户明确启用，将授权的本地音乐与已分析特征、选定区间嵌入（可选择包含真实区间音源或整段原音源；PoC 只支持显式整段音源嵌入且提前明确说明文件含完整音源、播放指定区间）。生产优先支持真实选定区间裁剪，用户无授权时不嵌入音源或私有音乐派生特征（除非另选其实际含义）。首次用户点击才播放并提供暂停；含音频使用 `audio.currentTime` 为主时钟、恢复/跳转/循环依据真实时长，通过共享分析/音源 hash 确保对齐。原型无音频与合成 WAV 卡片均在真实 `file:` 离线环境播放/暂停通过；**没有使用最终视觉渲染器或声称完成产品音乐同步**。正式高能段/音画同步仍需音频 agent 与独立 QA 实测。

## 5. 可复核证据（v0.1，不属于最终用户界面）

环境：Dot 云端 Node v24.24.0，Chrome Headless 158.0.8127.0，真实 Chromium 浏览器，Python Playwright 与 Pillow 实际解码。所有采样使用合成测试画面及程序生成 WAV，无商业音源。

### AI 计划/事务

54/54 Vitest 通过（`experiments/ai-export/tests/local-ai.test.ts`，真实根 `previewAIPlan/applyTransaction/restoreContent` 与提议 registry，不是自定义假 reducer）。覆盖至少 30 条自然语言案例：15 单项特效、组合、真实候选能量段、无候选不伪造、密度速度透明度与颜色、越界、删除/锁定、范围非法、模板切换、花开收拢/时序关键帧、竖版 no-crop、文字、字体参数、混合模式与真实音频映射、多轮版本冲突/撤销、未知需求、矛盾值、恶意操作、未配置真实模型、不授权、超时、数据脱敏、无效模型 JSON、明确 partial preview/commit、accessor 无执行。

### 媒体输出（实测，非最终艺术性能）

| 输出 | 尺寸 / 频率 | 实际解码 | 文件大小 | 编码渲染用时（低复杂度测试图） |
|---|---|---|---:|---:|
| PNG | 1080×1080 | 1帧；alpha0–255，重复同一时刻 SHA 一致 | 64,201 B | 未作为 GPU 性能指标 |
| JPG | 1080×1080 | 1帧；alpha恒255，背景填充 | 53,001 B | 同上 |
| GIF | 320×240 / 12fps | 24帧，2,000ms，循环 | 193,445 B | 约 0.36s |
| WebP | 320×240 / 12fps | 24帧，2,000ms，循环 | 150,404 B | 约 0.33s |
| WebP透明动画 | 160×160 / 10fps | 10帧，1,000ms，alpha0–255 | 36,720 B | 约0.08s |
| GIF / WebP | 360×360 / 12fps | 各180帧，15,000ms | 1,748,198 / 1,411,576 B | 约2.14/3.07s |
| GIF / WebP | 320×180 / 10fps | 各300帧，30,000ms | 2,006,794 / 1,648,122 B | 约2.03/3.13s |

所有动图验证真实解码帧数/持续时间/循环标志/像素角标方向和不同帧像素，不凭文件名确定结果。GIF/WebP 导出第3帧后取消，未产生完成结果且再次导出成功。基础 11/11 browser probes、extended 15/15（新增4项15/30s），安全硬化后再实际通过11/11。浏览器记录 0 外部请求，0 pageerror。独立离线 HTML 测试：默认无音频；明确嵌入合成 WAV 版本真实 `audio.currentTime` 前进，播放及暂停时视觉变/静；含试探性 `</script>` 的标题只作数据，不插入额外图片/代码或外部请求。文件打开不需注册/云服务。没有实测 Safari、Firefox、物理手机、真实高复杂度 WebGL 和长期内存；不要根据此表宣称最终性能目标达标。

### 工程持久化

真实 PNG/WAV 自包含 roundtrip，Project 完全相同、资产 SHA 匹配、3 个素材 ID 对应 2 个唯一 Blob。修改后存 rev1；旧 revision 并发写冲突，显式事务中断后检查仍 2 个 revisions、2 个 blobs、head rev1；真实页面 reload 后恢复工程名、revision、素材 SHA；此前 rev0 保留。变更 payload 一字节、额外尾字节、错误版本、错误 MIME/文件签名均拒绝。实验产物包含真正 `.musecanvas`、实际解码媒体、离线 HTML；原始证据不要混入公开发行包（全为合成测试数据也仅是技术证据）。

### 复现

```bash
# 项目根 npm ci 后
npm --prefix experiments/ai-export ci
npm exec -- vitest run --config experiments/ai-export/vitest.config.ts --maxWorkers 1
# Python playwright、Pillow；提供可运行 Chromium 可执行路径
python experiments/ai-export/browser_probe.py --chromium /path/to/chromium --extended
```

实验 `harness.html` 与 `browser_probe.py` 启动短生命周期 localhost Vite 服务、真实 Chromium、Pillow decode，详细日志及文件写入 `experiments/ai-export/evidence*/`（git ignore）；`evidence-summary.json` 记录可复核输出摘要及 SHA。维护边界：本轮没有落入正式 `src/ai/project/storage/export` 生产模块。v0.2 首先实现 `src/export` 对共享真实 Renderer 的 PNG/JPG/GIF 与可取消/预算/progress，WebP/HTML 在 v0.7；v0.3 持久化；v0.6 生产自然语言计划与编辑器接入。每阶段以使用者真实入口重验，不能把 POC 成绩当最终验收。
