# MuseCanvas v0.5 · 独立真实验收证据索引

最终冻结 C4 build：JS SHA256 `404dd6f36a2e983581fd4deadbaf972505212f47ecc05dde8f4219b4b3f3a5cb`；CSS SHA256 `6bbde845bb16c0b9269e999eed9db3271526c2bd281c4800608df56945952c88`。`dist.sha256`记录59个精确静态文件。最终真实验收四批result.json皆记录相同dist manifest。独立测试范围和详细方法见 `docs/qa/v0.5-plan.md` 和 `docs/qa/v0.5-technical-report.md`，可用 `tests/browser/v05_product_qa.py` 实际复现。

| 路径 | 用途 |
|---|---|
| `independent-c2-initial` | 初次99 PASS / 2失败：银河真控制变化不足、映射quiet时点实际仍在音频释放尾巴；实际首版双月物理帧与映射失败记录保留。 |
| `independent-c2-fx-harness` | 独立脚本已知range规范字符串问题原始失败（非产品）。 |
| `independent-c2-fx-paired-harness` | 独立脚本复原离格默认导致作者值不等的原始非因果对照；不是音频假响应。 |
| `independent-c2-fx-canonical` | 两个实际独立编辑器使用真正重置、相同持久化作者参数后雨雪24/24通过；真实response0和reduced文件对逐像素相同。 |
| `independent-c3-initial` | 25 PASS / 1真失败星点峰值不达局部门槛；银河同门槛复验已通过，映射安静时点修正后实际通过。 |
| `independent-c4-effects` | 最终15真效果与映射16组187/187；实际零/全强度原生画面对、可审计参数与真实PCM统计、谱与作者时序、映射前后。contact sheet 是真实原生画面缩略拼版，不是概念图。 |
| `independent-c4-main` | 最终六模板与专项25组213/213；真实画面、代表手机、四画幅真实PNG/GIF解码和哈希、真实采样/谱/封面/历史、实际旧版1920×1080 PNG、舒适度完整时间戳和统计及代表真实CDP帧。 |
| `independent-c4-old-v02` | 旧原6组50/50回归。 |
| `independent-c4-old-v03` | 旧原9组53 PASS及1物理磁盘配额明确未验证；真实故障注入回滚/重试已验证。 |
| `independent-c4-contract.log` | 独立前置契约原7/7测试，另计不混入浏览器。 |

旧版实际工程来源 `qa/evidence/v0.4/old-v03-fixture/v03-legacy.musecanvas`，原SHA `f80fd8612368e5cade33313d53d2830e0e2e40f421feb46bbe1e169ffd8064e1`；最终真实PNG `independent-c4-main/legacy/actual-from-v03-old-bundle.png` SHA `f3011450535ac35ef060a39512b5e0b76aabc736e4fedc9cf6ce50e644058318` 与真正前版本同画。

`evidence-whitelist.sha256`只列本次独立QA明确选取文件，经脱敏的测试记录、真实截图和CSV式统计、合成QA输入结果，不包含原始全量工程、用户资料、所有高分辨率帧或私有URL。主开发 `dev-c1` 证据及其他模块实验由相应开发者单独管理，这份独立白名单不替代开发者证据。该目录执行：

    sha256sum --check evidence-whitelist.sha256

黑胶实际舒适样本最稀（15有效帧、最高约933ms间隔）；结果解释范围是已采真实帧、非物理FPS或完整光敏安全。未经本阶段验证的硬盘物理配额明确未验，不能计通过。
