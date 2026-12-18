# MuseCanvas v0.2 编辑器实际纵向闭环（开发自检）

此文档记录创建入口与编辑器接入。**开发自检不替代独立 QA**，美术方向仍以项目主负责人传达的用户审阅结果为准。

## 模块

- `src/editor/MuseApp.vue`：以用户选择的 Aurora Atelier（B）设计系统构建首页、创作设置、实际工作区和导出对话框。
- `src/editor/useStudio.ts`：Project 契约、事务式参数预览与撤销、媒体加载进度/取消、独立导出、音频 transport 主时钟及没有音频时的自然动画时钟。
- `src/editor/projectModel.ts`：构建合法工程、效果命令、JSON-only 有界历史、撤销重做单调 revision、受限 PNG/JPEG/WebP 文件头读取与实际解码确认（图片非 URL）。
- `src/components/LiveCanvas.vue`：真实独立 renderer 实例，调用 prepare / renderAt，绝无静态宣传图代替动态；按设计系统空间实际适配画布，暂停和后台不重绘，恢复图形时采用新的 Canvas。暂时的旗舰图形技术预览明确标识。
- `src/components/AudioWave.vue` / `SpectrumBars.vue`：实际 AudioAnalysis PCM 峰值及当前时间的 32 段频谱；没有分析时明示不使用虚构数据。
- `src/editor/studio.css`：B warm-black + muted lilac；桌面编辑器两侧独立滚动与固定 transport、轨道；移动端单编辑面板和简化时间轴，实时画布粘性布局。生产页面不是第一阶段静态效果图。

## 目前用户入口

- 首页实时技术场景预览；模板库六套静态概念，其中未开通的模板不提供假播放按钮。示例入口使用本地原创合成曲《潮汐之间》30 秒。
- 从本地图像、音乐或无音频真实场景开始；浏览器解码图片和音乐、实际 Worker 音频分析与跳过，合法素材 metadata 进入 Project，原始 bytes 临时 Map，未上传、未伪装持久保存。
- 基础工作室支持三个真实动态效果（雨、萤火虫、动态光影）叠加、显隐、删除、参数实时调整（拖动中的临时预览不写历史，松手提交一次）、恢复默认，图像的适配/透明度，撤销重做、4种实际画布比例。播放/暂停、seek、整段循环、降低动态、质量选择、声音监听控制。
- PNG/JPG 当前帧和自定义短区间 GIF 真实本地编码，独立 detached renderer，不用预览截图/AI 生成，界面明确 GIF 不含音频，进度及取消，真实文件下载。
- 本阶段仅基础层级与属性功能；不展示尚未实现的专业拖放排序、关键帧完整可视编辑、AI助手、工程持久化、其他动态模板/格式等假按钮。它们后续按版本推进。

## 实际开发验证

- `npm run typecheck` 和 `npm run build` 在实际集成 renderer 后通过。
- `tests/editor/project-model.test.ts` 13/13：场景/图片+音频工程、3效果真实 registry 事务、非法参数拒绝、单调 revision 历史/no-op、相同 revision 的不同预览、音频长度事务、画布重排、PNG/JPEG/WebP 尺寸上限（解码前）、动画 WebP/非图片/截短拒绝。
- `tests/editor/browser_smoke.py --dist <冻结dist> --browser /tmp/chromium`：开发者实际浏览器路径。Chromium 158.0.8127.0，1366×768、1440×900、390×844模拟，首个集成候选通过 8/8 检查、0页面异常、0控制台错误：真实首页渲染、实际原创示例解码和编辑器、雨量参数像素变化、撤销恢复像素、真实播放暂停、实际本地图片+音频导入分析、1920×1080有效PNG实际下载、手机三个页面无横向溢出。证据：`qa/evidence/v0.2/editor-smoke/results.json` 和实际截图。
- 目视发现桌面分辨率标签换行、时码小数误差、短音轨重复整数刻度、首页画面/底色边界突变、1366创建CTA低于折叠及移动端参数过长；调整后用单独实际 dist（不覆盖 root 冻结产物）复跑 **12/12 开发检查，0 pageErrors / 0 consoleErrors**。新增实证：真实首页降低动态渲染状态生效；浏览器 WEBGL_lose_context 扩展注入真实 context loss，错误提示及点击重载更换 Canvas 后恢复；1366 分析后创建 CTA y708.02+41≤768；390 时间轴邻接预览且在首屏、图层/特效和参数面板真实切换，两个视口无横向溢出。原 8 项全部复过，PNG 实际下载再次解码。证据 qa/evidence/v0.2/editor-smoke-c2/ 与 results.json；原截图保留。此为开发端测试，不替代独立 QA 最终结论。
- 实际全流程 GIF/JPG、独立 QA 的固定帧/同 revision 原生连续拖动/时间轴舒适度/异常恢复按本版本 QA 门槛核验；真实物理手机、Windows、硬件 GPU 不是本云端开发 smoke 范围。

## 进一步打磨

v0.3 完整图层操作、画布 SVG 交互叠层（不进入导出像素）、关键帧轨道和精细对齐应复用共享契约及 v0.1 探针已验证的数学/历史，不另造第二项目模型。保存与工程文件接入由 Agent 5 / root 统筹。当前美术技术场景非最终商业级 art target，所有后续模板与真正音乐联动均从实际渲染验收。
