# MuseCanvas 编辑器架构与交互提案 · v0.1

> 状态：首轮设计人工选择之前的技术方案。下面的布局比例、能力与数据接口是可以落地和验收的规划，不是已经完成的产品视觉样式。真正的色彩、字体、图标、版式参考用户在三套视觉探索中做出的选择。

## 1. 任务路径与信息架构

以第一次创作为主线，让使用者先听/看结果，再逐层展开专业控制，不能要求新手先理解专业术语。

| 用户入口 | 最少操作 | 保持可逆的设计 |
|---|---|---|
| 示例快速体验 | 点击精选作品 → 进入编辑器，可听内置原创示例音乐 | 提示示例资产来源；不强制上传任何文件 |
| 从图片 | 本地选图 → 裁切或包含 → 效果浏览 → 添加音乐（允许跳过） | 保留原图 Blob，裁切是非破坏性参数 |
| 从音乐 | 本地选曲 → 解码、分析进度、BPM 可信度 → 推荐及解释 → 选模板 | 跳过分析可继续，未完成分析不用假数值 |
| 从模板 | 6 套真实动态预览 / 适合音乐提示 → 模板参数 → 选本地素材 | 切换模板保留非场景图层与时间轴；受影响参数预览后确认 |
| 打开工程 | 文件选择 / 最近项目 → 校验版本+资产 → 编辑 | 不可恢复时显示缺失素材及修复入口；旧草稿不被损坏 |

编辑器在任何工作状态都能回答三件事：正在编辑什么（选中图层与播放时刻），修改会影响哪里（画布/关键帧/映射），如何撤回（原子历史记录）。

### 工作区分区

- **顶栏**：项目名称（双击或明确编辑按钮）、保存状态（写入中 / 已保存 / 失败重试，不伪造已保存）、撤销重做、比例选择、预览/全屏和导出。
- **左侧**：素材类别（模板、上传素材、文字、特效、音乐、图层、创作助手），一次只展开一个资源面板；“更多”可以露出快捷操作，不设置不工作的按钮。选中库模板时先预览，点击“使用”才进入工程历史。
- **中央**：唯一真实作品画布 + 独立 SVG 选框/可见安全区/辅助线；缩放与平移不改变输出尺寸及坐标。播放前后不滚动窗口、不改变画板几何。
- **右侧**：与当前层类型一致的属性面板。基础（坐标、尺寸、旋转、透明度、混合）、类型参数、音频映射、动画。多选只显示可批量调整项；不同值显示空/“—”，不误写统一值。
- **底部**：音频波形、刻度与播放指针、时间轨道、图层可见区间、展开式关键帧、循环范围、时间读数和时间轴缩放。横向滚动只在轨道区域。

### 尺寸和降级策略（中性框架，非视觉定稿）

| 视口 | 空间原则 |
|---|---|
| 1366×768 | 顶栏约 48–56，时间轴初始 184–220，高度限幅/折叠；左右各约 220、260–288。剩余画板可完整自动适配，面板自己滚动，正文无需横向滚动 |
| 1440×900 / 1920×1080 / 2560×1440 | 保持有效信息密度；自适应最大面板宽度、画布实际可用面积和单轨最小行高；不按像素比例放大所有控件 |
| 390×844 | 不缩小整个桌面。上方画布、播放、时间指针，底部入口切换“素材 / 图层 / 参数”，需精细多轨操作时明确提示切换桌面或横屏；提供真正可用的模板、播放和常用参数。触控操作区目标≥44 CSS px，不能只靠 hover |

首次 AI 修改采用对话 → 参数变更摘要 → 真实可比较预览 → 应用/取消 → 可撤销。没有真实模型配置时，界面明确写“本地规则辅助”（不是接入 LLM）；不支持意图需说明。缩略图、推荐、音频分析结果、导出预估各自有 loading、无结果、失败、重试状态。空画布有“从图片 / 模板开始”，不靠默认空按钮。

## 2. 依赖验证与架构决策

