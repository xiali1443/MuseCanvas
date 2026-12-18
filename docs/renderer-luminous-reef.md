# v0.4 Luminous Reef · 深海来信 / 夜海生灵
**状态：用户已确认精简海生生物方向，真实独立模块已完成。** 首轮实际开发验证 18 次 WebGL2 draw 全通过；第二轮视觉精修之后真实 WebGL2 21 draws 全通过。不代表 v0.4 已进入正式产品或完成独立验收。C3 legacy whale 保持 v0.2/v0.3 读档语义，后续由整合器将新 stable ID luminous-reef 作为新场景加入。

## 原画与实时组成
用户明确不希望过多动物。参考 design/template-concepts/v6/01-ocean-luminous-life-refined.webp，实际 3 个独立静态原创层（见 src/assets/scenes/luminous-reef/manifest.json）：
- 原画 environment.webp 1672×941 无任何动态主体；固定水底礁石、静态珊瑚和原色水面。shader 仅于顶部水纹区域受时间和动态水光强度调制，额外散射极轻微，非整幅图扭曲。
- 单魟 RGBA 2172×724，真alpha、两翼与身体完整；85×29 分区网格真实 vertex buffer。翼尖随左右独立相位，头/体基本稳定，尾线从随网格同变形的实际锚点生成40采样的曲带，后半段有独立相位摆动。
- 单水母 RGBA 1199×1312，真alpha外形但半透组织的原始alpha大部分接近不透明；Shader 真正处理组织透射和深度衰减。近景 43×53、远景33×41 两套实际纹理网格，倾斜 bell 独立舒缩和口腕逐段滞后，触须锚定伞缘并生成不同相位及长度的多段细曲带。
- 真实 instanced quad geometry 小鱼同向弧形队列，片元鱼身/叉尾/鱼鳍/眼点/侧线和反光；默认 balanced 12尾，无白块点。quality low 减少数量（不改变魟或两个水母存在）。
- 2小簇海葵以实际柔性透明曲带从固定根部生长，末端软粒子/触手波动，局部金色光核，非动画整图。动态水光和微小的浮游实际 points，不增加大型动物。横竖方三种比例分别布置完整主体和深度关系。
- Live rendering 始终同一 PreparedScene.render(gl,frame)、绝对 timeSec、seed、context资源独享，使用生产 linear premul compositor，真实 params 描述符。所有时间 seek 可复现、audioResponse=0 排除原生音频响应、低动态冻结内生演出；合同求值仅在中央执行。

## 验证
tests/renderer/luminous-reef.test.ts: 8/8 PASS。真实 GPU mesh 顶点数组 A→B→A 一致、两翼相对中心不同变化、独立尾部锚点、近/远水母不同相位、伞与口腕非统一缩放、4 seeds × 8 time samples 最大幅度真实三角面有向面积均>1e-6（离散采样，不声称全时域证明）、音频关闭/低动态、宽屏/正方/竖屏主体安全包络、鱼群真实数量和海葵根固定。
experiments/renderer/luminous-reef/verify.py: 真 Chromium WebGL2 + 生产 LayerCompositor + 新场景真实模块，不是另写的视觉样例渲染。首轮真实原始截图 .../initial/{landscape,later,portrait,square}.png 与 initial/verification.json 保存。18 draws PASS：t3.1→9.4→3.1 hash复现，真实音频feature高低（synthetic feature fixture）画面改变，门控关闭时逐像素相同，reduced不同时间/高feature相同，主要参数改变像素，横竖方截图均已检查、无 GL/页面/控制台错误、无外部远程请求。仅软件GPU开发验证，不测真实设备硬件FPS，不代表产品入口独立验收。
视觉初审发现非常细的触须在亚像素时呈虚点、海葵更接近瘦线束、手机鱼偏大；第2轮已改软带最小像素宽度与alpha补偿、海葵肥厚曲带／柔和端珠、鱼尾叉形与深色体积、手机鱼群重新布置。二轮真实截图及 verification.json 更新完成，仍保留 initial 首轮。21 draws PASS，新增 mantaGlideSpeed、jellyDrift 实际变化和低质量 draw cap 校验，fish/plankton 密度=0 的实际数量均为0。横版尾线和触须连续、海葵更像柔性实体、水母透射层和两种画幅主体清晰；竖版鱼群变小并独立右侧布局。原始及修订图像是实际截图，不是概念图。

## v0.4 C2 → C3 定向修正（浮游粒子极值可辨性）
独立 C2 产品 QA 在真实 581×327 编辑器画布、seed=0x631a、静音 normal/balanced、t3.1/6.2、planktonDensity 0→1 时，已确证分别45/47个分离的正向发光簇，但任一RGB通道变化>2 byte的像素覆盖率仅约0.000295/0.000311，未达事先独立门槛0.0005；这是真实控件但极值太细小，不冒称 C2 通过。根要求不改变默认构图而提升极值可辨性。
修正范围只在 luminous-reef 的点群数量与软粒子属性：密度≤0.5继续原公式，默认.25 balanced=16，低质量9；密度0.5→1的 smoothstep 平滑增加独立实际点，max balanced64→128、high90→160、low36→72；在最大密度点直径×1.36、alpha×1.24（全音频极限仍 <.70）且原 indexed 坐标/相位/慢运动保留，zero无粒子，魟/水母/鱼/海葵和图像完全没有改动。新增回归使几何单测9/9 PASS，typecheck PASS。针对性开发验证使用 experiments/renderer/luminous-reef/verify_plankton_c3.py（实际模块+生产合成器），独立产品C3验收仍由QA完成。

C3 定向真实开发复验 PASS：581×327、seed=0x631a、balanced静音 normal；t3.1 极值差 MAEByte=.02033999、>2byte覆盖200/189987=.00105270；t6.2 MAEByte=.01894516、210/189987=.00110534，均超过 QA 原事先门槛 .005/.0005（未改变阈值）。原 1280×720 默认帧（seed42/time3.1）hash **27d644c** 精确相同，默认仍16真实粒子。实际极值帧肉眼检查仅新增细小软发光浮游，主体构图、亮光及其他生物不变。0 GL/page/console/remote errors。原始证据 experiments/renderer/luminous-reef/v04-c3-plankton/{verification.json,t3.1-density-0.png,t3.1-density-1.png,t6.2-density-0.png,t6.2-density-1.png}。独立 C3 实际产品 QA 尚需复验，不能以此替代。
