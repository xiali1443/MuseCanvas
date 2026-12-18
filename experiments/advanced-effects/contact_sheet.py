"""Visual QA sheet from verified real WebGL screenshots; no generated content.
The right side of each card is a static local artwork + the real overlay.
"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
P=Path(__file__).resolve().parent/'evidence'
font=Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
bold=Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc')
F=lambda n:ImageFont.truetype(str(font),n,index=2)
B=lambda n:ImageFont.truetype(str(bold),n,index=2)
effects=[
 ('snow','飘雪','分层雪晶 / 风向与独立旋转'),
 ('petals','花瓣飘落','翻卷与透光 / 分离花瓣'),
 ('bokeh','柔焦光斑','景深 / 光阑与散景漂移'),
 ('grain','胶片颗粒','柔和亮暗噪点 / 程序化纹理'),
 ('stars','星空粒子','真实发光点 / 深度与衍射'),
 ('spectrum','音频频谱','真实 PCM 的频带响应 / 3种形态'),
 ('meteors','流星','独立出场 / 可控拖尾'),
 ('fog','薄雾','多尺度噪声场 / 分层平流'),
 ('aurora','极光','垂直光丝 / 流动帘幕'),
 ('dust','光尘','空气微流 / 光束中漂浮'),
]
W,H=1640,1720
canvas=Image.new('RGB',(W,H),'#141316');d=ImageDraw.Draw(canvas)
d.text((42,29),'MuseCanvas  /  AURORA ATELIER',font=F(23),fill='#B1A7CB')
d.text((42,66),'十种实时动态叠加 · 独立渲染',font=B(42),fill='#F8F4F4')
d.text((42,125),'实际 WebGL2 截图 · 左：中性背景   右：静态美术概念 + 实际透明效果',font=F(21),fill='#B8B3BF')
for no,(id,title,subtitle) in enumerate(effects):
 col=no%2;row=no//2
 x=42+col*790;y=177+row*300
 d.rounded_rectangle((x,y,x+756,y+274),radius=16,fill='#201E24',outline='#343039',width=1)
 d.text((x+17,y+11),f'{no+1:02d}  {title}',font=B(24),fill='#F3F1F3')
 d.text((x+17,y+48),subtitle,font=F(15),fill='#BEB6C9')
 for j,path in enumerate([P/f'{id}-neutral-preview.png',P/f'{id}-actual.png']):
  im=Image.open(path).convert('RGB');im.thumbnail((352,198),Image.Resampling.LANCZOS)
  canvas.paste(im,(x+16+j*371,y+68))
d.text((42,1688),'编排仅供视觉验证；未使用 AI 视频，未将静态概念冒充模板动画。',font=F(16),fill='#98939C')
canvas.save(P/'advanced-effects-gallery.png')
