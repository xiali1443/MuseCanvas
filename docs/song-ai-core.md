# 歌曲专属动态图片：真实声学分析、模型方案与图片接口

## 对用户的产品定位

六套旗舰场景是可直接开始创作的默认模板，不是画面内容的限制。用户可选择自己的音乐，并通过**歌曲视觉创作**路线获得独立画面：真实本地声学测量 → 可选文本模型解释这些测量并设计画面 → 可选图片接口生成一张静态背景 → MuseCanvas 真实编辑器组合可编辑的动态程序化效果及音乐映射。**这不是音频直接输入大模型、歌词识别、AI 视频生成或图片主体的 AI 分层动画。** 实际动画由应用内现有 renderer 的图层和动态效果实现。用户可以在确认前修改方案，使用自己提供的图片，或者仅使用本地规则预设。低动态设置继续由原有渲染器控制。

本模块不默认请求任何服务，不预设商家、模型、密钥或收费方案。实际调用所选第三方可能收费，必须分别明确同意文本和图片两个请求。调用者自行配置有效的服务端点，服务须支持浏览器 CORS 与相应协议；不能绕过 CORS 或自动切换其他服务。没有调用任何真实提供商的测试记录。

## Production API（`src/song-ai/index.ts`）

### 1. 从用户实际选中的音乐取得数值摘要

`summarizeSong(decoded: DecodedAudio, analysis: AudioAnalysis | null): SongProfile`。

- 使用已解码的真实 WebAudio PCM 全采样、独立各声道平方求和平均计算 RMS，并取得实际绝对峰值。不会将相位相反的双声道混合为零，不从相对归一化能量反推真实音量。峰值未任意钳制为 1；原始 PCM 若存在超 1 的浮点值会如实返回。非有限 PCM 拒绝。
- `durationSec`、声道数、采样率、`rms`、`peak`、`silent`（原始 PCM RMS < 0.0003，仅幅度阈值而非感知静音结论）。
- `bandPower` 是现有确定性音频分析测得的低频（<250Hz）、中频（250–4000Hz）、高频（>4000Hz，分析采样率24kHz）相对频带功率。不存在可用声学分析时为 null；分析真正为零信号时可能为 0/0/0。
- `tempo` 仅提供本地检测的合理 BPM、≥0.60 启发式 confidence 且至少 4 个实际有效节拍候选的结果；否则 null。Confidence 不是统计概率，未尝试猜测拍速、歌曲流派或歌词。
- `segments` 是最多 8 个按实际 PCM 样本数量均分的时间窗，每窗含起止秒数、实际 RMS、该窗分析帧的平均归一化能量 `meanEnergy`（没有帧时 null）；相对能量只适合单首歌曲内比较。
- `highEnergyCandidates` 来自实际分析候选，绝不宣称为已知副歌/高潮；没有候选是空数组，没有可验证分析是 null。数值最多量化为六位小数。
- `analysisStatus` 为 `measured` 或 `unavailable`；检查分析时长、固定帧协议、实际特征值域及候选区间。若不可用，保留真实 PCM 摘要，但拒绝准备声称有音乐响应的视觉方案。请先完成本地分析。
- `SongProfile` 不含任何原始 PCM、波形、帧数组、文件名、歌曲名称、歌词、项目 ID、素材、摘要散列或真实用户身份。只有由本函数实际计算并冻结的 profile 可用于准备方案。分析与源文件的一致性仍依赖调用者传入与当前音乐绑定的同次分析。源音频缓冲区和对应分析的对象身份仅保留在本地 WeakMap，用于防止换歌竞态，不出现在 profile 或外发 JSON 中。

### 2. Optional text-model endpoint（明确第一次发送）

```ts
const request = prepareSongPlan(
  {profile, aspect:'16:9', brief:'我主动填写的创作说明'},
  {endpoint:'https://YOUR_PROVIDER/v1/chat/completions', model:'YOUR_MODEL', apiKey:temporaryKey}
)
// 此时不联网。展示 request.destination、request.model、request.body、request.notice。
const plan = await requestSongPlan(request, {approved:true, signal:abort.signal})
```

