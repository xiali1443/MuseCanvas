# v0.4 双月星穹 — Two Moons
**状态：用户明确确认 v10 最终写实双月银河艺术方向。** 新 stable 模板 ID two-moons；旧 v1–v9 破碎/撞击静态概念完整保留，只作为方向探索，不再激活。真实独立模块已完成、8/8离线单元测试通过，第二轮视觉精修之后独立实际 Chromium WebGL2 验证22/22 draw PASS，待从正式产品入口独立QA后整入。与#05原创厚涂星夜海岸保持显著艺术区分。

## 实现与真实资源
- 新模块 src/scenes/two-moons/index.ts，使用共享 SceneModule、SceneFrame、PreparedScene 接口。没有改其他模块或集中注册。
- 4张单独由内置 imagegen 定向原创的静态资产：天空银河无月无地；原底部盐地远山及一位微小背影（真透明上半场）；近/远两张不同 crater/月海的完整圆盘正面独立纹理（真实alpha外部）。来源、尺寸、hash、alpha计数见 src/assets/scenes/two-moons/manifest.json。实际代码完全不加载完整概念图；前景固定保持人物与地面空间关系。
- MoonPair 真实近远各自尺寸、周期、相位（时间/seed纯函数），全月形状完整且显著大小有别、相互保持负空间、不接触。独立 shader 用每像素解析球面法线 sqrt(1-r²)、不同光入射方向产生实际月相；真实遮挡天空；使用独立近、远源纹理与有限天平动，对月面小幅旋转/投影采样。不是伪造遮片，也不声称完整背面3D地球物理或天体动力学模拟。
- 对月相暗面实现柔和 Earthshine 似暗部照亮；小幅球面相位和局部月光强度随真实时间、同一项目音频响应受控。月球材质强调真实地形纹理而非巨幅亮闪、无碎片/爆裂。
- 银河本底图保留大量原始高保真星点；片元在斜向银河带内增加独立局部轻柔扰动/辉光，禁全图大幅warp；动态点星单独 GPU geometry 和固定 seed，星点大小/亮度/相位/色温各自确定性，soft radial glimmer，局部正常音频调制小，不整屏脉冲。质量档降低实际点数量。
- 地面独立真alpha图层、锚定画幅底部，人物保持可见，轻微局部盐地反光，不漂浮整块地面。天空和地景分别按画幅 fit/reframe，完整月面按比例重新布局；不是裁剪整幅概念，也不把月亮变成椭圆。
- 真实控制：星穹色调、银河辉光/星云流动、动态星光数量/星光微动、双月视尺寸/月相阴影/游移速度/月面天平动/月面亮度、地面微光、音乐响应；各作用实际 shader/geometry。reduced 内生 motion冻结并排除音频调制，项目 authored keyframes/mappings 仍由中央合同管理。

## 开发验证
tests/renderer/two-moons.test.ts 8/8 PASS：stable ID；近远不共轨、实际表面libration；light direction单位向量和相位真实变化；各画幅/seed/极限时间/size下完整圆盘无遮挡边界、彼此负空间；速度零与天平动零门控；低动态、静音/音频门控；前景保留微小背影；真实动态星数量和 indexed seed稳定。严格 vue-tsc typecheck PASS。离散采样不是数学全时域证明。
experiments/renderer/two-moons/verify.py 真实场景模块+生产 LayerCompositor 独立浏览器检查。第一轮真实开发时检出 GLSL 保留字 flat 导致 ground fragment compile 失败（GL1282），修正为 saltMask 后重跑22 draws PASS；肉眼看图发现月面偏灰、暗面灰轮廓、光晕偏显，第二轮在真实球面相位基础上改更柔和偏盈凸、亮面微增、冷暗面和更窄微光晕，实际重新22 draws PASS。首轮证据保留 initial/。最新 verification.json 和 landscape/later/portrait/square/param-lunarPhase/loud/reduced.png 为真实场景输出，不是设计概念。验证真实每个参数像素变化、时刻跳转回归、音频 gate0 高低完全同一hash、reduced不同时间与高feature完全同一hash、低质量真实星点减少、0 GL errors、0 page/console errors和0外部请求。音频fixture是显式合成特征非音乐，实际音乐需要产品集成QA；comfort记录像素实际差别，不作为人体舒适度或硬件FPS证明。正式产品接入后需从真实用户入口独立 QA，不能以独立实验作为完整产品验收。

第二轮实际标准横幅：10 draw calls（含通用合成）、18三角面、94个实际动态星点（低品质40）；两月为独立投影圆盘。t3.7 hash b7d57ba7 → t19.3 98d31c69 → 回t3.7 b7d57ba7；合成高音频特征 f0f746dd；关响应后高低 b7d57ba7；reduced 两个时刻 bd05b313。默认音频响应 .25 的合成全1特征相比全0，实际平均RGB绝对变化仅0.05225/255、无任一颜色通道变化>12/255的像素，说明默认响应非常轻微而真实；不宣称明显音乐同步或实机舒适度，用户可通过实际描述符/合同映射提高局部响应。竖版和方形均完整两月及人物可见。静态原画与实际动态截图分别归档。

