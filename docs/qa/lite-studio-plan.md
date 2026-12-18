# 轻量版 / 专业版同工程切换 · 独立验收

**状态：前置独立 UI 计划和脚本已完成，尚未对冻结产品执行浏览器/GPU。** 本项与原 v0.8 专业 UX、v0.9 30 分钟真实性能及最终 v1.0 评分分别验收。

当前已确认入口：主页 mode-lite / mode-pro（默认 pro）；真实 creation 共享素材、分析、草稿，create-switch-mode；专业 editor 的 pro-switch-lite，轻量 lite-studio / lite-switch-pro；真实项目在 lite DOM 读 data-project-id/revision，专业工程从持久层读取。Lite/Pro 均使用当前项目、同一历史、保存、导出和真实 renderer，不生成另一个工程。切换时暂停、取消临时预览、保留逻辑播放头，只允许一个活动实际 Canvas。

## 执行

    python -m py_compile tests/browser/v09_lite_studio_qa.py
    python tests/browser/v09_lite_studio_qa.py --plan-only
    # 仅在 root 明确授权 exact 冻结构建和独立 GPU 窗口后：
    python tests/browser/v09_lite_studio_qa.py \
      --dist /path/to/frozen/dist \
      --expect-js <actual-main-js-sha256> --expect-css <actual-main-css-sha256> \
      --output /path/to/fresh-evidence --chromium /tmp/chromium

脚本不导入生产组件/状态、不使用私有方法/伪造 render、只通过实际 DOM 和公开文件输入，真实 framebuffers、独立基础 PCM、独立栅格图、真实只读 IndexedDB 和实际导出文件验证；默认一切网络尝试不允许，只有独立 generated 小组可访问两个明确授权的本机协议 mock 路径，无真实第三方音频/图像服务和费用。实际合成测试图不称 AI 美术。需匹配两个冻结 SHA 与全资源 dist manifest，运行前后相同。每组新浏览器 profile，精确收集错误、失败和 blocked，不重用旧截图伪造新候选通过。可 --only workflow|keyboard|custom|generated|export|mobile 诊断，子集不算完整通过。

## 14 项固定组

