# v0.3 真实本地工程、自动保存与恢复

## 1. 用户与模块入口

生产 `src/storage/index.ts` + `src/project/`。不上传用户图片、音频、工程或数据，不创建远端工程服务，不依赖账户/服务器/付费 API。正常在 HTTPS/localhost 浏览器中使用 IDB 与安全 SHA-256；储存受浏览器 origin（包含 localhost 端口）、隐私模式、浏览器清站、设备空间约束，工程文件可用于跨会话/设备的主动备份。

```ts
const storage = getLocalProjectStore(validationContext)
const snapshot = {
  project, assets: new Map(localAssets),
  editor: {timeSec, selectedLayerId, analysisEnabled},
}
const summary = await storage.save(snapshot, {
  expectedRevision, mode: 'manual' /* or 'auto' */, signal, resolveAsset,
})
const rows = await storage.list()
const opened = await storage.open(summary.id, {signal})
// after validating/decoding proposed new session, swap editor state, use opened.expectedRevision
const recovered = await storage.recover(summary.id, {signal}) // new unsaved copy, never overwrite
const file = await exportProjectFile(snapshot, validationContext, {signal, resolveAsset})
const imported = await importProjectFile(userSelectedFile, validationContext, {signal}) // new copy
```

`ProjectSnapshot` 使用唯一根 `Project`，媒体以 `ReadonlyMap<Id,Blob>` 提供，内置源必须由已知注册键及本地 resolver 提供真实 bytes；不接受任意 URL。编辑位置 `ProjectEditorState` 分离于工程 JSON：`timeSec`、`selectedLayerId`、`analysisEnabled`（旧字段缺失默认 true；用户明确跳过时保存 false，重开保持环境基础动画，不假称根据分析生成音频响应）。没有媒体的工程状态默认仍可完整保存。完整工程内容与时间轨道由项目保存，v0.3 不持久化无限历史 undo 堆栈。

Editor 负责当前页面保存状态、850ms 工程编辑防抖、当前页写入串行化、冲突提示、显式确认替换未保存修改、打开请求 AbortSignal 和候选 session 准备后再替换。相同工程修订的手动保存也可以持久化用户选中的时间及图层。真实结果 `StoredProjectSummary` 返回 id、title、revision、createdAt/savedAt、lastManualSavedAt、previousRevision、width/height/duration、assetCount/assetBytes；assetBytes 为工程逻辑文件字节（不是去重后实际磁盘计量）。`OpenedProject` 返回真实已解码验证的素材 Blob Map、工程、编辑位置、head 摘要和下一次 CAS 的 expectedRevision；历史记录读取供诊断、恢复操作以新 ID 副本方式开始编辑。

## 2. IndexedDB 数据结构、原子性与恢复

数据库 `musecanvas-projects-v1`，IDB schema version 1（区别于 `Project.schemaVersion`、portable container version）：

| store | 主键 | 内容 |
|---|---|---|
| `heads` | `id` | 可列表的已提交修订摘要，另有内部 `lastManualRevision` 检查点 |
| `revisions` | `[id,revision]`，索引 `by-project` | `{id,revision,project,editor,assetRefs:[{id,sha256,mime,byteLength}],savedAt,mode}` |
| `blobs` | `sha256` | `{sha256,blob,mime,byteLength}`，真实已验证的二进制；相同内容跨工程、跨修订去重 |

在任何异步步骤前捕获 Project JSON 副本、Blob handle Map、编辑位置；调用共享 `assertProject`（实际支持模板/特效白名单也参与，不能把未实现概念模板当可编辑内容）；真实素材验证在 IDB 事务外进行，不在活动事务中等待外部媒体解码或 crypto Promise。然后一个跨三个 store 的 readwrite 事务：

