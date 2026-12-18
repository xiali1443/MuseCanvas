# 歌曲生成专属动态图片 · 独立验收计划

**状态：预案及 CPU 夹具已准备，冻结的正式用户入口尚未执行。** 这不是 v0.6 既有 52 条指令＋8 项模型协议验收的替代，新增歌曲工作流单独计数。真实服务、收费、第三方保留政策和实际模型美术品质不从 mock 推导。所有原音和图片都是 QA 自建合成夹具，绝不使用用户实际歌曲或第三方账号。

## 产品口径与验收门槛

- 六套场景是默认预设。用户能选原音乐 → 本地真实 PCM 数值摘要 → 明确单次确认文本模型 → 验证的视觉方案 → 明确第二次、独立图片服务确认 → 实际静态图片 → 同一真实编辑器的可编辑动态层、参数及音乐映射。文本模型不直接听原声，不得称声学候选为副歌或歌词；生成外部图片不是 AI 视频。
- 默认无服务/模型/密钥、无外网、无付费请求。模型和图片接口各自独立配置/批准；图片请求只发送确认的静态提示、模型、尺寸等明确字段，不重复发送音乐特征，不隐式获取 URL；拒绝未经确认的任何网络尝试，即使被测试防火墙拦截也计作失败。
- 本地规则方案不冒充模型。可搭配用户本地图片并生成实际动态编辑工程。梵高式星夜演示采用**预置流动的星夜 + 真实选择的音频**，不是预先生成图冒充实时模型。默认预设入口继续可用。
- 当没有歌曲或实际分析未完成，不伪造 profile，不让用户提交歌曲生成请求。允许正常默认创作/重新分析。
- 生成图片应用后进入新项目编辑器；图片为该新项目的真实底图，AI recipe 为一个实际 history.commit。Undo 一步回到同一图片＋原音初始工程（无生成效果/映射），Redo 精确恢复，而非撤销整个新建项目。
- 独立验收通过需 26 项真实检查全部通过（某些组含多个明确子变体）、无 P0/P1、无未解释外网/浏览器错误、完整冻结资源指纹前后一致。失败保留原证据、不降低原门槛；未执行或阻塞不计通过。

## 运行规则

脚本 tests/browser/v06_song_ai_qa.py。只读取正式产品的 DOM、公开标准浏览器 API、真实 canvas、下载的 PNG/工程文件及真实 IndexedDB（只读），不导入生产业务模块、不注入 Vue 状态、不调用内部应用方法、不替换真实 renderer。预案/夹具自测不运行 Chromium。

    python -m py_compile tests/browser/v06_song_ai_qa.py
    python tests/browser/v06_song_ai_qa.py --plan-only
    python tests/browser/v06_song_ai_qa.py --fixture-self-test
    # 主代理书面确认精确冻结及独占 GPU 窗口后：
    python tests/browser/v06_song_ai_qa.py \
      --dist /path/to/exact-frozen/dist \
      --expect-js <root-confirmed-sha256> --expect-css <root-confirmed-sha256> \
      --output /path/to/fresh-independent-evidence --chromium /tmp/chromium

必须输入两个完整 SHA256 并匹配实际 assets/index-*.js/.css，冻结全部 dist 资源 manifest，结束后再次核对。fresh evidence 目录，不能将不同冻结版成功拼接冒充完整通过。允许 --only defaults|profiles|model|image|project|own-image|mobile|timeout 诊断，子集只标 SUBSET_ONLY。timeout 组有真实 15s 文本、90s 生图超时（耗时约两分钟），不通过修改生产时钟、缩短默认 timeout 或替换 fetch 伪造。未经主代理冻结授权不运行。

### 独立声学和图像夹具