- 端点必须完整 HTTPS URL，或本机 `localhost`、`127.0.0.1`、`[::1]` HTTP；URL 无用户名密码、查询和片段。未配置就不发送。可选 Authorization Bearer 只保留在当前准备对象的私有内存，不进入项目、localStorage、IndexedDB、下载、日志或预览的正文。UI 应在捕获密钥之后清空输入框。
- UI 真实发送的是准备对象中显示的**精确 `body` 字符串**。协议兼容接受 `application/json` 或 application/+json 的 chat completions 请求：
  `{model, messages:[{role:'system',content:...},{role:'user',content:JSON.stringify({profile,brief,aspect,availableEffects})}], response_format:{type:'json_object'},max_tokens:3000,stream:false}`.
  `availableEffects` 来自当期实际实现的 effect registry 参数描述，只列可叠加到任意图片的实际特效，不是六套默认模板。用户主动输入的 `brief` 不超过 500 个字符且为纯文字；不会自动附加歌名、文件名或歌词。如果用户自己在 brief 中写入这些信息，显示的正文会包含它，须由用户明示同意。
- 限单一响应 `{choices:[{message:{content:"{...}"},finish_reason:"stop"}]}`；截断、过滤、未知结束状态、工具调用 / function_call、服务非法 JSON、重复 JSON 字段、任意命令、URL、未经支持的效果参数、发散字段均拒绝。服务错误不回显服务方正文或密钥。
- 模型只返回 `{title,description,imagePrompt,background,fit,effects}`，客户端自行添加真实 `source:'model'`。数据仅为待确认配方，不会自动修改工程。每项 effect 的唯一真实 effectId，参数 descriptor 类型和范围，1–5 个 effect、透明度 0.15–1、合法 blendMode，0–2 个不重复可动画数值音频映射、全方案至少一项映射。映射 amount 0.05–0.6，数值目标不得在选定映射下完全饱和，节拍信心不足不得选 beatPulse，至少一个具有可见动态潜力的图层。模型不得输出任意路径/脚本/命令。
- 直接模型得到的是文本策划，而不是已经生成的图片，也不是模型听到了原音。艺术解释仅是视觉建议。
- UI 的手动编辑可经 `validateSongVisualPlan(edited,currentProfile)` 得到新的深冻结配方。效果参数的默认值、曲线范围以及颜色/枚举均取自真实 registry，不需要另行伪造参数。

### 3. Optional image-generation endpoint（明确第二次发送）

只有已经从模型取得并核对的视觉配方可准备第二次请求。用户也可选自己的本地图而不调用生成接口。

```ts
const req = prepareSongImage(plan, {
  endpoint:'https://YOUR_PROVIDER/v1/images/generations',
  model:'YOUR_IMAGE_MODEL',
  apiKey:temporaryImageKey,
  imageResponseFormat:'b64_json' // 或 'implicit-b64'，只按服务支持的协议手动选择
}, '1536x1024')
// 不联网，完整展示 req.destination、req.body、req.notice。
const generated = await requestSongImage(req, {approved:true,signal:abort.signal})
// generated.file 为真正本地静态 PNG/JPEG/WebP File。
```

- 支持显式 JSON 请求 `{model,prompt,size,n:1,response_format:'b64_json'}`；某些只隐式返回 base64 的服务可手动选择 `implicit-b64`，其实际 JSON 将省略 response_format。其余相同，不推测供应商兼容性，不自动重试或改协议。
- 默认支持大小 `1024x1024`、`1536x1024`、`1024x1536`；图像实际尺寸必须严格等于本次确认尺寸。原生编辑画幅由既有适配（contain/cover）负责，16:9/4:5 等比例不冒称第三方原生生成分辨率。
- 此次只发送模型选择、当前确认过的图像 prompt、分辨率和协议，不发送声学摘要、音频或源用户图片。prompt 本身可能包含来自用户主动填写 brief 的内容，因此仍必须检查完整外发预览。
- 返回必须为单项 `{data:[{b64_json:"..."}]}`。可选 mime_type 必须匹配字节，revised_prompt 不执行也不自动回填。拒绝任意 remote URL、URL 与 base64 混合、data URI、未知图片成员、多张结果或动画图片等，绝不再请求远程素材。
- 真正标准 base64、原始图像 ≤16MiB、读流 JSON ≤24MiB，静态 PNG/JPEG/WebP 文件头、完整容器边界核验；PNG CRC 和 IEND、APNG；JPEG SOF/扫描/实际第一 EOI；WebP RIFF/实际图片 chunk、拒绝动画标记。再用浏览器原生 `createImageBitmap` 解码并核对精确宽高。失败时不提供 File、不修改工程；不将假头、SVG、GIF、HTML、动画或 URL 冒充生成图片。
- 本阶段只请求生成**单张静态美术图片**。不要求服务生成视频，不自动发出可能收费的请求；用户明确接受后仍可能按提供商规则计费。生成的 File 可作为本地素材保存、导出，服务配置及密钥不随作品存入。

