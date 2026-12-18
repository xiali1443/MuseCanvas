# MuseCanvas — 架构决策 v0.1

状态：v0.1 技术契约与用户已确认 B 视觉方向；不是成品。先验证高风险技术再实现 UI 与美术，不承诺尚未实测的设备性能。

## 架构分层
- Vue 3 Composition API、TypeScript 严格模式、Vite 单静态应用；组件化新建/分析/创作/导出。用户真实选择的项目状态是唯一数据源；一次 DOM/SVG 编辑交互叠层 (选框、吸附线、标尺) 覆盖唯一作品画布，不在导出中渲染交互 UI。
- Three.js + WebGL2（暂定经 renderer 验证）为主画布。程序化场景使用着色器/网格/粒子/分层美术；文字与普通图层通过正交合成或可确定 Canvas2D 纹理纳入同一导出画面。不同时使用两套编辑场景树。低画质调整粒子密度/渲染尺寸，不改变数据含义。无 WebGL2 时可支持基础 2D 编辑/静态导出并标明高级场景不可用，不能将概念静图冒充动态模板。
- Web Audio API 本地解码及音频时间基准；音频特征采用离线 PCM 分析/可取消 worker，与 display refresh rate 独立。实际音频时钟驱动 playhead，seek/pause/loop 重新设置 source 并从相同特征缓存采样；不由 UI RAF 累加时间。
- 导出直接传冻结工程快照与实际音频特征到同一 renderer，固定 frame index / fps 计算时刻；静态 PNG/JPG 优先直接画布编码；GIF/WebP 使用可验证逐帧编码；HTML 卡片内含编译作品运行代码与明确嵌入的素材，无外链或自动服务上传。
- IndexedDB Blob 与 JSON manifest 分库，事务提交 revision 指针，素材 hash 去重；可恢复版本与 portable 工程包。禁通用 HTML/SVG 代码注入、任意模型代码、第三方远程素材 URL；理解/上传文件前限制尺寸、实际可解码性与类型。
- 本地规则与真实 LLM 适配器共享有界命令协议。真实模式需独立明确配置、同意发送必要 prompt 与参数，不发送源音频/图片；无密钥与默认付费调用，不把离线规则说成大模型。
- Vite 管理前端静态 bundle；默认所有资产本地 relative/bundled，真实项目 no backend。静态资源 HTTP 启动，不能把 file:// 浏览器限制视为产品已上线。在未来审查是否发布公开仓库时，仅公开授权源代码/原创资产，绝不提交私人音乐、API key、用户资料。

## 核心依赖说明
依据官方 Vue TypeScript 指南 https://vuejs.org/guide/typescript/overview ，Vue 单文件组件与 Vite 支持隔离组件；TypeScript 单独 typecheck。复用前一项目成熟栈、降低重复学习与工程成本。Three/WebGLRenderer 官方 https://threejs.org/docs/pages/WebGLRenderer 和资源清理指南 https://threejs.org/manual/pages/cleanup.html；图形 agent 检查实际 WebGL2 和 GPU 清理。Web Audio 规范入口 https://webaudio.github.io/web-audio-api/；源节点 start offset 时间语义见 https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/start ，音频时钟见 https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/currentTime 。资源 Blob 与离线存储参见 https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API 。媒体编码区别于生成式视频；WebCodecs 只作可选分支且需实际 codec support/muxing 验证，https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API 。团队研究各模块依赖和许可证；不盲目安装全部参考开源组件。确切依赖以 lockfile 和元数据为准。

## 数据流：一份工程，多个入口
```mermaid
flowchart TD
    F[本地 File Blob]-->AC[类型/尺寸校验]
    AC-->AS[Asset resolver/IndexedDB]
    AC-->AU[Audio decode + worker analysis]
    AU-->AF[Audio feature sampling by t]
    UI[Editor user interactions]-->P[Typed preview + validation]
    AI[Local rules / opt-in structured model]-->P
    P-->H[Atomic commands and undo/redo]
    H-->S[Immutable Project revision]
    S-->I[Keyframe interpolation + bounded mapping]
    AF-->I
    I-->R[Deterministic renderer]
    AS-->R
    C[Audio clock / seek / export frame index]-->AF
    C-->I
    R-->V[Real live preview]
    R-->X[Encoder / portable dynamic card]
    S-->DB[Debounced autosave + revisions]
```

