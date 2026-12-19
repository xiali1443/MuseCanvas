# 流动的星夜 · Starry Reverie

**历史 v1.0 / v6 画作及浏览器证据：** 用户曾确认 v6 原创厚涂海岸星夜。该主题使用新 stable ID `starry-reverie`，旧 `digital-echo` 为已放弃的历史探索，不能混入正式模板。当前独立场景模块已实现；初版及最后小幅天空流动增强/水面衰减调优版的真实独立 WebGL2 浏览器复验均通过。是否列为正式可运行模板由中央集成与独立 QA 决定。

## 实际美术与动态

- **原画：** `design/template-concepts/v6/05-starry-reverie-coast-B.webp`（1672×941，用户选定静态原创厚涂致敬，不是历史原画、非外部授权素材）。仅使用这一张色彩源图。
- **数据层：** `src/assets/scenes/starry-reverie/{motion-map,light-composition-map}.png`，离线结构张量/手工流线/11组星环中心和山脊遮罩，原图及精确数据层 SHA256：`maps.json`。生产只加载本地资产，不生成或播放 AI 视频。
- **实时渲染：** `src/scenes/starry-reverie/index.ts` 的 `sceneModule` + 一个独立 linear RGB 全屏 WebGL2 quad；天空切向双相 UV 局部流动，星环基于实际原画金色颜料的独立柔和亮度呼吸，水面局部波光；保留村屋、树、岸线、小船不动且无全幅缩放旋转。真实 low/mid/high 与 onset/beat 特征限幅映射响应，不用虚构音频；响应0令原生音乐反应关闭。绝对时间+seed确定、可 seek；reduced 为固定构图静止图。
- **画幅：** 16:9 保留完整定稿；1:1、4:5、9:16 以不同的天空与港湾真实源域对应原画山脊透明遮罩重构，非裁切/压扁整张图。竖版生成尝试被输出安全系统拒绝，本模块以可审计代码实现画幅重构，无额外生成图。
- **参数：** 天空笔触流动及速度、星环呼吸、海面波光、音乐响应。quality 高/平衡/低在给定画布像素时运行同一轻量着色器，保证姿势和像素语义一致；实际清晰度、输出像素由中央编辑器/导出设置管理。

## 验证与限制

`npm test -- tests/renderer/starry-reverie.test.ts` 7/7；全项目 `npm run typecheck` 通过；原图/两数据纹理 SHA256 匹配。历史首次 WebGL2 实测 `experiments/starry-reverie/verification-initial.json` 包含真实输出哈希、多画幅截图、实际 FFT 处理原生 demo PCM、三个独立控制区域与 155,733 个保守静止区零变化像素、零 GL/页面/控制台错误、全部纹理/几何释放。最终真实独立复验于 2026-12-18 20:17 UTC 完成，**32 次真实渲染全部 PASS**，证据 `experiments/starry-reverie/verification.json` 包含精确源码/资源 SHA256、每帧输入/哈希、真实音频特征、像素统计。具体：

- 16:9、1:1、9:16、4:5 保守静止域分别 155,733 / 91,304 / 161,702 / 93,638 像素，均零变化；正常两帧天空 262,135/263,277、水面 50,309/50,429 像素产生变化。单独启用天空、星环、水面控件，其他区域不变。二次截图目视确认宽/竖构图与原画风一致。
- t1.35→4.25→1.35 的 hash 为 eb456641→b40f99af→eb456641；相同实际画布尺寸、相同时间的 high/low/balanced 输出一致。reduced 跨时间、种子、最大音频逐像素相同；音乐响应0时最大音频与静音相同。真实本地 demo PCM 经分析器得到实际特征，同一时间画面不同于静音。
- 最大音频全图亮度均值差 0.167/255，逐像素绝对亮度差均值0.798/255；这是两帧离散对比，不是完整时域闪烁安全证明。无全屏闪动的艺术表现目标得到该样本支持。AbortError 正确，零 GL、页面、控制台错误，纹理/几何资源释放均0。
- 实测包含画布 readback 的 960×540 五次热帧耗时中位数84.3ms，1920×1080 三次359.4ms；SwiftShader 软件渲染，不作真实硬件帧率保证。

复现指南和实际图像证据路径详见 `experiments/starry-reverie/README.md`。软件 SwiftShader 开发环境不是 Windows/物理 GPU，不声明真实设备 FPS 或未实测导出表现；模块独立验证也不能替代正式应用端独立 QA。所有静态美术历史保留。


## v1.1 / D 选定新构图（真实候选 QA 待验）
用户选定 D「星夜·湖上沉浸」，在 v1.1 分支完整迁移其原始静态 PNG，并更新唯一星夜目录卡片和场景源。旧 v6 画作/映射历史保留。
- 当前新视觉/脚本源：`design/template-concepts/v11/05-starry-reverie-lake-D.png`（1672×941）；`src/assets/scenes/starry-reverie/maps-v11.json` 保存 SHA256、21组星晕和新月固定内部半径。新 sky/water mask、柏树、尖塔与三条船的保守保护区来自对 D 的真实像素标注。
- 真实可感运动的新方向场为单采样连续位移，局部流形沿两条 S 形笔触、独立慢星晕呼吸、透视近/远蓝金水波，无整体相机运动。参数键/范围/默认值保持相同。
- 窄幅采用新月天幕和中央村落/湖面独立均匀尺度，D ridge+spire matte 相接，旧 skyline 绝不复用。
- 复现 authoring `experiments/starry-reverie/build_maps_v11.py`；CPU 同 D 算法差分和四比例近似、真实图像语义遮罩及待验 GPU 门槛见 `docs/qa/v1.1-starry-motion-plan.md`。历史 v1.0 实测数据不冒认 D/v1.1 通过。
