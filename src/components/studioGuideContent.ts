/** Help copy for capabilities verified in v0.3; later milestones may add
 * sections only when the corresponding actual product entry is available. */
export type GuideSection='workflow'|'keys'|'projects'
export type GuideStep=Readonly<{number:string;title:string;description:string;hint:string;icon:'image'|'layers'|'key'|'export'}>
export const GUIDE_STEPS:readonly GuideStep[]=[
 {number:'01',title:'先选一幅画面',description:'从你自己的图片开始，或选择已开放的动态场景。音乐可选；完成分析后，部分场景和特效可响应真实音频。',hint:'入口：开始创作 → 选择素材 → 进入编辑器',icon:'image'},
 {number:'02',title:'让画面拥有层次',description:'图层从下向上合成。添加图片、文字或动态特效，在画布上选中并拖动；也可将单张本地图片拖入画布。右侧可调整位置、大小、色彩与参数。',hint:'入口：图层 / 特效 / 属性',icon:'layers'},
 {number:'03',title:'沿时间塑造变化',description:'定位时间轴，在属性的菱形按钮或时间轴中添加关键帧。移动至下一时刻再次修改该属性，播放可见真实插值。循环区间可设置开始与结束秒数。',hint:'选择图层 → 时间轴 → 关键帧',icon:'key'},
 {number:'04',title:'带走作品，也保留工程',description:'先保存可继续编辑的工程，再导出实际画面。工程文件包含创作数据和本地素材；静态和动态媒体文件则用于观看和分享。',hint:'保存工程 / 下载工程文件 / 导出',icon:'export'},
]
export type ShortcutHint=Readonly<{keys:readonly string[];alternate?:readonly string[];action:string;scope:string}>
/** Existing, actual handlers only. Keyboard controls added later must be
 * enabled in the editor before appearing here, not advertised speculatively. */
export const GUIDE_SHORTCUTS:readonly ShortcutHint[]=[
 {keys:['Ctrl','Z'],alternate:['⌘','Z'],action:'撤销',scope:'编辑器 · 不覆盖文本输入的撤销'},
 {keys:['Ctrl','Shift','Z'],alternate:['⌘','Shift','Z'],action:'重做',scope:'编辑器 · 非文本编辑状态'},
 {keys:['Ctrl','S'],alternate:['⌘','S'],action:'手动保存工程',scope:'编辑器 · 非输入框、非拖动或弹窗状态'},
 {keys:['空格'],action:'播放或暂停',scope:'焦点位于画布，非手势状态'},
 {keys:['Delete'],action:'删除已选未锁定的非场景层',scope:'焦点位于图层选择按钮或画布'},
 {keys:['Shift','单击'],alternate:['Ctrl / ⌘','单击'],action:'增减所选图层',scope:'画布或图层列表'},
 {keys:['方向键'],action:'微调 1 个逻辑像素',scope:'焦点位于画布'},
 {keys:['Shift','方向键'],action:'微调 10 个逻辑像素',scope:'焦点位于画布'},
 {keys:['Alt','拖动'],action:'暂时关闭移动吸附；图片角点允许自由缩放',scope:'画布手势'},
 {keys:['Shift','旋转'],action:'按 15° 吸附旋转',scope:'已启用吸附的旋转手势'},
 {keys:['Esc'],action:'取消未完成的画布或时间轴拖动',scope:'仅当前手势，不抹去已保存编辑'},
 {keys:['← / →'],action:'移动关键帧 0.05 秒',scope:'焦点位于时间轴菱形'},
 {keys:['Shift','← / →'],action:'移动关键帧 1 秒',scope:'焦点位于时间轴菱形'},
 {keys:['Delete / Backspace'],action:'删除当前关键帧',scope:'焦点位于时间轴菱形'},
 {keys:['方向键'],action:'调整面板尺寸',scope:'焦点位于桌面分隔线'},
]
export const GUIDE_PROJECT_NOTES=Object.freeze([
 {title:'保存与下载是两件事',description:'保存把可编辑作品写入当前浏览器的本地工程库。在顶部下载工程文件可获得 .musecanvas 备份，之后在首页打开工程，即使换一个浏览器也能重新导入。'},
 {title:'最近作品与恢复副本',description:'打开最近作品会重新校验工程与素材。恢复副本尝试读取此前有效版本并创建新的工程，不覆盖原作品。如果保存冲突，可选择保存副本。'},
 {title:'音乐与画面仍属于你',description:'本地素材和音频分析在浏览器处理；清理该站点的浏览器数据会移除仅保存在这里的工程。大工程建议及时下载独立备份。'},
 {title:'减少动态与纯净预览',description:'减少动态会抑制预览和按该设置导出的部分运动效果；纯净预览只隐藏编辑选框，不修改工程内容；5% 安全区供构图参考，不进入导出。支持的浏览器还可切换真正全屏预览，按 Esc 退出。'},
] as const)