查询日期 2026-12-18 UTC。查阅各仓库官方 README、许可证、GitHub Releases 与官方文档；同时在本工作区查询 npm registry 的当前包信息，非安装结果。包体是 **registry unpackedSize（未压缩发布包）**，不是生产 bundle 大小或实测帧率。上线前另行审计锁文件、依赖与最终包体。

| 候选 | 实查版本/许可 | 维护和接口证据 | 对 MuseCanvas 的判断 |
|---|---|---|---|
| [Fabric.js](https://github.com/fabricjs/fabric.js) | 7.4.0, MIT, ~22.2 MB unpacked | [Releases](https://github.com/fabricjs/fabric.js/releases) 稳定版及近期 7.5 beta，7.4 安全修复公告；[LICENSE](https://github.com/fabricjs/fabric.js/blob/master/LICENSE)；对象式 Canvas、序列化、交互、SVG 路线 | 适合全 2D 设计器。引入其对象树会与我们 shader / renderAt / 工程模式出现第二真源；不采用，参考变换和选框思路 |
| [Konva](https://github.com/konvajs/konva) | 10.14.0, MIT, ~1.96 MB unpacked | [Releases](https://github.com/konvajs/konva/releases) 持续修复渲染与拖拽；[LICENSE](https://github.com/konvajs/konva/blob/master/LICENSE)；[Transformer](https://konvajs.org/docs/select_and_transform/Basic_demo.html) 有选中、缩放、旋转和 Vue 示例 | 优良 Canvas2D scene graph，但本产品图形层已需要唯一 WebGL/合成屏，双树和 Canvas raster mismatch 不值得；可作 fallback 研究而非首版依赖 |
| [Moveable](https://github.com/daybrush/moveable) / [vue3-moveable](https://github.com/daybrush/moveable) | 0.53.0 / 0.28.0，MIT；~2.43 MB / ~31 KB（wrapper，不包含依赖） | [Releases](https://github.com/daybrush/moveable/releases) 最新正式 2023-12-03；[LICENSE](https://github.com/daybrush/moveable/blob/master/LICENSE)；提供 DOM 拖、缩放、旋转、多选、吸附；不能仅从发布日期断言无人维护 | 最接近叠层，但 wrapper/依赖和可控手势历史需适配，正式发布较久。先自研简明数学与事件规范，若后续复杂交互测出高成本，可独立评估；当前不采用 |
| [Excalidraw](https://github.com/excalidraw/excalidraw) | @excalidraw/excalidraw 0.18.1，MIT，~46.8 MB unpacked | [Releases](https://github.com/excalidraw/excalidraw/releases) 有 0.18.x 安全补丁；[LICENSE](https://github.com/excalidraw/excalidraw/blob/master/LICENSE)；支持白板交互及 PNG/SVG/JSON | 白板与动效编辑器领域不同，React 组件、完整界面和场景协议耦合，体积与功能远超需求；只参考无破坏操作和保存机制 |
| [Vue 3](https://vuejs.org/) | 3.5.48 / MIT，~2.66 MB unpacked | [官方性能文档](https://vuejs.org/guide/best-practices/performance.html) / [高级响应式 API](https://vuejs.org/api/reactivity-advanced.html) 支持 shallowRef；npm registry 成功查询 | 使用组件分割、shallowRef 发布不可变快照、markRaw 保护渲染器/音频实例，减少高频 Proxy 深层观察 |
| [React](https://react.dev/) | 19.3.1 / MIT，~179 KB unpacked（核心包，不含 react-dom） | [官方 state snapshot](https://react.dev/learn/state-as-a-snapshot) / [useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) 同样可整合外部状态 | 完全可行，但已有 Vue 整合经验，统一根项目技术会减少模块衔接成本。React 非性能上不适合 |
| [Vite](https://vite.dev/) / TypeScript | registry 最新 8.4.4 MIT / 7.1.2 Apache-2.0（仅检索，非选定）；技术探针使用 TS 5.8.3 | [Vite 静态部署](https://vite.dev/guide/static-deploy.html) 支持静态构建、相对子路径适配；[TS 官方](https://www.typescriptlang.org/) | 接受 root 统一固定的兼容版本；不追最新造成依赖冲突，避免 SSR/独立服务；单次构建输出 dist，提供本地预览说明 |

许可：上表均有具体代码仓库许可；不引入并不意味着不需要说明参考。若后续使用，记录实际锁定版本、许可证和必要声明；不得搬运其品牌/UI/商业素材。技术探针不依赖上述编辑画布框架，只有 TypeScript 编译器和浏览器测试工具。

**选定：Vue3 + TypeScript + Vite；唯一权威项目状态，真实 renderer canvas + DOM/SVG 交互叠层。** 未来实现所有正式像素（文字、图像、特效）均属于 renderAt 输出；DOM 叠层只画编辑选择信息，禁止把 CSS overlay 当最终作品。如果 WebGL 失败先明确提示与降级预览，不直接替换技术路线为预生成视频。

## 3. 数据流和所有权

```
操作（指针 / 快捷键 / 属性面板 / AICommand）
  │
  ├── Editor UI: selection, view, gesture, playhead, focus, panel
  │     临时态 / 不进入工程或历史
  └── Typed Command[] (expected/baseRevision)
        → 契约校验、锁定规则、引用检查
        → 原子 reducer → immutable Project/revision
              │                    │
              │                    └─ 防抖持久化（IndexedDB、资产按 ID）
              └── renderer.prepare / renderAt（同一帧纯参数）
                   │
                   ├─ readFrame() → PNG / GIF / HTML（Agent 5）
                   └─ 画布实际显示
        → undo/redo（只保存已提交 JSON 项目状态）
Audio Engine (时钟、真实 PCM/analysis) ─→ renderAt(audioFeatures)
```

以 `src/contracts/types.ts` 为准：
- Project JSON 不含 File、Blob、DOM、Canvas、音频上下文、GPU、私钥、临时 URL。素材 bytes 独立，`AssetResolver` 按资产 ID/metadata 解析，缺失提示可替换。
- `Project.layers` bottom → top；列表 UI 顶部显示视觉最上方层。scene 如存在唯一且底层；从普通图起始可没有 scene。正常排序、删除不得破坏 scene 规则；模板变化使用明确命令。
- 统一 `Transform` 是画板逻辑 px、中心锚点、正旋转顺时针度数、opacity [0,1]。渲染像素独立于 CSS 和 DPR。
- 原始图保留；`fit` cover/contain/stretch 要真实改变预览和导出。上传图片/音频先实际解码校验，不仅检查扩展名。
- 播放、音频分析、导出、自动保存分别拥有状态机；不要因为任一异步开始而清空已有作品。每个任务绑定 project id/revision 和 AbortSignal，旧任务不能覆盖新任务。
- 根项目由 root 统一定义 reducer/contract，**不得**复刻项目 model；本探针的 `Project` / `Layer` 是独立实验用最小模型。正式代码使用 `Command`、`Project`、`PropertyRef`、`KeyframeTrack` 和 `RenderInput`，复用同一 evaluator。

### 存储 vs 历史 vs 预览

| 状态 | 内容 | 保存/撤销 |
|---|---|---|
| committed Project | 参数、图层顺序、素材 metadata、关键帧、音频映射、循环区间、比例 | 合法事务提交，revision 严格增加；保存/撤销 |
| active gesture | baseline Project revision、pointerId、起点、预览 command、辅助线 | 未提交；仅 renderAt 预览 |
| view/transient | playhead、zoom/pan、选中 IDs、面板状态、当前焦点、播放情况、拖拽 hover | 不进入 Project/history；必要时独立 UI preference |
| AI preview | 对应 baseRevision + operations + warnings、before/after、模拟 Project | 比较不写工程；已过期提示重算；接受后批量提交一次 |
| asset bytes | 本地 Blob、decode cache、hash | 不复制到几十个 history 快照；当前/历史项目均不引用后可回收 |
| export snapshot | 固定 Project revision、frame range、quality、asset refs、analysis | 独立 worker/renderer 或隔离离屏渲染；编辑器仍可用，不用共享 preview canvas 播放伪视频 |

历史采用有界快照（例如 80 项 JSON-only、大小上限需实际测），每次合法 N 条命令组成一次事务。拒绝非法命令时 Project 原样；no-op 不新增历史，不触发保存。undo/redo 恢复场景旧内容但写入新单调 revision，防止晚到的 AI 或保存 CAS 错把旧 revision 当新。连续拖拽和 slider 从 baseline 计算实时 preview，释放一次 commit；Escape/PointerCancel/lostpointercapture/切换工程时取消事务。用户可撤销 AI 应用而不撤销之前无关操作。新编辑会清除 redo 支路。
验收接口建议：
```ts
// 概念接口；正式命令类型取 src/contracts/types.ts，不另定义协议
history.commit(operations, {label, expectedRevision});
history.beginGesture({baseRevision}); history.preview(operations);
history.commitGesture() / history.cancelGesture();
history.undo() / history.redo();
```
Undo/redo 与正常 reducer 均通知持久化一次，不允许异步 preview 写入已保存状态；保存中变化另排队最新 revision，写入成功时只显示与当前 revision 对应的状态。

### 图层操作规范

- 添加资源使真实渲染与图层顺序改变；素材导入过程持有 Blob，失败时无半残工程记录。
- 复制为新 ID；同层的关键帧轨道及音频映射也复制、目标 ID 重映射；素材 ID 复用避免再次二进制复制。名称附“副本”；场景层只提供“恢复场景参数/换模板”，不可复制第二 scene。
- 删除层与其 track/mapping 引用同事务清理；不删除当前/历史引用的原始资产 Blob。
- 锁层可检查名称；显隐、重命名、解锁允许，其余变换/删除/排序/音频响应/关键帧拒绝。多选跳过被锁层需 UI 提示；若批量命令涉及无权限层，不静默部分提交。
- 显隐与播放时刻可见区间是不同属性；隐藏层可在图层列表恢复，画布命中不选中不可见层。素材时段的末尾约束统一半开区间 [start,end)，时间 = duration 的终帧规则由 renderer 确认。
- 画布命中从最上层可编辑且命中实际旋转区域开始；scene/全屏 effect 不默认挡住图片/文字选择。特殊效果由图层选择。
- 多选：Shift/Meta 切换，框选命中实际边界，按键微移/群组对齐一次历史。旋转缩放使用 group center/对角点而非每层独立绕自身误变间距。精确参数通过右侧数字输入。

### 几何与吸附

- `CSSPoint = pan + logicalPoint * viewScale`，逆变换将 clientX/Y 转逻辑像素；DPR 只参与 framebuffer。比例切换时区分“保持相对位置”与“保持原尺寸”，先预览并解释超出安全区的图层。
- 命中测试按 inverse rotation 计算局部矩形；未来透明图层可用 alpha threshold（需性能验证）。
- 旋转框使用四角真实变换，缩放时对角固定、最小尺寸有限。Shift 保持比例（或旋转 15°），Alt 暂停吸附；缩放越界不导致负尺寸或镜像意外。
- 吸附目标为画布边缘、中心、安全区与未选层 AABB 边/中心；用 CSS px 阈值除以 viewScale，避免在缩放后吸附变得极敏/极迟钝；一致 tie-break，加一点迟滞避免反复闪动。吸附线仅属 SVG 交互 overlay。
- Pointer Events 使用 setPointerCapture，指针事件按 rAF 合并；一次 active gesture。取消工作时要释放按键/指针，避免永久拖拽。移动端只在画板具体拖拽区域阻止默认手势，非画板可自然滚动；双指缩放是额外能力，未实现不展示。
- 每帧只渲染最终确定 preview；无必要重复写 project、计算模板或重复 decode。播放状态不要因 slider/面板展开造成全屏刷白，减少动态模式允许减频并关闭纯装饰高频运动。

## 4. 时间轴与音乐同步

共享秒单位，UI 显示分:秒:毫秒。以音频引擎实测 clock 为唯一播放时间源；画面与波形使用同一 playhead；静音但有音频时降低增益而非随机视觉，未加载音频使用确定性 time clock，保持自然基础场景动画。scrub pointer 时播放暂挂/seek，释放后根据拖拽前状态选择继续或暂停。暂停/恢复不产生工程历史，循环区间设置产生历史。后台 tab 可停止渲染；重新显示立即从 clock 取正确 time，避免积算漂移。输出采样 `start + frameIndex/fps`；停止在 end 之前，生成固定可复现帧序列，不靠录屏定时器猜导出进度。

关键帧：
- `PropertyRef` whitelist 是 transform / param registry / text numeric/color，轨道用稳定 ID，`frame.id` 唯一，毫秒级 time normalization。
- 同一轨道同一秒不产生多个关键帧。用户添加当前帧时若已有值，明确 upsert 同 ID；移动到其他已有帧冲突时拒绝/提示，不能静默覆盖。键值与 UI position 同时刷新。
- 插值按离开 keyframe 的 easing（hold、linear、ease-in、ease-out、ease-in-out）；数值 lerp+限定范围，角度走 shortest arc、颜色用共同约定且可复现的插值，布尔/枚举有序 hold（不生成无效中间值）。
- 当前有关键帧驱动属性显示激活的菱形和当前求值。修改“基础值”与“当前关键帧”区分。若当前值受动画驱动，默认在当前 playhead 创建/更新关键帧或者显式进入基础参数模式，不出现“数值改了但画面没反应”。编辑器 overlay 的边界也用同一时间 evaluator。
- 快捷关键帧操作：当前时刻点菱形新增/更新，点击轨道上的菱形选中，再拖动（一次事务）移动，右键/删除键可删除。轨道时间/像素：`t = clamp((clientX - origin + scrollLeft)/pxPerSecond,0,duration)`；zoom anchored around playhead/pointer。
- 轨道数量大时折叠不相关层/虚拟列表、波形按 viewport 抽样，不能为每个 PCM sample 渲染 DOM。波形无分析明确空状态，真实峰值与推荐解释归音频引擎负责。
- 真实音频播放同步误差目标≤80ms，当前探针仅逻辑时钟；音频实际时间轴测试、持续播放及导出在集成后 QA，不声称已测得真实音画同步。

## 5. 可访问性及效率

| 操作 | 快捷键 / 等价按钮 | 限制 |
|---|---|---|
| 撤销、重做 | Ctrl/⌘+Z，Shift+Ctrl/⌘+Z 或 Ctrl+Y | 文本字段保留浏览器编辑行为；未提交 gesture Escape 取消 |
| 多选/微移 | Shift 点击；方向键 1px，Shift+方向键 10px | 选中可编辑层并焦点在编辑区；无选择不吃原生滚动 |
| 删除 / 复制 | Delete，Ctrl/⌘+D（仅聚焦编辑区） | 不覆盖输入字段；删除关键帧优先看当前轨道焦点 |
| 播放 / 暂停 | Space（聚焦画布/时间轴） | 按钮、文本输入时使用原生行为，不劫持全局 Space |
| 保存 | 明确保存入口 + Ctrl/⌘+S（本地项目） | 结果以实际存储成功为准、不上传用户素材 |
| 退出预览或全屏 | Escape | 恢复旧面板焦点；双击/触控也有明确按钮 |
| 可达性 | semantic button、label、aria-pressed、role/status、错误关联 | 保留焦点；禁用原因可理解；提示非 hover-only；不靠颜色传达唯一状态 |

播放按钮、撤销按钮、导出操作、图层锁定等都需真实执行、可观测成功结果或禁用状态，而非装饰。键盘、触控、鼠标路径共享 command handler。性能方案：Vue 用浅观察工程快照，实时 transport/render loop 接口不进入整棵响应式树；播放指针 transform 更新，读数低频刷新，鼠标输入合并到单 RAF；真正的 GPU 负载、长时内存、导出性能由实际 QA 发布证据支撑，而不是在 v0.1 凭经验给 FPS。

## 6. v0.1 可执行技术探针与实际验证

目录 `experiments/editor/`；**只为验证交互基元与架构可行性，不是产品功能或最终 UI 实现，不锁定审美方向**。此处几何图形是测试 fixture，不冒充旗舰模板/视频/真实音频或商品 UI。

- TypeScript 5.8.3 strict compile 通过；Node 24.24.0 `node --test` **14/14**。覆盖命令原子性、非法值/锁定、no-op/history cap、undo branch、拖拽 preview/generation、图层生命周期、关键帧排序/冲突/时间、缩放旋转矩阵、逆变换、命中、吸附、时间到像素。
- 真实 Chromium 158.0.8127.0 + Playwright，1366×768 / 390×844 手机视口模拟触控，**30/30 checks**、0 page errors。真实原生 pointer drag（18 次中间移动）只产生 1 条历史；Escape 取消无 revision mutation；多选且 zoom 后相对距离不变；真正 SVG 控件改变模型；锁/显隐/复制/排序/删除/新增文字都造成预期状态及实际像素更新；播放不写历史；同时间 seek 往返 Canvas dataURL 完全相同；两个视口无水平溢出，手机模拟 tap 能选择、隐藏层。
- 明确未验证：真实工程 renderer/WebGL、音乐同步、六套模板、布局完整性、真机 Windows/手机、完整多指交互、生产时间轴拖关键帧/音频波形、实际性能 FPS、正式视觉。探针播放/指针暂用浅渲染循环，正式 Vue 组件须保留焦点和无障碍语义、不能重建整棵 DOM。
- 测试结果 `experiments/editor/RESULTS.json`；可重复执行命令见该目录 README；实际屏幕截图在实验 evidence 目录（不是公开设计方案）。技术选择后考虑把稳定纯逻辑移植为正式 module，先以契约为准再完成 QA。

## 7. 阶段化实现与 QA 入口

| 里程碑 | 编辑器负责 | 可验收门槛 |
|---|---|---|
| v0.1 | 方案、原型、交互契约评审 | 技术验证完成，首轮人工设计选择仍是正式 UI 开始门槛 |
| v0.2 | 上传/选择素材、小型真实预览场，接音频/renderer/导出 | 真实 file→decode→render 与错文件处理；无实际效果按钮不展示 |
| v0.3 | 选定视觉方向的工作区、完整类型化 layer commands、属性、画板/轨道、history | 实际 1366/1440/1920/2560 与手机简化视口；自动化用户路径/空状态；保存刷新正确 |
| v0.4–0.5 | 模板参数 inspector、动态效果层叠加、可见区间、4比例 | 每个公开可调整参数都实测真实输出；模板切换不丢独立层；各种比例校验 |
| v0.6 | AI 预览/确认、过期 revision 防护、可撤销 | 30 条指令等由 QA 验证，不支持/冲突清晰展示；本地规则与 LLM 标识区分 |
| v0.7 | 导出进度/中止/真实格式确认、恢复异常流程 | 文件真实解码、取消后释放资源、保存恢复，404/缺素材/失败友好 |
| v0.8–0.9 | 可用性、快捷键、视觉细节、移动端、性能与舒适性 | 外部独立 QA 验证而非自评冒充商业级；保留误差、失败、修复证据 |

## 8. 实际技术验证可复现命令

```sh
cd experiments/editor
npm_config_cache=/tmp/mc-editor-npm-cache npm exec --yes --package=typescript@5.8.3 -- tsc -p tsconfig.json
npm test
CHROMIUM_PATH=/tmp/chromium python browser_test.py
```

浏览器测试启动自己的 loopback HTTP 服务并关闭，实际由 Python Playwright 打开页面；不调用外部音乐、LLM、图像或视频 API。Chrome 路径按环境配置，非所有机器都是 `/tmp/chromium`。公共 git 不应上交 node_modules、临时编译器/cache 或任何用户作品文件。