- Python 在 48 kHz 写原始 PCM WAV，30 秒单声道。低音 95 Hz，8–15s 强度 .70、其余 .02；高音 6500 Hz，19–26s 强度 .43，其余 .05。独立 NumPy 分别计算真实源 PCM RMS 约 .239409/.150095、峰值 .699982/.429993、8 段均方及 FFT 主频 95/6500，文件 SHA 保存。浏览器解码可能自动重采样，所以以独立标准 Web Audio 解码同一 QA 文件后数值校验实际声学输出，并与原始样本交叉比较；不是读取 app 的私有状态。
- 真实模型请求 profile 严格键：durationSec,channels,sampleRate,rms,peak,silent,bandPower,tempo,highEnergyCandidates,segments,analysisStatus。时长误差≤.001s，RMS/peak 与独立浏览器解码≤.001；八段 RMS≤.003，时间边界≤.005s；频段各 0–1 合计 1±.001，低/高目标频段各占>.8，候选需实际包含11.5/22.5秒（允许边缘窗口差）；tempo 若非空必须有限且可信度≥.60。无 raw PCM/频谱帧数组/文件名/标识等附加字段。
- 真实240秒 WAV 延长原始夹具以触发 UI 的取消分析窗口；若真实点击无法完成，明确保留未验证/失败，不自行把分析标为跳过。
- Pillow 独立制作 3 种尺寸（1024²、1536×1024、1024×1536）×3 静态 PNG/JPEG/WebP，几何和多色对照图完全可辨、实际格式/尺寸/字节 SHA 独立核验；另构造真实 APNG 两帧、错误格式、错尺寸/截断等协议测试；图片是 QA mock 返回的真实栅格字节，**不是 AI 模型生成美术**。
- 真实外发只能到两条本地 mock 路径；每 POST 的实际请求 JSON 和授权面板实际 pre 字符串解析逐字段相等，credentials 仅已授权的合成 Bearer；不发送测试 Cookie/Referer。存储证据只保存请求体 SHA、通过断言和实际路径/计数，不存 raw Authorization。真实供应商请求数固定为0。

## 26 项验收组

| 组 | 固定验证范围 |
|---|---|
| D01–03 | 实测 6 个默认入口可选；使用真实所选音频进入预设流动星夜，保存、实际 framebuffer、音频 SHA，零模型请求，明确这是预设；未选音频入口禁用；真实跳过分析后仍禁用且无迟到分析覆盖。 |
| P01–03 | 各上传真实低频/高频不同 PCM；独立声学 oracle、八段 RMS、频带/峰值与实际出站 profile；显示实际数值，手动提供的 brief 仅出现在此批准内容，隐私文件名不外发；退出/取消尚未确认的预览始终零 HTTP POST 及 OPTIONS。 |
| M01–06 | 初始配置空；拒绝不安全 HTTP、含用户名密码、query 等端点；编辑 brief/model 使旧预览失效，取消零请求。授权一次 POST 与实际批准 body 精确相同，只返单一结构化方案，不自动调生图或存工程。拒绝非 JSON、未实现效果、任意 URL 参数、非法范围、无映射、重复效果、截断响应、额外工具调用与重复JSON键；401 不回显第三方正文；主动取消真实等待并观察迟到响应无 UI/工程复活、密钥清除、无重试。 |
| I01–06 | 即使文本模型已批准，生图仍不能自动授权；生图端点验证、编辑 prompt 清除旧批准、明确第二次精确 payload；分别实际验证 PNG/JPEG/WebP 的独立已知尺寸/真实浏览器 decode（WebP 同时验证可选 implicit-b64 协议、被批准的 body 确实省略 response_format） 和明确来源标签，未点击应用没有持久工程；已有图片与修改后prompt/切换后的来源不一致时明确停用应用；拒绝仅 URL/混合 URL+base64、坏base64、data URI、SVG、截断图片、错尺寸、MIME 不匹配、APNG/动画WebP、真实超16MiB PNG（网址引发的隐式网络尝试亦失败）；401/取消等待且无迟到图、无重试。 |
| C01–03 | 应用 mock 返回的实际图片和同首音频，验证真实保存 blob SHA、尺寸/MIME、image layer、两实际 effectIds/注册参数、blend/opacity 和两个独立映射目标/feature/amount/clamp；真实原生 framebuffer 在不同时刻有不同像素，Undo 一次仅保留同一图像和原音、无映射/额外效果，Redo 精确恢复内容及画面。正常编辑器直接删除真实雨滴映射，固定响段时帧发生真实变化（区别纯时间动画），再撤销恢复。实际 PNG 下载和独立解码/尺寸、粗网格画面一致；实际 portable SHA/解析、IDB原音和生成图原字节、刷新打开同 project/revision并在同时间复现；实际 LocalStorage/SessionStorage/IDB/portable 缺少 API keys/配置/外部错误。 |
| U01–02 | 离线规则真实可用、用户自有图片真实 decode 且明确本地来源/未生成，不发网络，应用真实原图字节和该本地方案的可编辑效果/音频映射；实际不同时间画面变化。 |
| B01 | 390×844 touch viewport；真实文本和图片两次授权都能点击、可滚动读完整内容，关键交互在屏幕范围、无水平页面/对话框溢出、实际生成图片预览和关闭；不称物理手机实测。 |
| T01–02 | 实际单次批准文本故意迟到17s、生图迟到92s，独立观察真实默认 15s/90s 超时，迟到结果不能留下方案/图片或重新请求；终止等待可恢复，明确无工程创建。 |