## v0.5 C2 → C3 银河流动极值修复
独立 C2 正式产品581×327、seed0x631a、balanced normal 静音，t3.1/6.2 的 galaxyDrift 0→1 全图 MAEByte .02929/.04458、银河 ROI MAE .05262/.08036，已有真实细微变化，但全图任一RGB通道>2byte像素覆盖为0，未达到事先门槛 >.0005 且 MAEByte>.005。用户需要控制可见，不把初测当通过。
仅对大于批准默认.40的参数采用连续smoothstep额外 pass：对同一真实 sky 源纹理两次9邻域低频取样（原位与沿银河带小幅缓慢偏移），色差只混入银河band/核心范围，保护亮星并限制每线性颜色通道±.004，差值增益.35。其余原始锐星、独立星点、双月和地面不被推移；不是整屏UV warp或新增亮闪。≤.40及reduced完全跳过新增pass（原默认构图保持）。实测前仅CPU源色分析用于收敛强度，并非实际 WebGL 结果；正式独立C3复验仍须使用相同门槛。新增9/9离线单测通过、严格typecheck通过；针对性实际脚本 experiments/renderer/two-moons/verify_galaxy_drift_c3.py 对齐原视口、seed、时间、质量、银河及地面ROI，并要求旧默认1280×720 hash b7d57ba7保持和reduced高值静止。待GPU放行运行。

C3 定向真实开发复验 PASS（Chromium WebGL2 + 生产 LayerCompositor，同视口/seed/时点）：t3.1 全图 MAE .193978、>2覆盖3134/189987=.01649587、银河ROI MAE .384128 /覆盖 .03644637；t6.2 全图 MAE .221468、4416/189987=.02324370、ROI .456391/.05430914。均超过原独立门槛 .005/.0005；两时刻全图最大单通道差仅7byte，地面ROI >2覆盖0/最大2byte，月球、星点实际几何diagnostics完全同，目视保留原双月构图、只在银河可见细微流动。默认旧输出 b7d57ba7 精确不变，reduced 高drift不同时间和高音频 hash 5c85aa6b 精确相同。0 GL/page/console/remote。原始实测文件 experiments/renderer/two-moons/v05-c3-galaxy-drift/verification.json 与4个真实极值PNG；独立产品 C3 仍待 QA 按相同条件复验。

## v0.5 C3 → C4 星光微动稀疏局部修复
独立C3银河修复已通过正式产品，默认14帧SHA一致。C3 后续真实参数检查星光微动 starTwinkle 0→1，实际已有36/31个像素>2、30/24分离星簇，峰值仅11/12byte，没有达到事前稀疏验收 count≥12、peak≥15、components≥3或largest≥10。只增强 user explicit 高端 .5以上平滑 ramp，选取本来较亮的真实独立星点，根据原强度权重叠加原慢相位同频亮度幅；封顶亮度系数[.58,1.42]，默认.38及≤.5精确跳过，星点位置/尺寸/数目、相位频率、月亮、银河和整屏光线完全不改；reduced冻结无调制。星点仍慢变化，不新增快速闪烁。
实际开发C4定向验证同581×327、seed0x631a、balanced normal静音、t3.1/6.2：实际星光极值分别53像素峰22、36个8邻组件；44像素峰22、31个8邻组件，均满足原稀疏 gate（广域覆盖不要求也未伪造为通过）。实际星点几何/两月diagnostics完全同，原1280×720默认hash b7d57ba7 exact，reduced高twinkle两个真实时间和音频hash5c85aa6b exact，0 GL/page/console/remote。10/10离线单测与严格typecheck。真实4极值PNG、验证JSON和脚本 experiments/renderer/two-moons/{v05-c4-star-twinkle,verify_star_twinkle_c4.py}。独立QA待正式C4入口按原门槛复验。

