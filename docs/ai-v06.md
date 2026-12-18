# v0.6 — 离线规则辅助与可选模型接口

> 技术模块验收，不是 v0.6 UI/视觉验收。目录 `src/ai` 全部为实际生产 TypeScript，零新增运行依赖。默认模式是「本地规则辅助」，不是调用大语言模型。真实模型联网和真实服务输出尚未验证；单元测试使用 mock。

## 设计与数据流

1. 编辑器提供当前不可变 `Project`、所选图层 ID、**与当前工程音频匹配**的 `AudioAnalysis | null`，以及 root 的 `ValidationContext`（必须另外具有实际 `supportedTemplateIds` / `supportedEffectIds`）。
2. `planLocalIntent` 解析中文短句，产生现有 `AICommand`：baseRevision + typed operations + summary/warnings/unsupported。模板和效果名映射到稳定的 ID；数值和颜色必须存在实际 descriptor；不把空 registry entry 当作已实现。
3. 每个可识别短句都调用同一项目事务 reducer 预演前缀。范围错误、歧义、缺失目标、非法数值、锁定层/现有关键帧、未实现功能进入 unsupported；任何冲突取消整个计划。部分成功**不得自动提交**。
4. `previewAssistantPlan(project, plan, validation)` 调用 canonical `previewAIPlan`、再加 AI 的权限校验。返回冻结的 before/after 项目、结构差异（实际 canonical after-derived）、plan、canApply、requiresPartialConfirmation。UI 使用两个相同真实 renderer 的工程快照或明确的前后切换，在同一时间/音频特征下比较；不修改当前工程。
5. 用户明确确认时调用 `confirmedOperations(preview,currentProject,validation,{confirmed:true,confirmedPartial})`。验证 preview 原始身份、当前工程内容/ID/revision 和最新能力；重新计算并比较 after/changes，返回原 typed operations 的副本。**然后调用现有 ProjectHistory.commit(ops) 一次**，形成一条历史记录。取消直接丢弃 preview，不提交。已有 undo/redo 可以整组撤销/恢复。

UI 集成示例（Vue 的 preview 用 shallowRef，禁止深代理或序列化然后重建；只展示于当前会话）：

    import { planLocalIntent, previewAssistantPlan, confirmedOperations,
      createAssistantSuggestions } from '../ai'
    const ctx = { project: current, validation, selectedLayerId, analysis }
    const preview = previewAssistantPlan(current, planLocalIntent(prompt, ctx), validation)
    // show preview.changes and all plan.warnings/unsupported;
    // render preview.after; show preview.before using the same time/audio.
    // after user explicit confirmation:
    const ops = confirmedOperations(preview, history.project, validation, {
      confirmed: true, confirmedPartial: userExplicitPartialConsent
    })
    history.commit(ops)

建议对用户表示「准备了 X 项修改」而非「AI 已经完成」。若 canApply=false 禁用应用；若 requiresPartialConfirmation=true，仅显示单独确认的「仅应用可识别部分」，同时完整展示无法执行的短句。禁止自动选中部分确认。文本值使用 Vue 文本插值，不使用 v-html。预览状态变化时取消旧真实模型请求，用户对 stale preview 确认会被拒绝。

## 离线能力与边界

| 意图 | 示例 / 行为 |
|---|---|
| 添加、复用、隐藏和删除 | 加入细雨和萤火虫；重复已有特效复用；有多个同类先选中；不擅自创建资产或改锁 |
| 模板切换 | 切换模板为花的独白；只从编译实际支持列表读取，旧模板专属轨道、映射、封面关联会清除并提示 |
| 色彩 | 雨滴改为淡蓝色、颜色 #AABBCC、整体偏深蓝色；后一项仅改模板主色 descriptor，不声称全图自动调色 |
| 数值 | 雨滴密度设为25%、速度调到1.25、透明度40%、精确 descriptor 名称和 enum/布尔值；超限的绝对值拒绝 |
| 相对变化 | 减少粒子、放慢动画、粒子数量减少50%、雨滴速度降低30%；默认35%，仅改注册主参数，超范围相对变化有提示 |
| 文字 | 添加文字《潮汐，回声》、文字颜色改为金色、字号/字体/字重/对齐；不隐式关联歌词素材 |
| 比例/图片 | 竖版9:16、16:9、1:1、4:5 与编辑器公用尺寸；主体不被裁切使用真实图片 contain+居中满画布框，保留完整**源图片**，不保证原图主体识别或模板取景 |
| 时间段 | 前十秒加入细雨、10秒到20秒添加萤火虫、最后三秒；非法区间不会退回整首歌范围，含独立前缀的无效时间会阻断下一短句 |
| 关键帧 | 从5秒到15秒，雨滴密度从20%渐变到80%；花的独白开合顺序；已有轨道拒绝自动覆盖，同一属性重叠且不一致的区间取消全计划。首帧前末帧后连续保持端点，与 evaluator 一致 |
| 音频映射 | 低频控制雨滴强度、总能量控制雨滴强度；注册 animatable 数值参数，实际 feature、固定可编辑 amount=.2、范围从 descriptor 取得 |
| 高能片段 | 副歌时出现流星：**仅**当前真实 AudioAnalysis.highEnergySegments 的最高分候选（无候选不生成）；明确提示不是副歌识别 |
| 创作建议 | createAssistantSuggestions 基于当前能力/图层/音频/画布，逐项 dry-run，只展示确实能产生修改的建议 |
| 模糊或冲突 | 「更高级」「让它适合安静钢琴」是主观意图，可能部分不支持；同一目标矛盾、添加删除冲突或锁定影响不执行 |
| 非视觉请求 | 代码、网络、密钥、素材传送、工程删除、视频生成等拒绝；规则不能调用任何网络 |