### 图像、编辑与持久化门槛

- 模型返回方案使用真正已注册 rain 和 dynamic-light，作者预定参数、颜色、混合、不透明度及低频/energy 映射。静态底图为 1536×1024 PNG；本地规则另用独立 960×540 PNG，映射存在且效果真实变化。普通 editor DOM、实际持久层内容和 native framebuffer 各自证明，不将 model 自己的 JSON 作为唯一 oracle。
- 同尺寸真画面变化：全图 RGB MAE>.001 且>2色阶的像素≥5；固定时刻恢复 MAE<.05；在不同 backing resolution 的导出用128px宽等比粗网格 BOX RGB MAE<12。SHA、实际帧留存。不是视觉品质分数/物理帧率。
- 真实 .musecanvas 文件独立解码 Magic/JSON/资产范围与 SHA，验证独立下发或本地原图与实际音频字节；导出实际 PNG，1920×1080（默认项目）真实解码，不截网页代替 PNG 一项；刷新真实最近作品打开后固定时刻实际画面还原；provider config 不落盘检查仅限本测试 profile 的真实存储和 portable，不外推第三方策略。

## 证据、严重度和诚实边界

每组 summary.json 记录通过/失败/blocked、实际截图与原生画面、网络路径/响应状态、mock 请求 SHA/计数、实际文件/项目/资产哈希、真实 timeout、冻结资源完整指纹。失败组不覆盖既有原证据，复验新目录。CPU 自测只证明独立夹具及脚本自身，不能算产品通过。

- P0：无授权请求/自动重试或URL获取、未经允许泄露原音/文件名/秘密/凭证持久化、确认前静默写工程、不可恢复内容损坏。
- P1：缺失核心入口、未分析也伪造输出、错误响应或迟到结果被当成功、尺寸/格式与实际不一致、可编辑层/音频映射/导出只是视觉假象、Undo/Save/Restore 失败、移动端授权不可操作、预设冒充实时生成。
- 未验证：真实外部供应商协议变体、推理/美术质量和计费/数据留存；物理硬件性能与实机音画延迟。本地 mock 出图是人工合成测试图片，绝不计为真实模型生成成功。最终质量评分仍由独立 1.0 rubric 冻结验收。

静态准备记录：Python 脚本语法检查通过；--plan-only 明确输出 PLAN_ONLY_NOT_EXECUTED 26 项；--fixture-self-test 通过，真实生成并独立解码全部9种静态格式/尺寸组合、APNG两帧以及两个真实 PCM 主频/原始 RMS/峰值，未启动浏览器/GPU。等正式冻结授权后才可报告正式结果。
