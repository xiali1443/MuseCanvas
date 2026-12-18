# v0.2 P0 本地图片/GIF 媒体导出实现

## 实现边界

生产入口 `src/export/index.ts: exportProjectMedia`，只启用 PNG、JPG、GIF。媒体导出是当前工程真实 `Renderer.renderAt/readFrame` 的本地编码，非录屏、非截图 DOM、非预制视频、无生成式视频模型。v0.1 动态 WebP、工程容器及离线 HTML 卡片验证保留在 `experiments/ai-export/`；现阶段不会在产品 UI 中把这些隔离 PoC 假称可用。

```ts
const artifact = await exportProjectMedia({
  project, settings,
  rendererFactory: () => createRenderer(document.createElement('canvas'), currentAssetResolver),
  sampleAudioAt: t => sampleAt(frozenActualAnalysis, t),
  signal: abortController.signal,
  onProgress: ({phase,completed,total}) => updateProgress(phase,completed,total),
})
// artifact: actual Blob, safe filename, MIME, width/height, frameCount, durationMs
```

- 快照在调用入口深度克隆并冻结；独立 renderer async 创建、`prepare(project,signal)`、同步 `renderAt()` 后立即将真实 GL 输出复制到一个复用 Canvas2D（不能等浏览器帧交换再读默认缓冲）；编辑器选择框/辅助线不录入。每帧按实际分析时间（起点+帧索引/帧率）读取同一数据；没有登录、音频上传或支付调用。如果用户跳过分析，显示基础环境动画/未分析说明，不假称真实音频响应。导出 GIF 本身不含声音，用户听歌只用于计算视觉，不嵌入媒体文件。
- PNG `image/png` 原生编码，保留实际透明度；JPG `image/jpeg` 原生编码，透明区域以工程背景合成。GIF `gifenc@1.0.3` worker 按帧量化、索引、LZW 写入，一个 RGBA transferable 帧在途。实际图像 Blob 检查魔数，PNG/GIF 检查实际头尺寸，GIF 尾部 trailer 校验。
- GIF 帧延时使用累计 centisecond 边界（例如 24fps 的 40/50ms，而不是每帧固定四舍五入使总时长漂移；30fps 30/40ms），极短末段合并前一帧，避免播放器对 0/10ms delay 的自行加长。输出总时间误差至多约 5ms 量化误差，整秒区间精确。
- 静态范围最长边 4096，16MP；GIF 1–30s、5–30fps、单帧最长边 1280 / 1MP、最多900帧、总像素工作量≤260MP、80MiB实际文件上限。分辨率预设保持工程比例；超界说明降低帧率、时长或尺寸。阶段报告真实 prepare/render/encode/pack/complete 及已处理帧，UI 可将阶段映射为单调总体进度，而非伪造定时进度条。
- AbortSignal 检查初始化前后、素材准备、每帧渲染前后、worker 往返、pack与原生编码完成后。GIF 取消立即终止 worker；原生图片 encoder 可能不可抢占，完结后丢弃。取消不产生可供下载的 Blob。独立 Renderer、编码 Worker 和 staging canvas 都在 finally 清理，即使失败/取消。窗口关闭中断；不要因为编辑器 UI 更新而复用其画布或修改播放位置。
- 用户明示下载触发后，编辑器从真实 Blob 创建本地 ObjectURL 并稍后撤销。文件名去路径/控制字符、Windows 保留名、UTF-8长度限制；不上传外部服务。GIF/JPG 透明度有格式上限，GIF 256色与调色量化可能有色带/帧间变化；对真实艺术模板单独验证，后续 WebP优先保留细腻渐变与透明。

## 单元验证

`npm exec -- vitest run --config tests/export/vitest.config.ts`：16/16 实际通过。覆盖 15/30s 精确帧时钟及末帧合并，尺寸/像素预算、格式/禁音频/非法时间、画布比例与安全文件名；取消前不实例化 Renderer、异步创建中取消/prepare失败的资源释放、缺分析采样器拒绝、项目进入异步任务前即快照、取消不假报完成。

## 真实浏览器验证

`tests/export/browser_actual.py` 使用独立技术入口 `browser-harness.html` 与实际生产 `src/export`、`src/renderer`、真实 PCM分析；加载原创测试图片或真实旗舰深海场景，加三个已实现特效；对实际文件使用 Pillow 解码、PNG/GIF首帧与同一Renderer直接 readback 比较、检查帧数/持续时间/循环/不同像素和真实取消释放。运行命令：

```bash
python tests/export/browser_actual.py --chromium /path/to/chromium
```

实际运行结果（云端 Headless Chromium 158 / WebGL2，模板美术当时为 `artStatus=provisional`，不是最终用户选定美术的正式验收）：**6/6 PASS**，测试真实分析的合成 PCM（GIF 期间能量帧 .263–.621），当前三种实际特效渲染。

| 真实产物 | 尺寸/帧数/时长 | 字节数 | 与直接生产 Renderer 对照（RGB MAE） |
|---|---|---:|---:|
| 深海技术预览 PNG | 1920×1080 / 1帧 | 1,971,400 | 0（逐像素一致） |
| 深海技术预览 JPG | 1920×1080 / 1帧 | 270,554 | 1.059/255 |
| 深海技术预览 GIF | 360×203 / 24个不同帧 / 2000ms | 739,396 | 4个时刻样本 1.994–2.174/255 |
| 实际上传测试图 + 三特效 PNG | 1920×1080 / 1帧 | 796,259 | 0（逐像素一致） |
| 实际上传测试图 + 三特效 GIF | 360×203 / 24个不同帧 / 2000ms | 342,683 | 4个时刻样本 1.518–1.664/255 |

两个 GIF 真实无限循环，文件逐帧实际解码；深海 GIF 测试总耗时约1.27秒、图片 GIF 约1.09秒，仅该短区间、尺寸、设备和技术美术，不是长时普遍性能保证。真实 worker 在第2帧完成后取消，AbortError、未生成完成结果；所有导出独立 renderer 各创建/释放一次（真实 `webgl2` backend），项目数据不变。0 pageerrors、0 外部请求。非物理设备/生产 UI 验收。原始媒体、直接渲染对照与日志在 `tests/export/evidence/`（git ignore），摘要 `tests/export/actual-export-summary.json`。

最终美术冻结后需重跑；独立 QA 另通过真实编辑器 UI 导出按钮、真实下载、取消与异常场景验证完整用户流程，不能用本技术入口代替产品验收。
