# 音乐视觉工作室：创建页可选入口

这是实际生产 Vue 组件接入说明（不是独立浏览器验收、实际生图或真实供应商测试）。默认六套模板、已有本地图片创作入口仍可用。本组件不调用 AI 视频；真正动态效果由编辑器的 WebGL 渲染与真实音频映射生成。

## 根组件接入

创建页在歌曲已完成解码和真实分析后展示普通按钮 `song-visual-open`（type=button，不提交表单）。尚未完成分析时应禁用或解释如何重试本地分析。创建页应用入口：

```vue
<SongVisualStudio
  v-if="songVisualOpen && draftAudio?.analysis"
  :decoded="draftAudio.decoded"
  :analysis="draftAudio.analysis"
  :aspect="selectedAspectKey"
  :applying="songVisualApplying"
  :apply-error="songVisualApplyError"
  @close="songVisualOpen = false"
  @apply="applySongVisual"
/>
```

`selectedAspectKey` 是 `16:9 | 9:16 | 1:1 | 4:5`。组件在 Teleport 后以真正 dialog 进入模态，支持 Escape 退出与焦点恢复，API 配置和图片对象 URL 生命周期限于当前组件。 `apply` 事件为 `{file:File,plan:SongVisualPlan,imageSource:'generated'|'local'}`；已通过真实图片解码、配方白名单及当前 profile 复验，不应将该事件仅视作预设字符串。集成方仍须原子重验图片、当前歌曲身份、配方/事务；使用图像实体作为图片层，真实 per-effect 参数、混合、不透明度、音频映射提交到一个可撤销事务。在成功后卸载组件；失败时通过 `applyError` 显示并保留旧草稿/现有素材。

## 真实请求与本地路径

- 组件不自动联网。首先展示本地真实声学数据（RMS/峰值、频段相对功率、可信节拍或不确定、分段 RMS 与高能候选数）。只有用户主动写入的可选意象/歌名和经过核心验证的数值画像才可能外发。
- 用户手动输入文本 endpoint/model/临时 key；准备按钮产生实际待发送的 immutable request，原样显示 body，并清空密码输入。仅独立批准按钮执行一次。支持关闭、取消、配置/描述/歌曲切换即失效；过期响应不能复活。
- 文本模型的返回方案始终先验证，再展现标题、构想、静态图 prompt、fit/background、每层效果的参数、透明度、混合与音乐映射。可局部修改；无效参数会禁用应用和生图。准备和提交均使用同一个真实验证器。
- 生图是独立配置与独立授权；可选显式 b64_json 或服务默认 base64（省略 response_format）。只展示要发送的完整图像 JSON，不发送声学画像、歌曲字节、文件名或其它素材；不接受远程 URL 或已有动画。成功仍仅为一张本地实际解码的静态图，动态效果后续由编辑器渲染。
- 本地方案是一份离线规则，不是 LLM 结果、不会调用生图。模型方案也可使用用户自有图；实际选择 PNG/JPEG/WebP，经共享 native preflight/decode 检查尺寸与字节，拒绝 animated WebP 和 APNG。图片来源在预览中如实标明；修改生成提示词或切换来源后保留已有图，但不允许把旧图当作新提示词/来源的结果提交，直到恢复原选择或实际替换。
- 临时 key 只在准备时被核心封装；不写入项目、URL、localStorage/IndexedDB。配置变化、取消、关闭立即丢弃未确认请求，主动取消在途请求。取消网络请求不会保证供应商未执行或未计费：已经发送的请求仍可能在供应商侧处理；因此没有自动重试。图片对象 URL 在替换、移除和退出时回收。
- 纯 CPU tests: `npx vitest run --config tests/song-ai-ui/vitest.config.ts`，检查 generation/cancel identity、stale image load、画幅映射、APNG chunk guard。未启动浏览器/GPU，也未请求外部服务；正式 UI 仍须独立冻结后实测。

## 稳定 QA 测试入口

- Modal/Profile: `song-visual-dialog`, `song-visual-profile`, `song-visual-close`
- 第一请求：`song-visual-brief`, `song-visual-model-endpoint`, `song-visual-model-name`, `song-visual-model-key`, `song-visual-prepare-plan`, `song-visual-plan-request`, `song-visual-plan-payload`, `song-visual-confirm-plan`。本地规则为 `song-visual-local-plan`。
- 方案：`song-visual-recipe`, `song-visual-plan-source`, `song-visual-reset-plan`, `song-visual-title`, `song-visual-description`, `song-visual-image-prompt`, `song-visual-background`, `song-visual-fit`；每层 `song-visual-effect-${i}`, `song-visual-effect-opacity-${i}`, `song-visual-effect-blend-${i}`。展开“细调参数与音乐映射”后使用 `song-visual-param-${i}-${key}`, `song-visual-mapping-feature-${i}-${mi}`, `song-visual-mapping-amount-${i}-${mi}`。
- 第二请求：`song-visual-use-generation`, `song-visual-image-endpoint`, `song-visual-image-model`, `song-visual-image-key`, `song-visual-image-size`, `song-visual-image-response-format`, `song-visual-prepare-image`, `song-visual-image-request`, `song-visual-image-payload`, `song-visual-confirm-image`。
- 自己选图：`song-visual-use-local` 切换，才显示真正的 `song-visual-local-upload` file input（本地规则自动选中）；图片显示 `song-visual-preview`, `song-visual-image-source`。
- 通用：`song-visual-cancel-request` 出现在确认卡片或等待按钮（互斥）；`song-visual-busy` 表示实际等待，`song-visual-error` 为 footer 真实错误，`song-visual-recipe-error` 为局部配方错误，`song-visual-apply` 真正接入本地创建事务。