注意：规则语言有明确边界，不宣称句法或泛化语义理解。短句、明确参数/区间最可靠；不是所有连词、否定和指代都受支持。复杂音乐结构不推断。用户提供分析结果与当前音频的对应关系由编辑器维护；引擎检查 audioAssetId 非空、分析时长一致、帧存在、候选区间有效等，但不能从纯 AudioAnalysis 自行证实其来源文件身份。渲染能力由 UI/root 提供实际 capabilities，不能从试验 registry 推断。

## 可选真实模型模式（默认关闭）

`createChatCompletionsAdapter({endpoint,model,apiKey})`：用户提供完整且支持 chat-completions JSON object structured output 的 HTTPS URL（仅 localhost/127.0.0.1/[::1] 支持本机 HTTP）。禁止 URL 用户名/密码、query 或 hash。API key 仅保留在当前 adapter 闭包和该请求的 Authorization header，不写项目、IndexedDB、LocalStorage、源码、Git、日志。UI 仅会话内暂存，使用 password input，离开/关闭/取消配置后清除；浏览器 direct endpoint 需要用户配置合适 CORS。若不兼容、不支持 response_format/max_tokens、未授权/额度不足等，返回错误；不自动重试、不改换其它模型。

`prepareModelRequest(prompt,ctx,adapter)` 返回冻结的 **本次实际 payload、destination、model、notice**，但不会联网。UI 展示请求目的地、模型、将发送的文字与参数明细、第三方可能保存和计费的说明。对用户显式的一次性确认后才调用 `requestModelPreview(prepared,currentContext,{approved:true,signal,timeoutMs})`。一次请求一次授权；禁止“配置即同意”或每次输入自动发送。取消/超时/失败无项目修改，也无自动本地/联网重试。若用户愿意可以手动切换本地规则。请求超时默认15s、可配置10–60000ms；响应上限512KiB、计划100000字符/64操作；max_tokens=4096；credentials omit、redirect error、no referrer、no-store。

外发内容只包括用户这次主动输入的 prompt、必要画布/时间/数值参数、实际支持的 schema、选中图层匿名别名、匿名轨道/映射、有效高能量候选区间。不发送工程标题、资产文件名、文件/Blob、用户歌词/文字内容、真实持久工程/图层/轨道/帧/映射ID、完整波形或音频帧。用户的 prompt 仍可能包含自填隐私，必须展示原文并让用户确认。模型使用 layer-1 等临时别名，创建项目对象只能使用 new-*，在本地安全映射回真实 ID；解析过深、过大、重复 JSON 字段、原型字段、无效数据、未声明字段、过界参数和不支持操作统一拒绝。模型说明文字不等于事实。

两层明确同意：（1）是否向外部真实模型发送精确请求；（2）是否应用结构化计划到本地工程。这两个动作不能合并。请求函数只有预览权限。真实模型如果没有当前音乐高能候选而被要求决定副歌时间，prepare 阶段拒绝猜测；已有候选时仍提醒核对具体秒数。默认使用规则模式、不消耗付费模型额度，无外部服务依赖。

## 实测与独立 QA 边界

命令：

    node_modules/.bin/vitest run --config tests/ai/vitest.config.ts --reporter=dot
    node_modules/.bin/tsc -p tests/ai/tsconfig.json
    node_modules/.bin/vue-tsc --noEmit

**78/78 tests 通过**：实际中文指令超过30条，涵盖添加/组合/删除、模板/效果可用性、范围、冲突、撤销恢复、多轮、多图层选择、安全模型边界。测试 future capability fixture 显式开启 WIP 真实 descriptors 以测试结构合同；只在实际 active-registry smoke 中使用生产 supported sets，因此未宣称任何尚未集成的场景已视觉验收。

真实合成 PCM（24kHz、30s、220Hz，8–15秒幅度0.65，其余0.015）经现有 `analyzePCM` 得到候选 7.88–15.14s、score=1。实际 `evaluateProjectAt` 在 0s / 11.51s / 25s 验证片段特效不可见/可见/不可见。使用 `sampleAt` 的真实分析 energy 1s=.022437959909439087，10s=.9999998807907104，实际雨滴映射后的 strength 由 .4844875919818878 增至 .6799999761581421。独立验收需测试真实渲染的实际像素、UI 前后对比、取消、保存、history 整组撤销/恢复。单元测试未验证最终像素与可选真实第三方模型服务。

模型接口所有测试均使用受控 mock adapter/HTTP Response；网络调用次数实际为0，密钥为测试假字符串。未配置真实服务，真实模型生成质量/服务 CORS/计费未验证，也不能报告通过。