1. 比对 `expectedRevision`（初次保存为 null，否则与 head revision 精确一致），实际版本不符返回 conflict 和 `actualRevision`。
2. 拒绝更旧修订；相同 revision 若工程/assetRefs 内容不同拒绝覆盖。相同内容允许更新手动保存标志与编辑位置，不另加工程修订。新工程 ID 容许非负 revision；已有工程只接受严格递增的工程内容修订（编辑器自动保存可以跨过尚未落盘的中间 revision）。
3. 以真实 SHA 为主键存入缺失 Blob；自动保存复用有效的同 hash metadata；手动保存可重新写入经验证的同内容 Blob，修复该 hash 下破损记录而不覆盖别的内容。接着写修订清单、最新 head。
4. 同一事务保留最新 6 个修订 + 最后手动保存检查点（保证 previous/head 保留）；只有实际移除修订或明确删除工程后才扫描所有保留修订的引用，收集未引用 Blob。若其他记录引用清单异常，保守放弃 GC，不以猜测删除潜在恢复数据。
5. 仅 `transaction.oncomplete` 后返回已保存。现代浏览器使用 `durability:'strict'`，不支持时默认事务耐久策略。取消信号在提交前使数据库事务 abort；如果已经真正完成，结果仍为成功，不能声称已回滚。如 quota/其他错误，原 head 和已保存版本不覆盖。

打开工程读取当前或明确要求的历史修订及真实 blobs；严格检查 id/revision、完整引用数、每条声明哈希/长度/类型、共享工程 schema 和版本、editor 元数据，随后在 readonly transaction 结束后实际校验媒体签名、解码、SHA-256。媒体缺失、损坏、当前 build 不支持某模板时返回可读错误，不用静态替代品伪造完整恢复。打开方法加载候选结果，Editor 必须完成实际播放 buffer 与可选分析准备后才交换当前 session。恢复会枚举过去仍保留的版本，选择一个完整且可实际解码的版本，复制为新工程 ID revision0、原工程索引不变；返回 `recoveredFrom`。明确告知无可恢复版本时从备份导入。`delete(id,{expectedRevision})` 为明确用户确认的操作预留，实际删除 head/自身修订，只清理无任何保留工程引用的 Blob；不是自动删除。

`ProjectStorageError.code`：`unavailable / quota / conflict / not-found / corrupt / missing-asset / invalid / aborted`，可附 actualRevision、summary、recoverable，界面显示具体原因，不将失败当已保存。不支持安全上下文、IDB 被禁用、浏览器版本冲突、工程结构越界等都会明确反馈。前端资源空间估算不是强制实际 quota，真正事务错误处理仍必须保留。

## 3. 媒体与工程文件安全

`src/project/media.ts` 先检查签名、长度、图像声明像素边界，随后实际 `createImageBitmap` 或共享 `decodeLocalAudio`。PNG/JPEG/静态 WebP；JPEG 有限 SOF 头扫描、WebP RIFF 长度与真实 VP8/VP8L/VP8X 尺寸检查、拒绝动画 WebP 作为无说明的静态图片源；图像 ≤8192 单边 32MP。WAV/MP3/AAC/MP4/Ogg/FLAC/WebM 签名预筛并实际音频解码；音频验证使用 24kHz OfflineAudioContext，减少校验内存，但**不代替用户播放时的完整原始音频解码**。共享 audio 解码负责时长与 PCM 预算。歌词必须 UTF-8 纯文本 ≤1MiB，拒绝脚本/HTML/SVG 作为工程资产；用户文字只作内容。映射中的 `Asset.byteLength` 与 Blob.size 必须一致，显式宽高/时长声明须匹配实际解码结果，显式 Asset.sha256 必须等于实际计算结果。缓存仅对同一个不可变 Blob object 的成功解码与哈希结果使用 WeakMap，不缓存失败/取消，不重复为每次参数微调解码/读取原素材；新读取的数据库 Blob 再做实际完整性检查。

`.musecanvas` 生产容器 v1（从 v0.1 技术验证移植，但早期 POC 文件未对用户承诺生产兼容）：

```
[8B ASCII MCANVAS + NUL]
[4B little-endian version=1]
[4B little-endian UTF-8 JSON manifest 长度]
[manifest JSON (<=2MiB)]
[record-1 的原始素材 bytes] [record-2 的原始素材 bytes] ...
```

