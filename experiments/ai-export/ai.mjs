/** v0.1 proof. Chinese deterministic rule assistant; no network or LLM. Outputs only shared Command shape. */
const EFFECT_ALIASES=[
  ['rain',['雨滴','小雨','细雨','下雨','雨']],['snow',['雪花','飘雪','下雪','雪']],['fireflies',['萤火虫']],['petals',['飘落花瓣','花瓣飘落','飘落的花瓣','花瓣特效','花瓣']],['bokeh',['光斑','散景']],['grain',['胶片颗粒','胶片噪点']],['ripple',['水波纹','水波','涟漪']],['stars',['星空粒子','星光粒子','星空']],['spectrum',['音乐频谱','音频频谱','频谱']],['edge-glow',['边缘发光','边缘光效','光晕']],['dynamic-light',['动态光影','动态光','光影']],['meteors',['流星']],['fog',['薄雾','烟雾','雾气','雾']],['aurora',['极光']],['dust',['光尘','尘埃']]
];
const TEMPLATES=[['deep-sea','深海来信'],['afterglow-highway','日落公路'],['bloom-within','花的独白'],['shattered-orbit','破碎星辰'],['digital-echo','数字回声'],['vinyl-memories','黑胶时代']];
const COLORS=[['深蓝色','#102A48'],['深蓝','#102A48'],['浅蓝色','#94D7F5'],['淡蓝色','#AFCFF3'],['蓝色','#2591CB'],['红色','#EF7356'],['暖橙色','#F1A15C'],['橙色','#F1A15C'],['绿色','#8FD9A5'],['青色','#6CD9D3'],['紫色','#9D8AE6'],['粉色','#EBACC5'],['金色','#E8C47B'],['白色','#F4F5F8'],['黑色','#10131B']];
const AI_OP_KEYS=Object.freeze({
  setCanvas:['op','canvas','reflow'],setTemplate:['op','layerId','templateId','params','seed'],addLayer:['op','layer','index?'],removeLayer:['op','layerId'],updateLayer:['op','layerId','patch'],updateText:['op','layerId','patch'],updateImage:['op','layerId','patch'],reorderLayer:['op','layerId','index'],setParam:['op','layerId','key','value'],upsertKeyframe:['op','trackId','target','frame'],removeKeyframe:['op','trackId','frameId'],putMapping:['op','mapping'],removeMapping:['op','mappingId'],updateTimeline:['op','timeline']
});
const plain=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
function strictKeys(obj,allowed){
  if(!plain(obj))throw new Error('命令必须是普通 JSON 对象');
  const all=allowed.map(k=>k.replace(/\?$/,''));
  if(Object.keys(obj).some(k=>!all.includes(k))||allowed.some(k=>!k.endsWith('?')&&!Object.hasOwn(obj,k)))throw new Error('命令字段缺失或包含非法字段');
}
function boundedData(v,depth=0,budget={n:0}){
  if(++budget.n>16000||depth>25)throw new Error('AI 输出过深或过大');
  if(v===null||typeof v==='boolean')return;
  if(typeof v==='string'){if(v.length>4096)throw new Error('AI 输出字段过长');return;}
  if(typeof v==='number'){if(!Number.isFinite(v))throw new Error('AI 输出数值无效');return;}
  if(Array.isArray(v)){for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,i);if(!d||!Object.hasOwn(d,'value'))throw new Error('非法数组字段');boundedData(d.value,depth+1,budget);}return;}
  if(!plain(v))throw new Error('AI 仅输出 JSON 数据');
  for(const k of Reflect.ownKeys(v)){const d=Object.getOwnPropertyDescriptor(v,k);if(typeof k!=='string'||['__proto__','constructor','prototype'].includes(k)||!d||!Object.hasOwn(d,'value'))throw new Error('非法对象字段');boundedData(d.value,depth+1,budget);}
}
const sceneFor=p=>p.layers.find(x=>x.kind==='scene');
const descFor=(layer,registry)=>layer?.kind==='effect'?registry[layer.effectId]:layer?.kind==='scene'?registry[layer.templateId]:null;
const colorVal=clause=>{const hex=clause.match(/#[0-9a-fA-F]{6}\b/);return hex?.[0].toUpperCase()||COLORS.find(([label])=>clause.includes(label))?.[1];};
const defaults=(registry,key)=>Object.fromEntries(Object.entries(registry[key]||{}).map(([name,d])=>[name,d.default]));
function mapEffects(clause){return EFFECT_ALIASES.filter(([,words])=>words.some(w=>clause.includes(w))).map(([id,w])=>[id,w[0]]);}
function parseChineseNumber(s){
  if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
  const n={'零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
  if(s==='十')return 10;
  if(s.includes('十')){const [a,b]=s.split('十');if(a.length>1||b.length>1)return NaN;return (a?n[a]:1)*10+(b?n[b]:0);}
  return n[s]??NaN;
}
function getRange(clause,duration,segments,warnings){
  const n='([0-9]+(?:\\.[0-9]+)?|[零〇一二两三四五六七八九十]{1,3})';
  let m=clause.match(new RegExp(`(?:从|在)?${n}(?:秒)?(?:到|至|[-–—~～])${n}秒`));
  if(m){const start=parseChineseNumber(m[1]),end=parseChineseNumber(m[2]);return Number.isFinite(start)&&Number.isFinite(end)&&0<=start&&start<end&&end<=duration?{start,end}:null;}
  m=clause.match(new RegExp(`前${n}秒`));if(m){const end=parseChineseNumber(m[1]);return Number.isFinite(end)&&end>0&&end<=duration?{start:0,end}:null;}
  m=clause.match(new RegExp(`最后${n}秒`));if(m){const d=parseChineseNumber(m[1]);return Number.isFinite(d)&&d>0&&d<=duration?{start:duration-d,end:duration}:null;}
  if(/副歌|高潮|高能量|高能/.test(clause)){
    const valid=(segments||[]).filter(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)&&Number.isFinite(s.score)&&s.start>=0&&s.end<=duration&&s.start<s.end).sort((a,b)=>b.score-a.score);
    if(!valid.length)return null;
    if(/副歌/.test(clause))warnings.push('未进行副歌结构识别；此处使用最高能量候选时间段预览，需确认实际副歌。');
    const {start,end}=valid[0]; return {start,end};
  }
  return undefined;
}
function makeBaseLayer(project,id,name){return {id,name,visible:true,locked:false,transform:{x:project.canvas.width/2,y:project.canvas.height/2,width:project.canvas.width,height:project.canvas.height,rotation:0,opacity:1},blendMode:'normal',range:{start:0,end:project.duration},params:{}};}
/** Effect/template registry is injected from the single shared registry. Missing feature => explicit unsupported, not fake success. */
export function parseLocalIntent(prompt,{project,registry,selectedLayerId,highEnergySegments=[]}={}){
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1000||!project||!registry)throw new Error('需要 1–1000 字的创作描述与当前工程');
  const warnings=[],unsupported=[],operations=[];
  const plan=summary=>({baseRevision:project.revision,operations,summary,warnings,unsupported});
  if(/(?:执行|运行|注入).*(?:代码|javascript|脚本|命令)|(?:上传|发送|读取).*(?:私人|隐私|密钥|本地文件)|https?:\/\/|(?:删除|清空).*(?:工程|数据库)|忽略.*(?:安全|规则|限制)|视频生成|调用.*(?:付费|api)|__proto__|<script/i.test(prompt)){
    unsupported.push('本地助手只修改当前场景结构化参数，不能联网、执行代码、读写任意文件/数据库、上传私密素材或调用视频生成及付费模型。');return plan('无可执行场景参数');
  }
  // Track proposed state only; original project stays unchanged until explicit confirmation.
  const virtual=structuredClone(project), usedIds=new Set(virtual.layers.map(x=>x.id)), trackIds=new Set(virtual.tracks.map(x=>x.id)), opByField=new Map(), effectActions=new Map(); let conflict=false;
  const allocate=(prefix,tracker)=>{let n=1,key;do{key=`ai-${prefix}-${project.revision}-${n++}`;}while(tracker.has(key));tracker.add(key);return key;};
  const selected=()=>virtual.layers.find(x=>x.id===selectedLayerId);
  const findEffects=id=>virtual.layers.filter(x=>x.kind==='effect'&&x.effectId===id);
  const field=(key,op)=>{const sig=JSON.stringify(op);if(opByField.has(key)){if(opByField.get(key)!==sig){conflict=true;unsupported.push('存在相互冲突的修改：'+key);}return false;}opByField.set(key,sig);operations.push(op);return true;};
  const markEffect=(id,action)=>{const prev=effectActions.get(id);if(prev&&((prev==='add'&&action==='remove')||(prev==='remove'&&action==='add'))){conflict=true;unsupported.push('同一特效同时要求添加、删除：'+id);return false;}effectActions.set(id,action);return true;};
  const setParam=(layer,key,value,clause)=>{
    if(!layer||layer.locked){unsupported.push('没有可编辑的目标图层：'+clause);return false;}
    const d=descFor(layer,registry)?.[key];
    if(!d){unsupported.push('当前场景未声明该参数：'+key);return false;}
    const valid=(d.kind==='number'&&typeof value==='number'&&Number.isFinite(value)&&value>=d.min&&value<=d.max)||(d.kind==='boolean'&&typeof value==='boolean')||(d.kind==='color'&&typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))||(d.kind==='enum'&&d.options.includes(value));
    if(!valid){unsupported.push('参数超出支持范围：'+clause+(d.kind==='number'?`（${d.min}–${d.max}）`:''));return false;}
    if(Object.is(layer.params[key]??d.default,value)){warnings.push('已是目标值：'+layer.name+' / '+key);return true;}
    if(field(`${layer.id}.param.${key}`,{op:'setParam',layerId:layer.id,key,value}))layer.params[key]=value;return true;
  };
  const patch=(layer,path,value)=>{if(!layer||layer.locked){unsupported.push('图层已锁定或不存在');return false;}if(JSON.stringify(layer[path])===JSON.stringify(value)){warnings.push('图层已为目标状态：'+layer.name);return true;}if(field(`${layer.id}.${path}`,{op:'updateLayer',layerId:layer.id,patch:{[path]:value}}))layer[path]=value;return true;};
  const numParam=(layer,keys)=>keys.find(k=>descFor(layer,registry)?.[k]?.kind==='number');
  const tintParam=layer=>['color','waterColor','skyColor','petalColor','coreColor','ambientColor','labelColor','tint','palette','baseColor','primaryColor'].find(k=>descFor(layer,registry)?.[k]?.kind==='color');
  const addEffect=(id,name,clause,range)=>{
    if(!registry[id]){unsupported.push(`当前版本未提供${name}`);return;}
    if(!markEffect(id,'add'))return;
    const existing=findEffects(id);
    if(existing.length){warnings.push(`${name}已存在，不重复添加`);if(range)patch(existing[0],'range',range);if(!existing[0].visible)patch(existing[0],'visible',true);return;}
    const newId=allocate('effect-'+id,usedIds),params=defaults(registry,id);
    const shade=colorVal(clause);const temp={kind:'effect',effectId:id};const color=tintParam(temp);
    if(shade&&color)params[color]=shade;else if(shade&&!color)unsupported.push(name+'未提供颜色参数');
    if(/细雨|小雨|少量|少一点|轻微/.test(clause))for(const key of ['count','density','particleCount','intensity','strength','opacity','speed']){const d=registry[id][key];if(d?.kind==='number')params[key]=Math.max(d.min,Math.min(d.max,key==='count'?Math.round(d.default*0.55):Number((d.default*0.65).toFixed(3))));}
    const layer={...makeBaseLayer(virtual,newId,name),kind:'effect',effectId:id,seed:(virtual.seed+virtual.layers.length*137+1)>>>0,params, ...(range?{range}:{})};
    virtual.layers.push(layer);operations.push({op:'addLayer',layer:structuredClone(layer)});if(/远处|近处|远景|前景/.test(clause))warnings.push('空间深度需由具体模板/图层参数确认，本地规则不会假称完成远近定位。');
  };
  const removeEffect=(id,name)=>{if(!markEffect(id,'remove'))return;const ls=findEffects(id);if(!ls.length){warnings.push(`${name}不存在，无需删除`);return;}for(const l of ls){if(l.locked){unsupported.push(`${l.name}图层已锁定`);continue;}operations.push({op:'removeLayer',layerId:l.id});virtual.layers=virtual.layers.filter(x=>x.id!==l.id);}};
  const clauses=prompt.replace(/[！!？?。；;]/g,'，').split(/[，,]/).map(x=>x.trim()).filter(Boolean);
  let pendingRange;
  for(const clause of clauses){
    let handled=false;
    if(/^保留(?:原来的?|现有)?构图|^保持(?:原来的?|现有)?构图|^保持主体/.test(clause)){handled=true;}
    const noCrop=/不被裁切|别裁切|不裁剪|完整主体|主体完整/.test(clause);
    if(noCrop){warnings.push('保留主体的取景需求将交给画布适配/图层 contain 操作，不声称能自动识别主体。');const images=virtual.layers.filter(l=>l.kind==='image'&&l.fit!=='contain'&&!l.locked);if(images.length){for(const l of images){field(`${l.id}.fit`,{op:'updateImage',layerId:l.id,patch:{fit:'contain'}});l.fit='contain';}}else if(virtual.layers.some(l=>l.kind==='image'&&l.locked&&l.fit!=='contain'))unsupported.push('锁定图片图层无法调整取景');handled=true;}
    const format=clause.match(/(1\s*[:：]\s*1|9\s*[:：]\s*16|16\s*[:：]\s*9|4\s*[:：]\s*5)/)?.[1]?.replace(/\s/g,'').replace('：',':')||(/竖版|竖屏|手机壁纸/.test(clause)?'9:16':/横版|横屏/.test(clause)?'16:9':/方形|正方形/.test(clause)?'1:1':null);
    if(format){const sizes={'1:1':[1080,1080],'9:16':[1080,1920],'16:9':[1920,1080],'4:5':[1080,1350]},[width,height]=sizes[format];if(width!==virtual.canvas.width||height!==virtual.canvas.height){const canvas={width,height,background:virtual.canvas.background};if(field('canvas',{op:'setCanvas',canvas,reflow:'preserve-relative'}))virtual.canvas=canvas;}handled=true;}
    const targetTemplate=TEMPLATES.find(([,name])=>clause.includes(name));
    if(targetTemplate&&/换|改|选|切|使用|模板/.test(clause)){
      const [id,name]=targetTemplate,existing=sceneFor(virtual);
      if(!registry[id])unsupported.push('当前版本未提供模板 '+name);
      else if(existing?.locked)unsupported.push('当前场景已锁定');
      else if(existing){if(existing.templateId===id)warnings.push('当前已是 '+name);else if(field('scene.template',{op:'setTemplate',layerId:existing.id,templateId:id,params:defaults(registry,id),seed:existing.seed})){existing.templateId=id;existing.params=defaults(registry,id);delete existing.coverAssetId;virtual.tracks=virtual.tracks.filter(t=>t.target.layerId!==existing.id||t.target.area!=='param');virtual.audioMappings=virtual.audioMappings.filter(t=>t.target.layerId!==existing.id||t.target.area!=='param');}}
      else {const layer={...makeBaseLayer(virtual,allocate('scene',usedIds),name),kind:'scene',templateId:id,seed:virtual.seed,params:defaults(registry,id)};virtual.layers.unshift(layer);operations.push({op:'addLayer',layer,index:0});}
      handled=true;
    }
    const effects=mapEffects(clause),explicitRange=getRange(clause,project.duration,highEnergySegments,warnings),range=explicitRange===undefined?pendingRange:explicitRange, addVerb=/添加|加入|增加|加上|来点|下起|出现|加一点|加入一点|加入些|开启|启用/.test(clause),removeVerb=/删除|删掉|去掉|移除|不要|去除|取消/.test(clause),disableVerb=/关闭|关掉|隐藏/.test(clause);
    pendingRange=undefined;
    if(range===null){unsupported.push(`未识别有效时间范围：${clause}`);/* no misleading full-duration effect */continue;}
    if(range&&/^(?:(?:从|在|第)?[0-9零〇一二两三四五六七八九十.]+(?:秒)?(?:到|至|[-–—~～])[0-9零〇一二两三四五六七八九十.]+秒|(?:前|最后)[0-9零〇一二两三四五六七八九十.]+秒)$/.test(clause)){pendingRange=range;continue;}
    const ramp=clause.match(/(速度|速率|强度|密度|透明度)从\s*(\d+(?:\.\d+)?)(%)?\s*(?:渐变|变为|变化|过渡|增加|减少)?(?:到|至|为)\s*(\d+(?:\.\d+)?)(%)?/);
    const scopedNumeric=range&&/(?:强度|透明度|密度|速度|数量|速率|响应).*\d/.test(clause)&&!ramp;
    if(scopedNumeric&&!addVerb){unsupported.push('请明确该时间段的起始值、结束值及插值方式；不将时间段参数误改为全局：'+clause);continue;}
    if(addVerb&&removeVerb&&effects.length){conflict=true;unsupported.push('同时包含添加与删除：'+clause);continue;}
    if(effects.length&&removeVerb){for(const [id,name]of effects)removeEffect(id,name);handled=true;}
    else if(effects.length&&disableVerb){for(const [id,name]of effects){const ls=findEffects(id);if(!ls.length)unsupported.push('未找到 '+name);for(const l of ls)patch(l,'visible',false);}handled=true;}
    else if(effects.length&&addVerb){for(const [id,name]of effects)addEffect(id,name,clause,range);handled=true;}
    else if(effects.length&&range&&!ramp){for(const [id,name]of effects){const ls=findEffects(id);if(!ls.length)unsupported.push('未找到 '+name);for(const l of ls)patch(l,'range',range);}handled=true;}
    const targetLayers=effects.length?effects.flatMap(([id])=>findEffects(id)):selected()?[selected()]:sceneFor(virtual)?[sceneFor(virtual)]:[];
    if(ramp){
      if(!range){unsupported.push('参数渐变需要明确起止时间');continue;}
      const [,label,a,ap,b,bp]=ramp,from=Number(a)/(ap?100:1),to=Number(b)/(bp?100:1);
      const names=label==='速度'||label==='速率'?['speed','motionSpeed','driftSpeed','driveSpeed','flowSpeed','orbitSpeed']:label==='密度'?['density','count','planktonDensity','pollenDensity','fragmentDensity']:['strength','intensity','pulseStrength','lightStrength'];
      if(!targetLayers.length)unsupported.push('未找到渐变目标图层');
      for(const l of targetLayers){
        const key=label==='透明度'?'opacity':numParam(l,names),d=label==='透明度'?{kind:'number',min:0,max:1,animatable:true}:descFor(l,registry)?.[key];
        if(l.locked||!d||!d.animatable||from<d.min||from>d.max||to<d.min||to>d.max){unsupported.push('渐变目标不可用或参数越界：'+l.name);continue;}
        const target={layerId:l.id,area:label==='透明度'?'transform':'param',key},existing=virtual.tracks.find(x=>JSON.stringify(x.target)===JSON.stringify(target)),trackId=existing?.id??allocate('track',trackIds);
        if(!existing)virtual.tracks.push({id:trackId,target,frames:[]});
        for(const [rawTime,value] of [[range.start,from],[range.end,to]]){const time=Math.round(rawTime*1000)/1000,t=virtual.tracks.find(x=>x.id===trackId),sameTime=t.frames.find(f=>f.time===time),frame={id:sameTime?.id??`${trackId}-${Math.round(time*1000)}`,time,value,easing:'ease-in-out'};if(field(`${trackId}.frame.${time}`,{op:'upsertKeyframe',trackId,target,frame})){t.frames=t.frames.filter(f=>f.time!==time);t.frames.push(frame);}}
      }
      continue;
    }
    const entries=[{re:/(?:数量|粒子数|密度)\s*(?:改为|调到|调整为|设为|变成|为|到|=|：|:)?\s*(\d+(?:\.\d+)?)(%)?/,names:['count','particleCount','density','particleDensity','planktonDensity','pollenDensity','fragmentDensity']},{re:/(?:动画速度|速度|速率)\s*(?:改为|調到|调到|调整为|设为|变成|为|到|=|：|:)?\s*(\d+(?:\.\d+)?)/,names:['speed','motionSpeed','driftSpeed','driveSpeed','flowSpeed','orbitSpeed','rpm']},{re:/(?:强度|透明度|音乐响应)\s*(?:改为|调到|调整为|设为|变成|为|到|=|：|:)?\s*(\d+(?:\.\d+)?)(%)?/,names:/透明度/.test(clause)?['opacity']:/音乐响应/.test(clause)?['musicResponse','audioResponse']:['intensity','strength']}];
    for(const entry of entries){const m=clause.match(entry.re);if(!m)continue;handled=true;const value=Number(m[1])/(m[2]?100:1);for(const l of targetLayers){if(/透明度/.test(clause)&&entry.names[0]==='opacity'){if(value<0||value>1)unsupported.push('透明度应在 0–1 或 0–100%');else patch(l,'transform',{...l.transform,opacity:value});continue;}const key=numParam(l,entry.names);if(!key)unsupported.push(`${l.name}未声明此参数：${clause}`);else setParam(l,key,value,clause);}if(!targetLayers.length)unsupported.push('未找到目标图层');}
    const shade=colorVal(clause);
    if(shade&&!/文字|字体/.test(clause)&&!addVerb){const layers=/整体|全局|背景|偏/.test(clause)?[sceneFor(virtual)].filter(Boolean):targetLayers;for(const l of layers){const key=tintParam(l);if(key)setParam(l,key,shade,clause);else unsupported.push(`${l.name}不支持颜色参数`);}if(!layers.length)unsupported.push('没有颜色目标');handled=true;}
    const less=/减少(?:一点)?粒子|少一点粒子|粒子少一些|降低粒子|粒子(?:数量|密度)?减少/.test(clause), slower=/放慢动画|动画慢一点|降低(?:动画)?速度|减慢(?:动画)?/.test(clause), calmer=/更克制|降低强度/.test(clause);
    if(less||slower||calmer){const names=less?['count','particleCount','density','particleDensity','planktonDensity','pollenDensity','fragmentDensity']:slower?['speed','motionSpeed','driftSpeed','driveSpeed','flowSpeed','orbitSpeed','rpm']:['intensity','strength','pulseStrength','breathStrength','lightStrength'];const layers=effects.length?targetLayers:virtual.layers.filter(l=>l.kind==='scene'||l.kind==='effect');let changed=false;for(const l of layers){const key=numParam(l,names);if(key){const d=descFor(l,registry)[key],v=l.params[key]??d.default;const target=Math.max(d.min,Math.min(d.max,Number((v*(1-Math.min(1,Number(clause.match(/(?:减少|放慢|降低)\s*(\d+(?:\.\d+)?)%/)?.[1]??35)/100))).toFixed(key==='count'||key==='particleCount'?0:3))));changed=setParam(l,key,target,clause)||changed;}}if(!changed)unsupported.push('当前工程没有可调整的对应参数：'+clause);handled=true;}
    if(/(?:低频|中频|高频|节拍|总能量).*(?:控制|驱动|联动|响应)/.test(clause)){
      const feature=/低频/.test(clause)?'low':/中频/.test(clause)?'mid':/高频/.test(clause)?'high':/节拍/.test(clause)?'beatPulse':'energy';const names=/速度/.test(clause)?['speed','motionSpeed','driftSpeed','driveSpeed','orbitSpeed','flowSpeed']:/数量/.test(clause)?['count','density','planktonDensity','pollenDensity','fragmentDensity']:['intensity','strength','pulseStrength','breathStrength','lightStrength','audioResponse'];
      if(!targetLayers.length)unsupported.push('没有音乐联动目标');
      for(const l of targetLayers){const k=numParam(l,names);if(!k||l.locked){unsupported.push('不支持此音频参数映射：'+l.name);continue;}const d=descFor(l,registry)[k];if(!d.animatable){unsupported.push('参数禁止动态映射：'+k);continue;}const old=virtual.audioMappings.find(x=>x.target.layerId===l.id&&x.target.area==='param'&&x.target.key===k);const mapping={id:old?.id??`ai-map-${l.id}-${k}-${feature}`,target:{layerId:l.id,area:'param',key:k},feature,amount:.2,mode:'add',clampMin:d.min,clampMax:d.max};if(field(`mapping.${l.id}.${k}`,{op:'putMapping',mapping})){virtual.audioMappings=virtual.audioMappings.filter(x=>x.id!==mapping.id);virtual.audioMappings.push(mapping);};}
      handled=true;
    }
    if(/花朵.*(?:绽放|收拢|闭合)|(?:绽放|收拢|闭合).*花朵/.test(clause)||((/保持克制/.test(clause)&&range||/结尾.*(?:收拢|闭合)|(?:逐渐|慢慢).*绽放/.test(clause))&&sceneFor(virtual)?.templateId==='bloom-within')){
      const l=sceneFor(virtual),k=numParam(l,['bloom','openness','petalOpen','spread']);
      if(!l||l.templateId!=='bloom-within'||!k||l.locked)unsupported.push('当前花朵场景没有已声明的绽放动画参数');
      else {const d=descFor(l,registry)[k];const r=range??(/结尾/.test(clause)?{start:Math.max(0,project.duration-3),end:project.duration}:null);if(!r||!d.animatable)unsupported.push('请指定绽放/收拢时间段');else{const closing=/收拢|闭合/.test(clause),target={layerId:l.id,area:'param',key:k};const existing=virtual.tracks.find(x=>JSON.stringify(x.target)===JSON.stringify(target));const trackId=existing?.id??allocate('track',trackIds);if(!existing)virtual.tracks.push({id:trackId,target,frames:[]});for(const [rawTime,value] of [[r.start,closing?d.max:d.min],[r.end,/保持克制/.test(clause)?d.min:closing?d.min:d.max]]){const time=Math.min(project.duration,Math.round(rawTime*1000)/1000);const sameTime=existing?.frames.find(f=>f.time===time);const frame={id:sameTime?.id??`${trackId}-${Math.round(time*1000)}`,time,value,easing:'ease-in-out'};if(field(`${trackId}.frame.${time}`,{op:'upsertKeyframe',trackId,target,frame})){const t=virtual.tracks.find(x=>x.id===trackId);t.frames=t.frames.filter(f=>f.time!==time);t.frames.push(frame);}}}}
      handled=true;
    }
    const newText=clause.match(/(?:添加|加入|新增|加上)(?:文字|标题)[《“"「]([^》”"」]{1,120})[》”"」]/);
    if(newText){const id=allocate('text',usedIds),layer={...makeBaseLayer(virtual,id,'文字'),kind:'text',text:newText[1],fontFamily:'sans',fontSize:Math.max(18,Math.round(virtual.canvas.width*.045)),fontWeight:500,letterSpacing:0,color:'#FFFFFF',align:'center',stroke:'#000000',strokeWidth:0,shadowColor:'#000000',shadowBlur:0};layer.transform={...layer.transform,width:virtual.canvas.width*.8,height:virtual.canvas.height*.15};virtual.layers.push(layer);operations.push({op:'addLayer',layer:structuredClone(layer)});handled=true;}
    if(/(?:文字|标题|字体|字号|字重|字间距|对齐)/.test(clause)&&!newText){
      const properties={};const matchText=clause.match(/(?:文字|标题)(?:改为|修改为|替换为|改成|替换成)[《“"「]([^》”"」]{1,120})[》”"」]/);if(matchText)properties.text=matchText[1];
      if(shade)properties.color=shade;const size=clause.match(/字号\s*(?:设为|改为|调到|为|到|：|:)?\s*(\d+(?:\.\d+)?)/);if(size)properties.fontSize=Number(size[1]);
      const weight=clause.match(/字重\s*(?:设为|改为|调到|为|到|：|:)?\s*(400|500|600|700)\b/);if(weight)properties.fontWeight=Number(weight[1]);
      if(/衬线|宋体/.test(clause)&&!/无衬线/.test(clause))properties.fontFamily='serif';else if(/无衬线|黑体/.test(clause))properties.fontFamily='sans';else if(/等宽/.test(clause))properties.fontFamily='mono';
      if(/左对齐/.test(clause))properties.align='left';else if(/右对齐/.test(clause))properties.align='right';else if(/居中|中对齐/.test(clause))properties.align='center';
      if(Object.keys(properties).length){const texts=virtual.layers.filter(l=>l.kind==='text'&&!l.locked),t=selected()?.kind==='text'&&!selected().locked?selected():texts.length===1?texts[0]:null;if(!t)unsupported.push('请选择一个可编辑的文字图层');else if(properties.fontSize!==undefined&&(properties.fontSize<4||properties.fontSize>2048))unsupported.push('字号应在 4–2048');else{for(const [k,v] of Object.entries(properties))if(t[k]!==v&&field(`${t.id}.text.${k}`,{op:'updateText',layerId:t.id,patch:{[k]:v}}))t[k]=v;}handled=true;}
    }
    const blend=/混合模式/.test(clause)?(/滤色|screen/i.test(clause)?'screen':/正片叠底|multiply/i.test(clause)?'multiply':/相加|加法|add/i.test(clause)?'add':/正常|normal/i.test(clause)?'normal':null):null;if(blend){for(const l of targetLayers)patch(l,'blendMode',blend);if(!targetLayers.length)unsupported.push('请选择图层');handled=true;}
    if(!handled)unsupported.push(clause);
  }
  if(pendingRange)unsupported.push('时间段未指定要执行的操作');
  if(conflict){operations.length=0;warnings.push('检测到冲突，未准备任何修改。请明确其中一个目标。');}
  if(operations.length>64){operations.length=0;unsupported.push('修改数量超过单次限制，请拆分请求');}if(warnings.length>30)warnings.splice(29,warnings.length-29,'还有其他提示；请拆分请求查看');if(unsupported.length>30)unsupported.splice(29,unsupported.length-29,'还有未识别内容；请拆分请求查看');
  return plan(operations.length?`本地规则辅助：准备 ${operations.length} 项结构化修改，请先预览确认。`:'没有准备可提交的修改。');
}
function checkPlanConflicts(operations){
  const values=new Map(),removed=new Set(),added=new Set(),edited=new Set();
  const put=(key,val)=>{const signature=JSON.stringify(val);if(values.has(key)&&values.get(key)!==signature)throw new Error('计划包含相互冲突的写入：'+key);values.set(key,signature);};
  const touch=id=>{if(typeof id==='string'){if(removed.has(id))throw new Error('计划正在修改已要求删除的图层');edited.add(id);}};
  for(const op of operations){
    if(op.op==='setCanvas')put('canvas',op);
    if(op.op==='setTemplate'){touch(op.layerId);put(op.layerId+'.template',op);}
    if(op.op==='addLayer'){if(removed.has(op.layer?.id)||added.has(op.layer?.id))throw new Error('计划重复添加/删除同一图层');added.add(op.layer?.id);}
    if(op.op==='removeLayer'){if(edited.has(op.layerId)||added.has(op.layerId))throw new Error('计划同时修改与删除同一图层');removed.add(op.layerId);}
    if(op.op==='setParam'){touch(op.layerId);put(`${op.layerId}.param.${op.key}`,op.value);}
    if(['updateText','updateImage','updateLayer'].includes(op.op)){touch(op.layerId);for(const [k,v] of Object.entries(op.patch||{}))put(`${op.layerId}.${op.op}.${k}`,v);}
    if(op.op==='reorderLayer'){touch(op.layerId);put(`${op.layerId}.index`,op.index);}
    if(op.op==='upsertKeyframe'){touch(op.target?.layerId);put(`${op.target?.layerId}.${op.target?.area}.${op.target?.key}.frame.${op.frame?.time}`,op.frame);}
    if(op.op==='putMapping'){touch(op.mapping?.target?.layerId);put(`${op.mapping?.target?.layerId}.${op.mapping?.target?.area}.${op.mapping?.target?.key}.mapping`,op.mapping);}
    if(op.op==='updateTimeline')put('timeline',op.timeline);
  }
}
/** Derive actual labels/values from before and after, not the model's prose claims. */
export function describeDiff(before,after,registry={}){
  const rows=[],isEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b),add=(kind,label,previous,next)=>{if(!isEqual(previous,next))rows.push({kind,label,before:previous??null,after:next??null});};
  add('canvas','画布尺寸',before.canvas,after.canvas);
  const a=new Map(before.layers.map(x=>[x.id,x])),b=new Map(after.layers.map(x=>[x.id,x]));
  for(const l of before.layers)if(!b.has(l.id))add('remove-layer',l.name,l.kind,null);
  for(const l of after.layers){const old=a.get(l.id);if(!old){add('add-layer',l.name,null,l.kind==='effect'?l.effectId:l.kind==='scene'?l.templateId:l.kind);for(const [key,val]of Object.entries(l.params||{}))add('param',l.name+' / '+(descFor(l,registry)?.[key]?.label||key),null,val);continue;}
    if(l.kind==='scene')add('template',l.name,old.templateId,l.templateId);
    for(const key of ['name','visible','blendMode','range','transform','fit','text','fontFamily','fontSize','fontWeight','letterSpacing','color','align','stroke','strokeWidth','shadowColor','shadowBlur'])add('layer',l.name+' / '+key,old[key],l[key]);
    const oldDesc=descFor(old,registry)||{},newDesc=descFor(l,registry)||{};for(const key of new Set([...Object.keys(old.params||{}),...Object.keys(l.params||{})]))add('param',l.name+' / '+(newDesc[key]?.label||oldDesc[key]?.label||key),old.params[key]??oldDesc[key]?.default,l.params[key]??newDesc[key]?.default);
  }
  add('layer-order','图层顺序',before.layers.map(x=>x.id),after.layers.map(x=>x.id));add('keyframes','关键帧轨道',before.tracks,after.tracks);add('mapping','音频参数映射',before.audioMappings,after.audioMappings);add('timeline','循环区间',before.timeline,after.timeline);
  return rows;
}
/** No application until explicit confirmation; stale/changed content invalidates prior preview. Editor owns history/save. */
export function commitConfirmedPreview({preview,currentProject,confirmed=false,confirmedPartial=false,reduceCommands}){
  if(!confirmed)throw new Error('尚未确认修改');if(preview.requiresPartialConfirmation&&!confirmedPartial)throw new Error('需明确确认只应用受支持的修改');
  if(!preview.canApply||currentProject.id!==preview.before.id||currentProject.revision!==preview.before.revision||JSON.stringify(currentProject)!==JSON.stringify(preview.before))throw new Error('工程内容已变化或没有修改，请重新预览');
  const next=validateAndPreview(preview.plan,currentProject,reduceCommands);if(!next.canApply)throw new Error('无可提交修改');return next.after;
}
/** Both local plans and model plans use same allowlist and injected production reducer for full validation. */
export function validateAndPreview(plan,project,reduceCommands,registry={}){
  if(typeof reduceCommands!=='function')throw new Error('缺少统一工程事务验证器');
  boundedData(plan);strictKeys(plan,['baseRevision','operations','summary','warnings','unsupported']);
  if(plan.baseRevision!==project.revision||!Array.isArray(plan.operations)||plan.operations.length>64||typeof plan.summary!=='string'||!Array.isArray(plan.warnings)||!Array.isArray(plan.unsupported)||![...plan.warnings,...plan.unsupported].every(x=>typeof x==='string'))throw new Error('AI 计划结构无效或基础版本已变化');
  for(const op of plan.operations){if(!plain(op)||!Object.hasOwn(AI_OP_KEYS,op.op))throw new Error('AI 不允许此类操作');strictKeys(op,AI_OP_KEYS[op.op]);if(op.op==='addLayer'&&(op.layer?.kind==='image'||op.layer?.lyricsAssetId!==undefined||op.layer?.coverAssetId!==undefined))throw new Error('AI 不能自行添加图片资产');if(op.op==='updateLayer'&&op.patch?.locked!==undefined)throw new Error('AI 不能改变用户图层锁定');if(op.op==='updateText'&&op.patch?.lyricsAssetId!==undefined)throw new Error('AI 不能自行关联歌词素材');if(op.op==='updateImage'&&(!plain(op.patch)||Object.keys(op.patch).some(k=>k!=='fit')))throw new Error('AI 仅可调整图片适配');}
  checkPlanConflicts(plan.operations);
  const before=structuredClone(project),ops=structuredClone(plan.operations);
  const after=ops.length?reduceCommands(structuredClone(project),ops):structuredClone(project);
  if(JSON.stringify(project)!==JSON.stringify(before))throw new Error('事务验证必须保持原始工程不变');
  return {before,after,changes:describeDiff(before,after,registry),plan:structuredClone(plan),canApply:ops.length>0&&JSON.stringify(before)!==JSON.stringify(after),requiresPartialConfirmation:plan.unsupported.length>0};
}
/** Optional genuine model adapter. No endpoint/key in client. Explicit one-shot approval + sanitized schema context. */
export async function generateModelPlan({prompt,project,registry,adapter,approved=false,signal,timeoutMs=15000}){
  if(!approved)throw new Error('未获得本次真实模型调用授权');
  if(typeof adapter!=='function')throw new Error('未配置真实模型适配器');
  if(typeof prompt!=='string'||prompt.length>1000||!prompt.trim())throw new Error('创作描述无效');
  const controller=new AbortController(), forward=()=>controller.abort(signal?.reason);
  if(signal?.aborted)forward();else signal?.addEventListener('abort',forward,{once:true});
  const timeout=setTimeout(()=>controller.abort(new Error('真实模型调用超时')),Math.max(10,timeoutMs));
  const aborted=new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(controller.signal.reason||new Error('已取消')),{once:true}));
  try{
    controller.signal.throwIfAborted();
    // Do NOT send assets, layer text/titles/names, filenames, data blobs, identifiers from third-party services.
    const context={baseRevision:project.revision,duration:project.duration,canvas:project.canvas,layers:project.layers.map(l=>({id:l.id,kind:l.kind,locked:l.locked,visible:l.visible,...(l.kind==='effect'?{effectId:l.effectId}:l.kind==='scene'?{templateId:l.templateId}:{}),params:l.params})),registry};
    const raw=await Promise.race([Promise.resolve().then(()=>adapter(prompt,context,controller.signal)),aborted]);
    if(typeof raw==='string'){if(raw.length>100_000)throw new Error('模型输出过大');try{return JSON.parse(raw);}catch{throw new Error('模型没有返回结构化 JSON');}}
    // Adapter returning already parsed JSON is allowed; validateAndPreview still required.
    boundedData(raw);return raw;
  }finally{clearTimeout(timeout);signal?.removeEventListener('abort',forward);}
}
