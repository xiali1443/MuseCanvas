# MuseCanvas · 独立验收工作区

本目录由独立 QA 维护，并非业务实现。每个版本的可运行构建应由开发/集成负责人冻结；QA 在独立工作目录/浏览器上下文进行检查，不通过改业务代码、删测试或降低事先确定的门槛来获得通过结果。

- `docs/qa/v0.1-plan.md`：版本门槛、完整评分细则、失败严重度、设计概念审核与实际验收方法。
- `qa/acceptance-matrix.json`：可机读要求 ID 与版本、优先级、证据、判据。
- `tests/acceptance/fixture_oracle.py`：独立无版权负担的合成音频/图像 fixture 及 oracle 清单，生成到显式指定的临时目录。
- `tests/browser/environment_probe.py`：实际启动浏览器检查 WebGL、Web Audio、IndexedDB、编码能力与帧调度。
- `tests/performance/luminance_probe.py`：实际捕获帧的全屏/作品区域亮度相邻帧差异与突变统计。
- `tests/acceptance/media_probe.py`：检查文件魔数、独立解码、帧数、时长、循环字段与尺寸；不是仅检查扩展名。

首次 v0.1 仅设计探索及独立技术可行性，不打最终分、不声称六模板/编辑器已实现。只有用户确认设计方向后才进入正式视觉资产锁定及迭代。

## 可执行入口（非业务应用）
```bash
python tests/acceptance/fixture_oracle.py --output /tmp/muse-fixtures
node_modules/.bin/vitest run --config tests/acceptance/vitest.independent.config.ts
MUSE_QA_FIXTURES=/tmp/muse-fixtures node_modules/.bin/vitest run --config tests/acceptance/vitest.audio-independent.config.ts
python tests/browser/environment_probe.py --output /tmp/muse-environment.json
# 可显式提供本地可信浏览器：--executable /path/to/chromium
python tests/acceptance/media_probe.py /path/to/actual-export.gif --width 720 --height 720 --min-frames 2 --duration 15 --loop
python tests/performance/luminance_probe.py --frames /path/to/decoded-frames --fps 30 --output /tmp/luma.json
```

QA 建议建立每个冻结构建的 `qa-evidence/vX.Y/<build-id>/`（不必提交大量原始帧），留存:
commit / source archive hash、dist manifest sha256、浏览器/设备配置、脚本和命令版本、raw results/evidence、实际截图、下载解码、严重度与重测链、最终例外。产品数据必须采用原创 fixture，严禁从用户浏览器读取其他网站/私人文件。
