# 通用叠加效果：独立渲染验证

此探针直接调用 `AdvancedEffects.draw()` 和产品的 `LayerCompositor`。它既不使用预制片段，也不假借场景缩放/视频生成展示效果。静态美术概念仅用作验证叠加的本地背景，不代表已实现对应场景。

## 运行

```sh
npm ci
npm run dev -- --port 5199
python experiments/advanced-effects/browser_probe.py preview 5199
python experiments/advanced-effects/browser_probe.py verify 5199
```

验证环境使用 Linux Chromium（脚本中的 `/tmp/chromium` 可改为自己的 Chromium 启动位置）、Playwright Python、NumPy 和 Pillow。实际走 WebGL2 流程，云端为 SwiftShader，不能代替手机/实体显卡性能验收，报告不宣称实际 FPS。测试程序不访问外部网络。原始背景、截图和测试音频信号均来自本仓：测试信号是 9 秒内存合成 PCM，调用生产 FFT/DSP 计算真实频带。它不是用户歌曲，也不是伪造的分析业务数据。

- `preview`：十项实际效果的中性底色与本地美术背景首轮图，以及 GL 错误/资源释放检查。
- `verify`：固定时刻回放、随机种子、真实音频响应、零响应、低动态、质量参数、正方形/横屏/竖屏/4:5、多效果/混合方式/透明度等。对于频谱，固定输入频带不应产生与声音无关的假运动；真实 PCM 频带变化时才有区别。
- 所有 PNG 由实际 WebGL2 canvas 导出，测试 JSON 记录逐项 hash 与像素差异，不是人工效果图。