### 4. 明确离线预设与原子创建

`localSongPlan(profile, aspect)` 基于真实数字比例，按低频/高频/其他选择可实现的流动光影/星空粒子/散景预设。source 明确为 `local-preset`，不调用模型、图片 API、不生成任何图片、不声称推断情绪。仅搭配用户本地图片。模型计划和用户本地图也可搭配，不要求第二次付费外发。

Root 将本地 File 按已有图片校验/解码进入真实新工程，保留用户实际选中的音乐，并在创建前及异步图片解码后确认：

```ts
assertSongVisualSource(plan, currentDecodedAudio, currentAnalysis)
const operations = songVisualCommands(freshImageProject, plan, validation)
const check = applyTransaction(freshImageProject, freshImageProject.revision, operations, validation)
// 原子地使用既有 ProjectHistory.commit(operations) 后切到编辑器。
```

`songVisualCommands` 要求全新含音乐的单图片工程，拒绝旧有 scene/其他已有图层/轨道/历史映射等破坏性修改；不直接改变原项目。输出固定的型别化命令：可确认标题、画布背景和实际图片 fit、真实可编辑 renderer 特效图层、对实际 animatable 参数的真实音频映射。每次通过官方 reducer 干运行，使用注册表定义 clamp。生成效果正常继续编辑，并可整体一次撤销。该函数本身不能提供真实像素验收；实际浏览器的生成画面、音频映射、导出、保存/重开和撤销必须由独立 QA 实测。

### 5. 生命周期、隐私、复现

- 两类 prepared 对象冻结、WeakMap 识别身份；不接受复制的授权，也不会自动重试。从用户点击批准起最多使用该对象一次。取消、配置更换、输入变化、关闭、切歌时 UI 调用 `discardSongRequest` 失效未发送请求，使用 AbortSignal 中断在途请求，并以生成号/源音频身份丢弃迟到响应。已明确同意发送的请求即使后续取消，也可能已被服务接收或计费。
- 文本请求默认15秒且最多60秒；图片默认90秒且最多120秒，最短10毫秒可测。Abort 与超时覆盖 fetch、读流、JSON 校验与原生图片解码；浏览器原生解码可在取消后异步结束，结果须丢弃并 close ImageBitmap。服务错误提示不泄露密钥/响应正文；不过用户本人应避免在端点路径/模型名/brief 中写秘密。
- 网络明确 `credentials:'omit'`、`redirect:'error'`、`cache:'no-store'`、`referrerPolicy:'no-referrer'`；不发默认外网、不使用系统中的其他账号、不会尝试 URL/第三方下载。
- CPU 验收：在根目录运行 `npx tsc --noEmit -p tests/song-ai/tsconfig.json` 仅严格检查完整 production 模块及其实际 TypeScript imports。运行 `npx vitest run --config tests/song-ai/vitest.config.ts` 执行 Node 独立核心测试。测试使用真实合成 PCM 与实际分析算法，独立生成的 PNG/JPEG/Progressive JPEG/WebP 静态测试图片、APNG/动画 WebP 拒绝样本（Pillow 实际解码及 SHA256 在 `tests/song-ai/fixtures/manifest.json`），本地 mock fetch 及明确 mock 原生 ImageBitmap 边界；不会向实际服务收费或发真实请求。**Node 测试不能替代真正浏览器图片解码、用户操作、渲染像素与外网 CORS/账户验证。**
- 不随项目公开真实用户歌曲、API key 或配过用户音乐的演示。没有代表真实第三方响应质量、价格或商家可用性的测试结论。对原音未直接听取、美术方案为解释、旧六套模板仍可使用这三点保持透明。