## Contracts (source authoritative)
See src/contracts/types.ts. Project schema and revision strictly separate persistent data from runtime UI. Primary unit seconds, normalized AudioFeatures 0..1 and 32 log spectrum bins. Transform x/y, width/height logical pixels, center anchor, positive clockwise rotation; stage origin top left. Layers in bottom→top order; no parallel renderer truth. All authored assets referenced by ID. Project must never embed Blob, GPU texture, JS or remote URL. Scene template layer bottom, no more than 1; images/effects/text on top. Each layer has bounded visibility interval [start,end) and optional deterministic seed; media content is sampled at explicit time. Keyframes scope parameter/transform/text numeric or color refs, no arbitrary JS paths. Unregistered param rejected, scene/template/effect ranges supplied by single registry. Audio mapping uses evaluated base value, bounded amount, clamp range, cannot create enormous particle/light jumps.

### Runtime frame behavior
`renderAt({timeSec, audio, project, viewport, quality, motion, transport})` uses only explicit time and state. Seeded analytic trajectories or deterministic simulation time sampling must produce reproducible geometry; avoid incrementing from previous frame or consuming a changing global RNG. Cross-GPU pixel bytes may vary within tolerance: determinism acceptance records device, resolution, repeated fixed inputs and differences, does not claim global bit equality. During playback, audio clock authoritative; when paused/scrubbing/export, explicit playhead; neutral static ambient uses orderly time rather than fabricated beats. Renderer prepare decodes once, handles stale loads with abort/epoch; resize output preserving aspect; readFrame returns real canvas; dispose textures, materials, geometry, render targets, listeners, worker, URLs. Canvas/editor selection remains outside output.

### UI state
Viewport pan/zoom, selection, focused panel, drag-in-progress and playback status ephemeral; authored edits atomic command transactions, merge pointer move to one undo; transient preview clone, cancel no mutation; no history entries on playback/pan. Locks, visibility, ordering, target referential integrity and schema validation maintained by all entry points, including AI and import. Missing asset diagnosed on import/open, no silent fallback that changes creative output. Unknown schema version fails with understandable migration notice.

### Safety / performance budgets
- Safe bounded arrays/assets: max 120 layers, 5000 frames, 96 assets (64 MiB each, 256 MiB archive total), 100 operations per transaction; refine with PoC. Enforce bounded known IDs, no prototype paths, no unsupported tags; decoded pixel/PCM memory and file sizes bounded before expensive work where possible.
- Preview 60 fps target; 30 fps lower mode, capped/smoothed per-frame brightness and camera movement. Measured cloud SwiftShader or browser results not physical-device promises.
- Worker cancellation, renderer scene switch disposal, no per-frame allocation of massive buffers. One real WebGL context for normal editing; export limited/concurrent disabled; if renderer requires separate output context, release after export.
- Export exact frame times, structured progress, cancellation cleanup, reject unreasonable dimensions/frames and solve via scale/fps presets. Real output must be decoded and re-opened in QA.

## Version and reproducibility
Repository initialized locally, no public repository authorization for MuseCanvas confirmed yet. Commit v0.1 only after docs/art and review evidence are integrated; assign each milestone immutable tag. Freeze independent QA artifact hashes before release. Save checkpoint source bundle privately if needed to recover from cloud lifecycle. Explicitly report every public push success/failure with remote ref, never equate commit and push.

## v0.9 application extensions

The song-specific workflow in src/song-ai uses real local decoded PCM and existing DSP to derive a bounded profile. A strict request identity and separate owner confirmations protect configured text-plan and static image-generation requests. Returned visual recipes are validated against the existing effect registry; static raster bytes undergo bounded header/container and native decode checks, then a real image project and a single reversible recipe transaction are committed. The audio asset and analyzed PCM remain local. Local-rule plans and default flagship templates provide a no-network route. See docs/song-ai-core.md and docs/song-ai-ui.md.

LiteStudio and the professional workspace share the same useStudio ProjectHistory, asset resolver, transport and export path; switching changes the UI, not the authored project. A single LiveCanvas renderer mounts at any time; preview readiness and keyboard focus are reestablished while preserving the project timeline position. The lite controls expose only verified safe properties of actual layers and do not overwrite locked layers, keyframe tracks or authored mappings. See docs/lite-studio.md.
