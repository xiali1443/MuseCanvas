# v0.9 独立稳定性公开证据

文件夹以精确冻结候选/短专项/独立执行轮分开。最终 C5 的八个稳定性 case 已在 risk-run1、soak-run1 与 short-run1 三个独立运行中完整实测，实际1800.075117s单次连续播放；自动66PASS / 0FAIL / 9UNVERIFIED（原先预留人工项目另已真实图审）。C2 源实际视觉问题已在 C3 CSS 修复，证据不得跨候选替代验收。各运行都有起止完整 dist SHA-256 manifest、实际检查结果及程序化 QA fixture oracle。模式/压力/时钟等原始数值 JSON、实际原生 framebuffer 与部分界面截图/实际导出文件按白名单保留。

未发布真实用户媒体、浏览器 profile、账户或私有素材，程序化 PCM 可按项目测试脚本生成；不复制每个重复的 fixture、失败轮重复图片。原始完整运行证据在独立 QA 归档中保留。对于三个早期测试工具错误，公开 result.json 仅替换运行宿主内部路径前缀，原始与公开 SHA 及说明见 path-redactions.json；错误本身、时间、数值、状态、阈值不变。真实产品失败、未验证项不隐藏。

evidence-whitelist.sha256 对这里所有允许公开的实际文件逐项给出 SHA-256，不包含白名单自身。该检查不推出物理显示 FPS、GPU 显存字节或真实扬声器至显示器延迟认证；具体结果见 ../../../docs/qa/v0.9-stability-report.md。