## v0.9 C3 → C4 第三独立地景反光动态（CPU修复，待正式T2）
最终 T2 更严格地以真实 PCM 两段（t3.16 / 26.4）及 terrainGlow 0→1 的时间差与作者差分差分检查独立地景。C3 参数极值本身已真实可见：地面目标 MAE .8338/.8541、>2 面积 .13627/.13690，参照大月0；但高值跨时序地景 MAE .04645、>2面积0，作者 DID MAE .08302、>2面积0，未通过原预设 target MAE>.005 / >2byte面积>.0005 与作者 DID 对大月独立性 1.15×的门槛。不能把静态参数可见当成动态验收。
C4 只在用户明确提高 terrainGlow 到>.32时，平滑引入补充盐滩反光。保留原 ground 原位取样和 glint 表达式；terrainReflectionState 使用 smoothstep(.32,1)、纯 absolute time×.115 主相位（约54.6秒周期）、第二波同相位×.62 更慢，reduced=0时不执行。补充反光按已有地表UV盐滩 y≈.074、亮度/矿物表面、x>.29（避开人物的主要位置）选择，两个连续宽缓sin反光带在固定源纹理上局部变化，系数 .08 且每线性RGB通道限.018，只是原地形反射光，不移动图像、人物、银河或双月，不增加PCM特征依赖。源纹理、地景构图、星月、原默认值.32及以下未改变；新增shader branch默认/低动态跳过，逐像素保持须正式独立C4验证，不在CPU阶段宣称已实证。
新增CPU状态单测：≤.32为{0,0}、高端ramp单调有界、同时间可复现、跨时序phase实际变化/周期>50秒、reduced高值冻结、audioResponse0两PCM输入的原生音频门控和补充状态相同。11/11单测、严格v0.9 typecheck通过。
幅度选择仅做CPU原始地景色彩/双线性近似估算（非WebGL、不含mipmap/合成、PCM低值简化1/0），对应QA真实507×285 ROI x25:491,y242:276（normalized .05,.85,.97,.97）、t3.16/26.4：高端时序估算 MAE .42644，>2面积 .086657，峰6.01byte；DID估算 MAE .42031、>2面积 .083943、峰5.64byte。据此选较克制 .08，未降低原独立验收门槛。可复现脚本及CPU估算JSON experiments/renderer/two-moons/v09-c4-terrain-glow/{estimate_cpu.py,estimate.json}。C4正式全实际T2独立重跑仍必须完成。此阶段遵守root CPU-only/GPU独占安排，未开GPU或浏览器，未提交Git。

## v0.9 C3 → C4 T3 真音频弱条件局部补偿（CPU完成，待正式实际复验）
独立严格 T3 真实32秒PCM在507×285产品画布同帧 audioResponse 0→1：低能 t3.16全图 MAE .03725/>2面积0，大月ROI .20619；纯6000Hz高频全图 MAE .00114/>2面积 .0001384；真实强节拍源全图 MAE .05357/>2面积0、大月ROI .18713，均未达既定全图 MAE>.005且>2byte面积>.0005、亦需至少一个声明ROI同门槛；peak与绝对静音实际通过。C3原帧之间 high-vs-low .03804/.0001107、peak-vs-low .10105/.00001384 也不足区分。不降低原门槛，不把真实但太微弱的C3结果写成验收成功。

修复只在用户明确提高 audioResponse 到>.25时 smoothstep渐启，三条信号仍来自生产真实音频分析已净化特征：①弱真实低band采用低信号soft-knee，较强bass逐渐撤补、low≥.75精确额外0，在近月已照亮月面/真实regolith局部增益，峰值系数不超过.085、不改双月位置/大小/阴影几何。②仅优势明显的真实高band映射原银河纹理沿银河带的局部银辉，及已有实际较亮星点亮度（不加星/大小/频率/整体闪屏）；非优势高band端额外0。③真实analyzer beatPulse/onset与实际可闻low/mid和energy carrier同有才柔微增亮近月lit rim，cap .035，不创建任何自动节拍、额外频率或全局光。原 audioResponse≤.25（含默认）、0、reduced、真静音新增三个accent=0，原渲染与audio gate表达式保留；此前 terrainGlow独立高端T2修复完全保留且地景本次不参与新音频补偿。

离线调用项目生产 analyzePCM/sampleAt 可复现诊断了独立QA原真实WAV（不是从运行中偷读或冒称独立UI测到的状态）：t3.16低能energy .267006/low .221557、纯高energy .999969/high .999968、strong-beat low .191537/mid .323380/pulse .975489/onset .921366；peak low .807932、high占比非优势、pulse0。因此对应新增系数 near low .055137、dominant high galaxy .080357、beat near low .052259 + lit-rim .034142；原已通过peak补偿三个都是0。新增纯函数CPU单测对照实际diagnostic值、真实强节拍必须可闻载体、输入zero/reduced/author0和.25、峰值不变，12/12及v0.9严格typecheck PASS。

幅度选择另以原独立QA真实捕获PNG做CPU局部乘光近似；不合成/保存任何假截图，未运行GPU，未模拟high亮星额外增幅或实际linear framebuffer/mipmap细节，以下全部是设计估算，不是新产品测试。t3.16 low/high/beat vs0 全图估计MAE .138515/.142418/.171651，>2面积 .030672/.010852/.029607；high-vs-low .267917/.041039，peak-vs-low .107289/.006727，strong-beat-vs-low .041842/.001765；t6.16同样按估算越过原门槛。证据：experiments/renderer/two-moons/v09-c4-audio-accent/{estimate_cpu.py,estimate.json}（包含原WAV SHA、离线feature数值与旧真实图像指标及明确estimated字段）；需冻结C4后独立真实T3复验所有5条件、条件差异/默认/0/reduced/静音/画面舒适度，CPU设计估计不可替代。本阶段不打开GPU或浏览器，不stage/commit/push。