| 组 | 独立验证及门槛 |
| --- | --- |
| L01–02 | 主页默认 Pro，明确切 Lite；创建页真实上传30秒95 Hz WAV，分析成功，来回切换保留同素材和作者标题/预设；真实进入 lite-studio，单一 canvas、真实项目 id/rev0、原音存储真实 SHA、六默认预设可选；不显示专业关键帧面板。 |
| L03 | 真播放至少推进 .2 秒、静音/恢复、减动态下两个不同固定时刻真实画面静止，再恢复；播放中切 Pro 实际暂停且保留播放头；暂停时跨模式时间误差≤.012s、真实粗网格图一致；项目 id/revision/内容未变。不是物理音画同步测量。 |
| L04 | 真添加萤火虫后切换预设，明确提示替换专属场景参数/轨道；取消保持真实项目；确认只替换实景且原 scene id、其他层/音频字节保留；原生画面不同；一次撤销/重做恢复内容及固定时刻真帧。 |
| L05 | 已添加的萤火按钮再点只选中实际层、不复制；Lite strength 实际改 .8 且独立对应一条持久事务、实际画面变化；切 Pro Undo、Lite Redo 共用真实历史，画面恢复。 |
| L06–07 | 在实际 Pro timeline 创建 speed 的3s、9s两个真实关键帧，将后帧值真实设 1.6，再给 strength 添加 low .15 实际映射；新增动态光并锁定；切 Lite 不可在便捷滑条覆盖带关键帧/mapping 的目标，锁定层不显示为可编辑对象/不能重复添加；精确保存 tracks/mappings/layers/revision/timeline。实测反复4次模式切换无新增工程、同 id/time/rev、同图；Pro Undo / Lite Redo 同一锁操作；真实 portable 解析项目一致。 |
| K01 | 新独立真实快捷键组：先在 Pro 提交一次真实标题事务再切 Lite。Lite 未提交的标题文本和真实选区，Ctrl+S 必须原样保留并显示待完成输入警告，跨自动保存窗口持久 revision 不变；Enter、Tab 各自仅一次真实提交。实际点击保存按钮，等待真实持久化完成与按钮恢复焦点；随后不重新聚焦、不点击替代按钮，Ctrl+Z 三次跨越 Lite 和早先 Pro 标题，Ctrl+Shift+Z 三次依序恢复，逐步核验真实标题和 revision DOM，最后实际 IDB 同 project ID/唯一 head、完整内容/修订，切 Pro 同样保留。 |
| C01–02 | 从轻量创建页真实歌曲本地规则制作，选择 QA 自有图片而非模型生成，真正进入 Lite，显示自定义图源并无场景替换控件；原图、原音 SHA 一致，真实 AI/规则 recipe effects + audio mappings；实际 Lite 新增效果不改原图与映射，Pro/Lite往返仍同图同项目、下载真实工程/刷新最近项目再打开同 id/rev 和真帧。 |
| G01 | 从 Lite 创建页独立实际本机 mock 文本批准和图片批准各一次，得到实际返回 PNG、本地真实原音及已验证模型 recipe；进入 Lite 同一真实可编辑工程，保护自定义图源、切 Pro 可编辑雨滴参数、再切 Lite 无额外模型调用，真实项目/字节/画面同一。Mock 只是协议测试，不证明供应商生成能力。 |
| E01–02 | Lite 默认动态 WebP，5秒默认/显式快捷按钮，未显示专业编码细项；真实下载 WebP 独立 Pillow 解码、累计时长 5000±100ms、至少5个不同实帧，实际 PNG 原始画布1920×1080及预览粗网格一致。HTML 音频默认不嵌入，关闭真实回焦 Lite，实际 portable、一切操作不改项目；切 Pro 确认完整起点/时长进阶设置可用。 |
| M01 | 390×844 touch viewport 真轻量控件，seek/effect/ratio/export/switch可滚动点击且页面无横向溢出；真改正方 1440²，音频/project identity 保留、实际画面；Pro/Lite 往返相同项目和真帧返回。不是实体手机测试。 |

### 阈值、真实证据

- 原生 fixed-time 同模式复现 RGB MAE<.05；不同模式不同 backing resolution 以128px宽、等比 BOX 粗网格比较 RGB MAE<12；真实有可见改动 MAE>.001且>2色阶像素至少5。区分真实像素变化与视觉品质评分，不把跨分辨率当逐像素相同。
- Lite mode live canvas count 必须为1；保存后独立 IDB 仅一个 head，project ID/rev、实际原音/图片 blob SHA、已构造特定变更的独立 oracle；前后保存/重新打开和 portable 真实字节。禁止用页面文本“已保存”代替持久化验收。
- 实际下载 5s 无声 WebP，多帧时长/不同帧验证；PNG 真像素尺寸；实际导出文件 SHA 和可独立解析 portable。
- 脚本输出每组 summary.json、原生 framebuffer PNG、实际 UI 截图、独立 fixture/hash/跨模式比较和 actual downloads。所有未授权外发或隐藏多 renderer 测试失败，真实环境无额外外网，不因防火墙阻止潜在泄漏就算通过。
- P0：切换丢作品/不可恢复内容、未经允许网络/凭证读写、旧项目被覆盖。P1：切换新建了另一个项目/丢历史、被保护轨道/映射/锁层静默修改、快捷键擦掉未提交草稿或执行失败且必须手工重聚焦、数据/原生画面不一致、控制只是假UI、导出/移动路径不可使用。P2：非阻塞文字或样式，实体硬件性能等明确未验证项。
- 全部 14 项正式真实通过且无未解决 P0/P1、全冻结资源 SHA 相同、无异常请求或浏览器错误，才可标 PASS_FULL_LITE_SAME_PROJECT。子集/静态/CPU计划通过不做完整版声明。

前置记录：Python 语法通过，--plan-only 输出 PLAN_ONLY_NOT_EXECUTED、14 项；尚未运行任何 browser/GPU，待正式候选冻结后执行。
