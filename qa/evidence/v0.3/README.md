# v0.3 独立冻结候选证据

本目录仅列出独立 QA 用例结果与代表性真实页面/下载截图。所有项目、音频、像素见证均为测试生成的合成数据，不是用户音乐、个人记录或正式模板美术。请不要把它们作为作品美术评分证据。

- dist.sha256：所有实际生产静态文件的候选哈希。
- c1/result.json、c1b/result.json、c1c/result.json：新增功能的原始实际运行记录（内部执行环境绝对路径脱敏）。C1b 的初始两项 QA 测试误差保留；C1c 无失败复验。
- v03-new-suite-summary.json：53个去重通过断言、1物理 quota 未验证。
- c1/editor 与 keyframes、c1b/panels / storage / recovery / mobile、c1c/range / atomic-save / mobile：代表性真实浏览器截图、实际下载 PNG 或实际原生 framebuffer；不要把移动端初始 failure.png 误标为最后失败。
- 预先存在的 editor-smoke、editor-smoke-c2 及 shared-independent.log 是开发期或独立契约补充项，不混入冻结候选浏览器通过统计。
- 最终技术报告 docs/qa/v0.3-technical-report.md。
- QA evidence 不包含用户数据、真实账户、密码或 token；实际媒体二进制 .musecanvas 大包和长序列全帧由合成测试生成后留在临时隔离运行目录，仓库仅保留哈希结果、复现脚本和精挑截图。
- regression-r1/result.json：7组59 checks 完整上一版本实际回归及代表截图，旧版效果仅本版本已实现的三种。
- comfort-r1/result.json 与三个序列统计：实际观察而非物理性能置信度；为限制大小不提交完整长帧序列，只提交测量结果、原生时间戳及少量真实对照截图。
