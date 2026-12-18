# MuseCanvas 双模式 · 轻量工作室

轻量版不是第二个工程格式或模拟编辑器。它是同一 `useStudio` 会话的另一套 Vue 控件：真实 `Project`、`ProjectHistory`、素材字节、声学分析、播放位置、`LiveCanvas` 与导出管线均沿用专业版。无需复制、重新上传或重建工程。专业版仍完整保留图层、关键帧和映射编辑。

## 创作路径

1. 首页选择轻量版，选择音乐（可跳过）、六套实际默认模板、本地图像或经确认的 AI 专属图像方案。
2. 进入简洁实时预览，播放/暂停、拖动进度、静音、减少动态。
3. 选择当前模板（仅当已有未锁定场景且不存在用户图片层时提供）；确认更换场景后才调用现有命令，可撤销。快速添加萤火微光或流动光影；只显示当前可调图层的 2–3 个真实参数。专业编辑中已有的关键帧和音乐映射保留原样，对应参数明确留给专业版，避免轻量控件无意插入关键帧或改写映射。
4. 选择画幅与导出类型，使用真实导出对话框（共享正式编码器、预算和取消处理）。动态 WebP/GIF 无声音；若用户要音乐卡片，仍走明确选择的 HTML 与原音嵌入确认。可保存、下载可编辑工程、撤销重做，随时切回专业版。

轻量版不承诺缩小安装包或提升物理 GPU 性能。其主要价值是减少操作决策及界面负担。没有音频分析时不提供虚假的「音乐响应」滑块；减少动态模式仍可作者设定，但说明动态预览受限。

## 模块与真实接入

- `src/components/LiteStudio.vue`: 新轻量编辑界面，仅挂载自身一个 `LiveCanvas`。父仍是状态和事务唯一来源。
- `src/components/lite/liteControls.ts`: 明确基于真实生产 registry 的可调参数筛选、绑定保护、场景可替换性、快捷特效预算判断。无自建渲染或状态数据。
- `tests/lite/lite-controls.test.ts`: 对六套真实生产 registry、现有合同 reducer 和历史栈做独立纯逻辑测试。

父组件应以互斥分支渲染轻量或专业：

~~~vue
<LiteStudio v-else-if="page==='editor'&&project&&projectVersion&&editorMode==='lite'"
  :project="project" :project-version="projectVersion"
  :asset-resolver="assetResolver" :analysis="activeAnalysis" :clock="studioClock"
  :motion="motion" :quality="quality" :playing="playing" :time="uiTime" :muted="muted"
  :preview-ready="previewReady" :storage-state="storageState" :storage-busy="storageBusy"
  :portable-busy="portableBusy" :dirty="dirty" :root-error="rootError"
  :storage-error="storageError" :stage-error="stageError" :storage-conflict="storageConflict"
  :has-undo="hasUndo" :has-redo="hasRedo" :export-busy="exportBusy"
  :audio-name="trackName" :export-formats="['webp','png','gif','html']"
  @ready="reportPreviewReady" @error="reportPreviewError"
  @home="goHome" @pro="setEditorMode('pro')"
  @play="togglePlay" @seek="seek" @begin-seek="beginSeek" @finish-seek="finishSeek"
  @mute="toggleMuted" @motion="motion=$event"
  @undo="undo" @redo="redo" @save="saveCurrent('manual')" @download="downloadProject"
  @retry-save="saveCurrent('manual')" @save-copy="saveAsCopy" @dismiss-stage-error="dismissStageError"
  @title="setTitle" @aspect="setAspect" @scene="changeScene" @add-effect="addEffect"
  @edit="setProperty" @cancel-preview="cancelPreview" @export="openLiteExport"/>
~~~

`openLiteExport(format)` 先调用 `openExport()` 再按已实现格式选择 `chooseExportFormat(format)`，保持原有服务对数据预算、嵌入音乐、编码及中止的检查。建议轻量动态导出设置使用易懂的建议值（例如 15 秒、720 px；具体必须按实际工程时长和已实现预算约束），由用户明确点击下载，而不是自动开始。纯静态 PNG 仍按原方案导出当前帧。共享导出对话框移到轻量/专业分支外，关闭后焦点返回当前模式导出按钮。

切换编辑模式不要创建 Project、重新初始化 `useStudio`、重新预置模板、自动提交命令或清空历史。暂停过渡、取消临时预览、重置图形 ready 来等待新单一 canvas 挂载；保持音频时间、同一 `project.id/revision` 和资产。完成切换后将焦点移到 `[data-testid="lite-studio"]`（具有 `tabindex="-1"`）或专业模式对应入口。轻量版按钮退出时调用父事件，无需保存一个模式字段到便携工程内。

## 单独验证与边界

~~~sh
npx vitest run --config tests/lite/vitest.config.ts
npm run typecheck
~~~

目前 18/18 独立 CPU 单测通过，包括：六模板真实 descriptor、无音频分析状态、真实 Spectrum fallback、未确认预览不修改基准值、现有命令事务与撤销/重做、专业绑定保护、锁定/不可见/时间范围、AI/图像保留、双特效支持/重复/层预算防护及读数。新 SFC 真实 compiler-sfc script/template 编译通过。未启动浏览器、未配置真实 GPU 或调用网络。根配置如需统一测试统计，增加 `tests/lite/**/*.test.ts`。

### 待冻结后的真实 UI 验收

- **模式完整性**：首页轻量/专业均能启动。选择轻量完成素材导入，验证只存在一个 `live-canvas`（且 ready）。`lite-studio` 的 project id/revision 与实际已保存项目相符。
- **真实画面**：通过 `lite-play`、`lite-seek`、`lite-time` 核验 transport 和真实前后画面；恢复动态后滑块实际变化。启用 `lite-reduce-motion` 验证同一实际时刻画面稳定，不改工程。
- **安全换模板**：`lite-scene` 仅准备候选，不修改工程；`lite-scene-cancel` 确认原图/状态不变；`lite-scene-confirm` 后检查真实 scene ID、实际原生图变化，`lite-undo` 恢复旧模板及旧项目内容。AI/本地图像作品应见 `lite-custom-source`，没有快速覆盖图片控件。
- **真实参数**：`lite-add-fireflies`、`lite-add-dynamic-light` 仅允许未存在的快捷效应；重复点击只选择已有可调层，不重复添加。参数 ID 为 `lite-param-${actual-key}`，场景为实际 descriptor（夜海的 `lightStrength/mantaGlideSpeed/audioResponse`），特效为实际 `strength/speed/opacity` 或有分析的 `audioResponse`。拖动真实临时预览、释放一次原子提交，验证保存/撤销/重做及原生图。
- **保护专业数据**：在专业版添加轨道/映射、锁定或隐藏图层；切回轻量后这些目标不可被误修改，其他允许参数可编辑。回专业版原轨道和映射仍存在。任意 mode 往返持久 ID/修订和历史一致，不重新导入用户文件。
- **宽窄画面及最终导出**：常用桌面与 390×844、320px 竖屏无水平溢出，`lite-ratio` 真实改变画布尺寸，`lite-export-format/lite-export` 走同一个真实导出器。检查下载的 PNG 或 WebP 独立解码；共享导出确认、取消、错误与恢复正常，焦点回到轻量导出按钮。 `lite-save/lite-download` 实际保存/下载工程，错误对话可 `lite-retry-save`，非假状态。

其他 testids：`lite-home`，`lite-switch-pro`，`lite-title`，`lite-mute`，`lite-layer-select`（可选图层多于一个才出现），`lite-save-status`，`lite-redo`，`lite-storage-error`，`lite-dismiss-stage-error`。
