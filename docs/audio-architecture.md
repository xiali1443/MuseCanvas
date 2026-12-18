# MuseCanvas 本地音频分析与图形响应技术验证（v0.1 → v0.2）

> 独立技术验证，不是最终产品界面。本地原创分析算法不调用大模型、云端音频服务或第三方媒体生成接口。不将振幅、颜色、随机数冒充音乐特征。

## 1. 开源方案核查及取舍

核查日期 2026-12-18 UTC。如下日期/版本来自项目官方 GitHub REST 的 `/repos/{owner}/{repo}` 与 `/releases?per_page=3`，并与项目仓库许可/发布页核对。未将仓库活跃度等同于功能质量；这些候选未作为运行时依赖安装，因此不声称已验证库的实际性能。

|候选|官方仓库许可|公开维护信息（当时）|适用性与选择|
|---|---|---|---|
|[Meyda](https://github.com/meyda/meyda) · [5.6.3](https://github.com/meyda/meyda/releases/tag/v5.6.3)|MIT|2024-04-21 发布；最后公开 push 2024-07-15，未归档|提供常用 MIR 特征提取；仍需自行处理确定性时轴、节拍置信、展示传输。功能规模可用自有 FFT 完成，v0.2 暂不引入。|
|[Essentia.js](https://github.com/MTG/essentia.js) · [0.1.3](https://github.com/MTG/essentia.js/releases/tag/v0.1.3)|AGPL-3.0|0.1.3 为 2021-06-24 预发行；最后公开 push 2025-12-10，未归档|WASM 及高级节奏、音频分析能力值得后续独立评估；包体/初始化、进程内持有 WASM 内存、许可证分发边界均需额外验证。首版不引入。|
|[WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js) · [8.1.2](https://github.com/katspaugh/wavesurfer.js/releases/tag/8.1.2)|BSD-3-Clause|8.1.2 2026-12-09 发布；最后公开 push 2026-12-18|波形与区间编辑是可用方向；项目已有画布、整轨数据、统一时间游标与导出逻辑。暂不引入第二独立播放器。|
|[Tone.js](https://github.com/Tonejs/Tone.js) · [15.1.22](https://github.com/Tonejs/Tone.js/releases/tag/15.1.22)|MIT|15.1.22 2026-07-12 发布；最后公开 push 2026-12-18|专长合成与调度，用于未来扩展可考虑；当前只是导入、原始音频按绝对时刻播放，不需额外音频图或 Transport。|
|[audioMotion-analyzer](https://github.com/hvianna/audioMotion-analyzer) · [4.5.4](https://github.com/hvianna/audioMotion-analyzer/releases/tag/4.5.4)|AGPL-3.0|4.5.4 2026-01-09 稳定版；5.0.0-beta.0 2026-07-19；最后公开 push 2026-07-19|适合即时频谱；不替代可复现的离线场景评估与 export。只参考交互理念，不复用其源代码。|
|[Web Audio API 1.1](https://webaudio.github.io/web-audio-api/)|W3C Web 标准（非 npm 运行依赖）|官方编辑草案 2026-11-17；[WPT](https://github.com/web-platform-tests/wpt/tree/master/webaudio)|采用浏览器 `decodeAudioData`、`AudioBufferSourceNode`、`AudioContext.currentTime` 和可选 `getOutputTimestamp`；终态用 Worker 和独立纯 TS FFT，不叠加第三方实时音频时钟。实际可用性已用本机 Chromium 验证，其他浏览器待后续独立测试。|

**方案：Web Audio 解码与播放 + 自主、本地、确定性的 TypeScript 数值分析 + module Worker。** 复杂节奏分析仍需更多真实多风格测试；若后续采用新库，应重新审核许可证、依赖、包体与实际测量，不把本方案的 synthetic fixture 成绩等同于通用音乐分析工况。

## 2. 音频数据流与隐私

```
用户文件 / 内置原创 WAV Blob
  → 文件大小 + MIME-independent 实际解码 + 尽力预检时长
  → AudioBuffer（保留原声道；解码采样率由 AudioContext 决定）
  → SHA-256 本地内容摘要 + 会话内有界 LRU
  → 转移独立复制的 PCM 到分析 Worker
  → 24kHz 真实 FFT / RMS / 节拍 / 波形 / 候选能量区间
  → Packed AudioAnalysis（持久工程只引用 asset ID，不自动嵌入超大分析帧）
  → sampleAt(timeSec) / 共享 AudioFeatures → renderAt
  ↓
AudioBufferSourceNode → 每段短淡入淡出 → 主增益 → 本地声音输出
  └→ audio sample clock → 预览时间轴 / 一致导出采样时刻
```

- 不默认上传音频；所有读取、摘要、解码、分析与本地缓存都发生在当前浏览器。没有 API 密钥、用户认证或云端分析服务。浏览器安全上下文若无 WebCrypto，仍正常分析但跳过内容摘要缓存。
- 输入限制：文件 ≤100 MiB，单声道/双声道，分析时长 ≤600 秒，解码后的 PCM ≤240 MiB。HTMLAudioElement 仅使用本地 Blob URL best-effort 预检时长，预检失败/不支持时继续实际 WebAudio 解码，随后权威检查。小型压缩文件在实际解码前可能无法可靠知晓 PCM 大小，不能保证任意畸形文件不会触发浏览器资源限制。超长或未知格式以明确错误反馈，不假装成功。
- 原始 AudioBuffer 用于播放和实际音频导出。分析 Worker 收到真实 PCM 的拷贝，转移 ArrayBuffer 所有权，不 detach 正播放数据。取消分析终止 Worker；Web Audio 自身的解码无法始终立即终止，因此联动前端代际令牌，只接受最新文件结果。
- `AudioAnalysisCache` 默认 24 MiB 会话内 LRU，按 SHA-256 实际源字节 + 解码 sampleRate/channels/length + 波形点数 + ANALYSIS_VERSION 索引；验证所有数值与帧/波形结构，结构化缓存记录损坏则拒绝。会话内重导同文件仍解码用于播放，但不重复 DSP。工程不接受任意外部注入的分析数组；后续持久缓存如需实现，应增加解码引擎/算法版本失效策略和隐私清理。TypedArray 在契约中只读使用，调用方不应篡改。
- 示例音乐 `between-tides-v1` / `潮汐之间 · Between Tides`：项目原创数学合成混音，以 96 BPM、12 小节、30 秒、24kHz 立体声 16-bit WAV 实现，无第三方采样或商业音乐录音。运行时 `createDemoMusicBlobAsync({signal})` 使用可取消 module Worker 生成真实可解码字节（2,880,044 B），同步 `createDemoMusicBlob()` 保留为测试辅助；原始纯合成算法在 `src/audio/demo-synth.ts`。用户提供的音乐始终是本地素材，不应进公开源码。AI协助实现音频合成算法，作者贡献如实说明。

## 3. 特征与算法

|内容|实现规格|
|---|---|
|输入采样|统一 24,000 Hz；48-tap 窗化 sinc + 128 分数相位表，截止略低于目标 Nyquist 防混叠；立体声各自 FFT 并平均功率，避免反相左右声道平均相消。|
|短时频谱|中心对齐 Hann 2048 点，480 sample hop (=20ms/50Hz)，零填充；Radix-2 FFT 重用数组，归一化单边平方幅度；不依赖 RAF 或随机数。|
|频带|低频 <250Hz，中频 250–4000Hz，高频 >4000Hz 至分析 Nyquist。32 组 40–10,000Hz 对数子带，分配边界部分 bin 功率，避免低频空 bin；纯 DC 忽略。|
|能量|真实分段 RMS，95th 分位参考幅度（绝对底线），三频段用同一标尺保持相对可解释性。`bandBalance` 单独保存原始累积功率比例，非动画值。低于 0.0003 RMS 视为极安静，不用增益抬高数字底噪。|
|瞬态|压缩幅度的正向谱差 + RMS 变化，局部均值/方差峰值阈值与约140ms refractory；5ms RMS 窗细化时间。|
|BPM / 置信|检测瞬态间隔与周期相位一致性，48–216 BPM 搜索；惩罚把所有间隔倍分造成的错误倍频。显著低频攻击提供独立证据处理副节拍/八分音符的八度歧义（并非静态将 BPM 除二）；置信是规律性与候选差距的启发量，不是校准概率。少于四个可靠真实瞬态、相位/评分不足时返回 null；只记录实际检测并符合脉冲相位的事件，不凭空插入 beat/downbeat/chorus。|
|平滑与舒适度|宽频 attack100ms/release230ms、20ms步进≤0.11（非EOF），子带 attack75ms/release190ms、步进≤0.13；末尾200ms平滑归零。瞬态/节拍采用 C1 80ms 缓入（分析 peak 在真实事件约+50ms）及 190/250ms 缓出；节拍包络处理适合局部动作，不允许未经亮度限制的全屏闪白。无节拍不伪造周期。|
|能量区间|滚动约900ms 平均能量，高于相对分位/波动阈值，连接持续片段；不把相对高能片段声称为确定“副歌”。恒定纯音通常无可区分的高能片段。|
|波形|直接取已解码 PCM 中真实 min/max，时间间隔明确；可从 2048 样点概览缩放，非合成波形线。|

固定帧顺序：`[energy,low,mid,high,onset,beatPulse,...32 spectrum]`，stride=38、frameStep=.02、sampleRate=24000（分析采样率，与 decoded.sampleRate 区分）。所有时间是秒，数值为有限 [0,1]；`sampleAt` 线性采样两个相邻时刻，任何跳转顺序结果一致。通用控制可用 `contracts/evaluate.ts` 中的纯函数映射，用户空播无数据时返回全0特征但渲染器应保持原先自然基础动画。静音按钮只影响音频监听音量，如果同一音乐仍在播放，真实视觉特征可保持一致，导出不受监听静音改变；无音轨/静音音源必定为零。

## 4. API（同一真实数据链）

```ts
import { loadAndAnalyzeAudio, AudioTransport, createDemoMusicBlob } from 'src/audio'
import { sampleAt, createFeatureFrame, recommendStyles } from 'src/analysis'

const ctx = new AudioContext()                 // per app, reuse, decode may occur suspended
const cancel = new AbortController()
const loaded = await loadAndAnalyzeAudio(ctx, fileOrDemoBlob, {
  signal: cancel.signal,
  onProgress: p => { /* p.phase and p.fraction (0..1 actual stage) */ },
})
const transport = new AudioTransport(ctx, loaded.buffer)
const featureFrame = createFeatureFrame()

// Only inside an explicit user playback gesture:
await transport.play()
const time = transport.currentTime
const audio = sampleAt(loaded.analysis, transport.visualTime, featureFrame)
// renderAt({ timeSec: transport.visualTime, audio, ...shared project and viewport })
transport.pause()
transport.seek(4.2)
transport.setLoop({ enabled:true, start:2, end:8 }) // ≥50ms, inside duration
transport.setMuted(true)
transport.dispose() // when replacing music or tearing down preview; owner closes ctx at app teardown
```

- `decodeLocalAudio(ctx,blob,signal)` 可用于跳过分析的导入流程（仍是真实音频）；之后调用 `analyzeDecodedAudio(decoded,options)` 真实分析。如跳过，界面明确无分析，`sampleAt(null,t)` 静音特征不冒充 BPM。
- 时钟：`currentTime` 源于当前 audio context clock + source offset，暂停保持、循环 modulo，完全不依赖前端帧率；`visualTime` 若浏览器支持，使用 `getOutputTimestamp()` 估计当前接近实际音频设备输出的时刻。设备真实延迟仍需端到端测量。
- 循环区间严格合法，播放时 seek 越界从循环起点继续；暂停时可以预览区间外，下一次播放进入循环。绝对时间的无状态采样保证预览与 PNG/GIF/WebP/后续视频导出可共用，具体渲染效果仍须独立验收。
- 实际导出时帧时间按导出区间/帧率采样，而非同步播放屏幕截图；格式若无音频必须在导出 UI 标注。
- `recommendStyles` 返回可解释本地规则推荐、真实频带/可信节拍说明与小型主题配色；不推断用户情绪、风格标签或真实副歌。

## 5. 可复验技术验证

源代码在 `src/analysis/`、`src/audio/`；使用实际 input/Worker/AudioContext 的 POC 在 `experiments/audio/`（诊断页，非最终视觉）。测试入口：

```sh
./node_modules/.bin/vitest run --config tests/audio/vitest.config.ts
./node_modules/.bin/vite build --config experiments/audio/vite.config.ts
python tests/audio/browser_probe.py --no-build
```

- 26/26 独立模块 Vitest 通过（v0.1 快照）；覆盖 60/90/120/150 × 24k/44.1k/48k、安静、反相波形、频带显著性、防混叠、真实能量阶跃、随机顺序采样、损坏缓存数据拒绝、时间 modulo、原创示例八度歧义辨析。
- 最终实际 Chromium 158.0.8127.0 生产构建 POC 16/16 完成。四套真实 WAV 上传（24/44.1/48k源文件，WebAudio实际解码48k，DSP24k）BPM 60/90/120/150 的相对误差全部0%，onset MAE≤1.67ms，12s音频这轮解码+分析约199–799ms；实际 MP3、Ogg 120 BPM 同样正确（315/305ms）。浏览器计时含实际环境负载，不视作固定性能指标。真实 Worker 取消、重新上传/恢复、SHA256 缓存命中跳过DSP、损坏 MP3 明确反馈、601s压缩文件时长预检拒绝均通过，0页面错误和0外部请求。独立QA应使用独立音源与正式产品入口复验；合成测试正确率不能代表所有商业音乐。
- 软件测量对真实 AudioWorklet 音频图中的六个阈值触发事件与对应资产时间上的分析包络做比较，实际检测 beat 最大差约0.98ms、确定性视觉包络峰值比真实 PCM 阈值约+50ms；当前浏览器输出时间戳比逻辑时钟迟约37ms（单次观测）。音乐暂停/恢复、连续 seek、1.2–1.8s 真实循环均正确。这个方法并未测量物理显示器、扬声器、视频编码器或 GPU 的最终音画同步误差。不同浏览器、物理设备、完整项目与长时间真实设备性能仍须后续测量。
- 原创示例实际解码30s双声道，宽频节拍初始方案误判八分音符192 BPM；增加实际低频攻击相位的八度歧义校正后准确96 BPM（0.854置信，44个检测脉冲，不强行填满48个理论拍点）。`experiments/audio/evidence/browser-results.json`、`audio-playing.jpg`、`audio-demo.jpg` 与 `source.sha256` 保存真实证据。无第三方音乐采样、网络、AI视频、付费生成调用。所有数值与截图均来自真实代码执行，不将 PoC 当作已经完成 v0.2 整体产品验收。

## 6. v0.2 音频入口修复与回归

- 独立 QA 在 v0.1 诊断页复现循环区间的首次点击丢失。精确 DOM 事件追踪表明：先输入暂非法 start 时，在控件上方插入 25.59px 错误行；再输入合法 end 后点 checkbox，真实 pointerdown y=566.8125、end blur 清除错误行，checkbox 变为 y=541.21875，鼠标抬起已不在控件范围内，未发生原生 click。底层 AudioTransport 区间逻辑正常。保留 v0.1 Git 快照作为历史 evidence。修复为 start/end 合并草稿+错误区预留空间；无需显式 Tab/blur 的真实一次点击成功，控件 y=566.8125→566.8125（0px）；已启用循环时暂非法草稿不覆盖旧合法区间。此模式向正式编辑器同步。
- 原创 30s 示例在独立 Worker 内生成 WAV，UI 不吞掉首次生成期间的交互；原始文件内容一致。真实浏览器取消 Worker 后没有陈旧结果回填，重新点击可正常生成/分析为96 BPM。
- 缓存逻辑移至 `analyzeDecodedAudio` 入口，正式编辑器“先解码、再分析或跳过”的两个阶段也共享实际字节摘要缓存；波形点数纳入 cache key，不复用不同分辨率的概览。
- `tests/audio/browser_probe.py` 更新为与正式产品一致的 decode→analysis 分离入口；v0.2 修复后真实 Chromium 同一生产诊断页 18/18 通过，0 JS 页面错误、0外部请求，并明确测量 loop 首击布局，0.98ms 实测 PCM beat 相差与+50ms软件视觉包络峰位保持。当前 evidence JSON 是 v0.2 候选结果。
- 正式产品 smoke 使用 `tests/audio/product_audio_browser.py --dist dist`，通过原生上传、分析、播放/暂停、循环与撤销、文件替换、跳过分析、同一时刻不同真实音源渲染截图检查实际集成；等待完整 renderer/editor 构建后执行。不能把技术诊断页结果冒充整体 v0.2 产品通过。