manifest 严格使用 `{format:'MuseCanvas',version:1,project,editor,assetRefs,records}`。assetRefs 保存每个 Project.assets 项对应的 id/hash/MIME/长度；records 保存唯一 hash/MIME/长度；素材 payload 按记录顺序拼接，真实 dedup，所有工程声明素材（包含本地生成的内置演示音频）都有真实 bytes。Renderer 本身的已编译内置场景代码/艺术资源依赖兼容 app build，工程容器不含可执行脚本、未许可的用户音乐外传服务或第三方地址；这不是可运行 HTML 卡片（P1另有输出）。工程文件可导入编辑/保存为新 ID，不能覆盖当前工程。文件限制：整包256MiB、单素材64MiB、最多96项、manifest 2MiB；拒绝额外字段、巨大/超深/非有限JSON、危险原型字段、截断/尾部多余数据、重复/缺失/未引用 payload、magic/版本不支持、SHA或MIME不符、未支持模板。SHA-256 校验完整性，不作为作者身份或数字签名保证。`readProjectFile` 无 IndexedDB 写操作；`importProjectFile` 仅返回候选新副本，UI完成检查后再由用户本地保存。

## 4. 可复核测试与结果

Scope：Dot Cloud 真实 Chromium Headless 158，真实 IndexedDB、真实 Browser PNG/WAV 解码、生产 WebGL2 Renderer/PNG exporter，全部测试媒体为程序生成的合成图片/音频（无用户私人媒体）。

- **23/23** project Vitest 实际通过（包括根 ValidationContext 对 inactive template/effect 的拒绝、魔数/版本、hash/dedup、异常 JSON、额外/截断内容、图片头安全、无 IndexedDB、AbortSignal、editor analysis flag 旧值兼容）。
- **4/4** 核心实际 Chromium browser case 组通过，每组含多项真实断言：
  1. manual rev0 + auto rev1，真实图片/音乐 153,767B；跨修订2个 Blob，portable file 实际资产校验与完整数据回传，新 Project ID，不覆盖原项目；单字节篡改拒绝。
  2. 真实页面 reload 重开 rev1，保存/恢复 timeSec=1.15、选中 rain、analysisEnabled=false，真实已保存素材 SHA 匹配。生产 Renderer 实际导出 PNG 480×270 的 before/after 文件 SHA **75b7555d0816d9f15b7203dc3d9ae4d1ac5b40bba48ef45731cd4d337086ab72 完全一致**（123,949B），不以静态占位图替代实际恢复渲染。
  3. 两个并发 CAS 保存同预期 rev1：一个实际 rev2，另一个 conflict；陈旧预期与相同 revision 不同内容被拒；同 revision 明确 manual 保存更新编辑位置；真实 IDB `blobs.put` 成功后注入 AbortSignal，事务完整回滚、此前 head/修订/Blob 数量不变。再次保存 rev3 后人为删除最新图片 Blob，实际 open 返回 missing-asset，恢复实际旧 rev2 独立副本，原工程不被覆盖；删除原工程仍保留副本共享的两个素材，删除最后引用工程后回收全部 Blob。
  4. 连续保存 rev0–8，实际 IDB 保存修订 `[0,3,4,5,6,7,8]`，最新6 + 手动检查点0；共7个唯一素材 blob，不保留过时无引用数据；显式删除后 GC 全部。
- **quota 错误路径：真实事务故障注入通过，但未验证真实物理磁盘/配额耗尽。** Chromium CDP `Storage.overrideQuotaForOrigin` 在隔离浏览器与临时 persistent profile 皆显示 quota override active（约70 KiB，甚至1字节），然而 `navigator.storage.estimate()` 仍报告数 GiB，实际 800,000B IndexedDB blob 依然写入成功，因此不能声称实际空间耗尽验收。独立测试在真实 `blobs.put` 第一次写入成功后、第二次写入注入 `QuotaExceededError`（仅测试 harness，无生产注入逻辑），生产返回 typed quota 提示，真实事务回滚先前已写 Blob、head不变 rev0，实证错误路径。真实存储空间耗尽仍需后续设备环境测试。
- 核心浏览器日志：0 页面错误，0 外部请求。未实测物理断电、所有浏览器/私人模式、跨设备迁移实际用户数据，不宣称浏览器保存永不丢失；请用可编辑 `.musecanvas` 主动备份。

复现：

```bash
npm exec -- vitest run --config tests/project/vitest.config.ts
python tests/storage/browser_actual.py --chromium /path/to/chromium
```

`tests/storage/storage-summary.json` 保留本轮核心实测摘要；`tests/storage/evidence/`（git ignored）保存原始浏览器日志、quota persistent 试验记录。最终独立 QA 另通过真实 Editor UI 的保存、自动保存、最近工程、工程文件导入/导出和错误防回归验收；此技术 harness 不代替用户入口验收。
