"""Generate self-contained concept pages, not functional production UI.
Design exploration only: illustrative waveform/timing and mock control values.
"""
from pathlib import Path
import random, math, html
BASE = Path(__file__).parent
ASSET = BASE/'assets'
ASSET.mkdir(exist_ok=True)
rng = random.Random(19)
# Original vector concept placeholders: replace with renderer-approved common art later, if available.
def svg_wrap(body,w=1600,h=1000):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'
def save(name,body):
    (ASSET/(name+'.svg')).write_text(svg_wrap(body),encoding='utf8')
def stars(n,colors,y0=0,y1=1000,sz=(.5,2.8)):
    return ''.join(f'<circle cx="{rng.uniform(0,1600):.2f}" cy="{rng.uniform(y0,y1):.2f}" r="{rng.uniform(*sz):.2f}" fill="{rng.choice(colors)}" opacity="{rng.uniform(.08,.68):.2f}"/>' for i in range(n))
deep_defs = '''
<defs><linearGradient id="sea" x1=".15" y1="0" x2=".8" y2="1"><stop stop-color="#092e43"/><stop offset=".38" stop-color="#071a32"/><stop offset="1" stop-color="#030b16"/></linearGradient>
<radialGradient id="halo" cx=".45" cy=".15" r=".75"><stop stop-color="#50a8bd" stop-opacity=".65"/><stop offset=".4" stop-color="#154a68" stop-opacity=".28"/><stop offset="1" stop-color="#061322" stop-opacity="0"/></radialGradient>
<radialGradient id="med" cx=".46" cy=".68" r=".71"><stop stop-color="#abf7ed" stop-opacity=".9"/><stop offset=".17" stop-color="#76d4cf" stop-opacity=".52"/><stop offset=".49" stop-color="#2d839a" stop-opacity=".3"/><stop offset=".79" stop-color="#76ccdc" stop-opacity=".18"/><stop offset=".94" stop-color="#9df6ee" stop-opacity=".74"/><stop offset="1" stop-color="#a3efee" stop-opacity=".07"/></radialGradient>
<linearGradient id="tend" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a9e8e1" stop-opacity=".82"/><stop offset=".43" stop-color="#82b5d7" stop-opacity=".46"/><stop offset="1" stop-color="#68849e" stop-opacity="0"/></linearGradient>
<linearGradient id="light" x1="0" y1="0" x2=".12" y2="1"><stop stop-color="#9fe4df" stop-opacity=".43"/><stop offset=".6" stop-color="#43b4b8" stop-opacity=".08"/><stop offset="1" stop-color="#449aba" stop-opacity="0"/></linearGradient>
<filter id="blur"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="b2"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".42" numOctaves="4" stitchTiles="stitch"/></filter></defs>'''
def jelly(cx,cy,scale,op=1,tilt=0):
    parts=[f'<g transform="translate({cx} {cy}) scale({scale}) rotate({tilt})" opacity="{op}">']
    for k in range(24):
        x=-102+k*8.85
        length=rng.uniform(180,395); dx=rng.uniform(-85,90); wav=rng.uniform(-50,50)
        parts.append(f'<path d="M{x:.1f} 94 C {x+wav:.1f} {150+length*.05:.1f}, {x+dx-45:.1f} {160+length*.31:.1f}, {x+dx+14:.1f} {150+length*.52:.1f} S {x-dx:.1f} {140+length*.77:.1f}, {x+dx/2:.1f} {105+length:.1f}" stroke="url(#tend)" stroke-width="{rng.uniform(.65,2.15):.2f}" fill="none"/>')
    # finer internal lace and curved inner lappets
    parts.append('<path d="M-125 82 C-126 -28,-78 -99,0 -100 C81 -98,124 -30,125 82 Q97 118 0 104 Q-91 117 -125 82Z" fill="url(#med)" stroke="#86d9df" stroke-opacity=".65" stroke-width="2"/>')
    parts.append('<ellipse cy="86" rx="124" ry="30" fill="#95e4da" fill-opacity=".2" stroke="#c0eade" stroke-opacity=".58" stroke-width="1.3"/>')
    for k in range(26):
        x=-120+k*9.6
        y=86+17*math.sin(k*math.pi/25)
        parts.append(f'<path d="M0 -98 Q{x*.83:.1f} -80 {x:.1f} {y:.1f}" stroke="#b6e4e1" stroke-opacity="{rng.uniform(.07,.29):.2f}" stroke-width="{rng.uniform(.8,1.5):.2f}" fill="none"/>')
    for k in range(10):
        x=-112+k*24
        parts.append(f'<path d="M{x:.1f} 86 Q{x+15} 126 {x+24} 86" fill="none" stroke="#bce9df" stroke-opacity=".64" stroke-width="2"/>')
    parts.append('<g filter="url(#b2)"><ellipse cx="-36" cy="76" rx="37" ry="21" fill="#d3e8db" opacity=".4"/><ellipse cx="40" cy="75" rx="37" ry="23" fill="#78c3cc" opacity=".46"/></g>')
    for i in range(4):
        ang=i*math.pi/2
        x=math.cos(ang)*47; y=63+math.sin(ang)*16
        parts.append(f'<ellipse cx="{x:.2f}" cy="{y:.2f}" rx="20" ry="12" transform="rotate({i*34} {x:.2f} {y:.2f})" fill="#d1a6dc" fill-opacity=".32" stroke="#d9d3df" stroke-opacity=".36"/>')
    parts.append('</g>')
    return ''.join(parts)
body=deep_defs+'<rect width="1600" height="1000" fill="url(#sea)"/><rect width="1600" height="1000" fill="url(#halo)"/>'
for i in range(8):
    x=rng.uniform(420,1150)
    body+=f'<path d="M{x} 0 L{x-rng.uniform(180,600)} 1000 L{x+rng.uniform(50,420)} 1000 L{x+30} 0Z" fill="url(#light)" opacity="{rng.uniform(.11,.52):.2f}" filter="url(#blur)"/>'
body+=stars(720,['#d7f0da','#54bbc7','#557cc2','#9dd5e3'])
body+=jelly(1345,265,.55,.45,-13)+jelly(168,468,.5,.27,17)+jelly(1044,608,.68,.46,22)
body+=jelly(720,366,1.65,.96,-9)
body+='<rect width="1600" height="1000" filter="url(#grain)" opacity=".034" style="mix-blend-mode:screen"/>'
save('deep',body)
# Sunrise Highway
body='''<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#392c4b"/><stop offset=".58" stop-color="#a75757"/><stop offset="1" stop-color="#d79c61"/></linearGradient>
<linearGradient id="rd" x2="0" y2="1"><stop stop-color="#98635c"/><stop offset="1" stop-color="#232431"/></linearGradient>
<radialGradient id="sun"><stop stop-color="#ffe8a2"/><stop offset="1" stop-color="#f5b875"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="12"/></filter></defs>
<rect width="1600" height="1000" fill="url(#sky)"/><circle cx="800" cy="470" r="316" fill="url(#sun)"/>
<path d="M0 540L160 302 325 440 488 366 647 551 839 435 983 527 1134 340 1372 525 1600 406V1000H0Z" fill="#84516b"/><path d="M0 620L198 430 360 566 496 490 745 670 973 542 1165 481 1397 569 1600 462V1000H0Z" fill="#504359"/>
<path d="M0 688L250 615 470 655 642 591 804 659 1111 575 1370 639 1600 610V1000H0Z" fill="#34313c"/><path d="M654 1000L790 645 820 645 1515 1000Z" fill="url(#rd)" stroke="#f6c98b" stroke-opacity=".5" stroke-width="4"/>'''
for i in range(8):
    u=(i/8)**2; v=((i+0.45)/8)**2
    x=805+u*245; xx=805+v*245;y=645+u*355; yy=645+v*355
    body+=f'<path d="M{x-3-17*u} {y}L{x+3+17*u} {y}L{xx+4+20*v} {yy}L{xx-4-20*v} {yy}Z" fill="#efba8e" opacity=".76"/>'
body+=stars(100,['#fff0c1','#e6b6a0'],530,646,sz=(1,3.8))
save('road',body)
# Macro flower, procedural overlapping translucent petals
body='''<defs><radialGradient id="bg"><stop stop-color="#3d293d"/><stop offset="1" stop-color="#090914"/></radialGradient><radialGradient id="p" cx=".55" cy=".73" r=".85"><stop stop-color="#8f5a7a"/><stop offset=".37" stop-color="#c58f9c"/><stop offset=".66" stop-color="#4b344b"/><stop offset=".94" stop-color="#e3b4a6"/><stop offset="1" stop-color="#fae8d0" stop-opacity=".13"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="6"/></filter></defs><rect width="1600" height="1000" fill="url(#bg)"/>'''
body+=stars(430,['#f2bdab','#d994bd','#e8c491'])
for layer,(scale,count,rot,opacity) in enumerate([(2.3,13,15,.63),(1.65,12,0,.82),(1.05,11,15,.92),(.63,9,0,.93)]):
    for k in range(count):
        a=k*360/count+rot
        body+=f'<g transform="translate(800 510) rotate({a}) scale({scale})" opacity="{opacity}"><path d="M0 12 Q-81 -32 -96 -126 Q-116 -232 -17 -209 Q70 -227 98 -142 Q100 -60 0 12Z" fill="url(#p)" stroke="#f5c5ae" stroke-opacity=".38" stroke-width="1.4"/><path d="M0 0 Q-15 -104 -17 -205 M0 0 Q-46 -110 -75 -161 M0 0 Q21 -110 65 -145" stroke="#f2c5c2" stroke-opacity=".15" stroke-width=".8" fill="none"/></g>'
for i in range(200):
    a=rng.random()*6.28;r=rng.uniform(5,85);x=800+math.cos(a)*r;y=510+math.sin(a)*r
    body+=f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rng.uniform(1,4):.2f}" fill="{rng.choice(["#df9874","#edc3a4","#fce3b3","#b48c7c"])}"/>'
save('bloom',body)
# Orbit
body='''<defs><radialGradient id="bg"><stop stop-color="#222841"/><stop offset="1" stop-color="#070a14"/></radialGradient><radialGradient id="planet" cx=".28" cy=".23" r=".8"><stop stop-color="#dae0c8"/><stop offset=".22" stop-color="#8ba2bc"/><stop offset=".75" stop-color="#344158"/><stop offset="1" stop-color="#101b32"/></radialGradient></defs><rect width="1600" height="1000" fill="url(#bg)"/>'''
body+=stars(570,['#d9d9e1','#7e8bbd','#b0c0d8'])
body+='<circle cx="800" cy="495" r="224" fill="url(#planet)"/><g transform="rotate(-16 800 495)" stroke="#96a0bf" fill="none" opacity=".4"><ellipse cx="800" cy="495" rx="560" ry="270"/><ellipse cx="800" cy="495" rx="640" ry="310"/></g>'
for i in range(100):
    a=rng.random()*6.28;r=rng.uniform(290,570);x=800+math.cos(a)*r;y=500+math.sin(a)*r*.62;s=rng.uniform(5,45)
    body+=f'<g transform="translate({x:.1f} {y:.1f}) rotate({rng.uniform(0,360):.1f})"><path d="M{-s*.6:.1f} {-s*.4:.1f} L{s*.7:.1f} {-s*.25:.1f} L{s*.3:.1f} {s*.55:.1f}Z" fill="#8f9fbd"/><path d="M{-s*.6:.1f} {-s*.4:.1f}L{s*.3:.1f} {s*.55:.1f}L{-s*.35:.1f} {s*.28:.1f}Z" fill="#424d63"/></g>'
save('orbit',body)
# digital echo
body='<rect width="1600" height="1000" fill="#101511"/><g fill="none" stroke-linejoin="round">'
for i in range(33):
    p=[]
    for j in range(81):
        x=40+j*19;y=510+(i-16)*13+math.sin(j*.17+i*.21)*115*(.45+.55*math.cos((i-16)/20))+math.sin(j*.6-i*.1)*12
        p.append(f'{x},{y:.2f}')
    body+=f'<polyline points="{" ".join(p)}" stroke="{rng.choice(["#a8df92","#d6ff82","#79ac78","#3a633e"])}" stroke-width="{2 if i%5==0 else 1.1}" opacity="{.85-abs(i-16)*.025:.2f}"/>'
body+='</g>'
for i in range(15):
    y=120+i*52
    body+=f'<path d="M130 {y}H1470" stroke="#b8ce9c" stroke-opacity=".09"/><circle cx="130" cy="{y}" r="3" fill="#9ab593" opacity=".4"/>'
save('digital',body)
# vinyl
body='''<defs><linearGradient id="desk" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#49382f"/><stop offset=".5" stop-color="#9b7350"/><stop offset="1" stop-color="#3e2c23"/></linearGradient><radialGradient id="disk"><stop stop-color="#101417"/><stop offset=".5" stop-color="#303234"/><stop offset=".86" stop-color="#17191b"/><stop offset="1" stop-color="#242628"/></radialGradient><linearGradient id="shine"><stop stop-color="#ffffff" stop-opacity="0"/><stop offset=".49" stop-color="#ffffff" stop-opacity=".15"/><stop offset=".62" stop-color="#ffffff" stop-opacity="0"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#desk)"/>'''
for i in range(96):
    y=rng.uniform(0,1000)
    body+=f'<path d="M0 {y:.1f} Q600 {y+rng.uniform(-17,17):.1f} 1600 {y+rng.uniform(-16,15):.1f}" fill="none" stroke="#261a17" stroke-opacity=".1" stroke-width="{rng.uniform(.5,2.5):.2f}"/>'
body+='<rect x="335" y="100" width="930" height="800" rx="18" fill="#c3b39a" stroke="#1b1f1e" stroke-width="9"/><circle cx="770" cy="500" r="360" fill="url(#disk)" stroke="#1b1e20" stroke-width="6"/>'
for i in range(93,355,3):
    body+=f'<circle cx="770" cy="500" r="{i}" stroke="#c9c9b8" stroke-opacity="{.09 if i%9 else .17}" stroke-width=".8" fill="none"/>'
body+='<circle cx="770" cy="500" r="358" fill="url(#shine)"/><circle cx="770" cy="500" r="100" fill="#e4ca9a"/><circle cx="770" cy="500" r="73" fill="none" stroke="#513c32" stroke-opacity=".75"/><circle cx="770" cy="500" r="9" fill="#494542"/><circle cx="1150" cy="260" r="43" fill="#333839" stroke="#838984" stroke-width="4"/><path d="M1150 260L1120 555 1028 640" fill="none" stroke="#bbb5ab" stroke-width="18" stroke-linecap="round"/><rect x="1014" y="627" width="55" height="22" rx="5" fill="#323637" transform="rotate(-35 1042 638)"/>'
save('vinyl',body)

# Native vector icon symbols. All original simple geometry, no third-party marks.
paths={
 'plus':'<path d="M12 5v14M5 12h14"/>',
 'arrow':'<path d="M4 12h16m-6-6 6 6-6 6"/>',
 'chev':'<path d="m8 10 4 4 4-4"/>',
 'left':'<path d="m15 6-6 6 6 6"/>',
 'right':'<path d="m9 6 6 6-6 6"/>',
 'play':'<path d="m9 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
 'pause':'<path d="M9 5v14m6-14v14"/>',
 'loop':'<path d="m17 4 4 4-4 4M3 11V8h18M7 20l-4-4 4-4m14 1v3H3"/>',
 'skip':'<path d="M17 5v14M7 6l9 6-9 6z"/>',
 'undo':'<path d="M5 11h9a5 5 0 0 1 0 10M9 6l-5 5 5 5"/>',
 'redo':'<path d="M19 11h-9a5 5 0 0 0 0 10m5-15 5 5-5 5"/>',
 'export':'<path d="M12 16V3m-4 4 4-4 4 4M4 13v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/>',
 'expand':'<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',
 'grid':'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
 'folder':'<path d="M3 6h7l3 3h8v11H3z"/>',
 'image':'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.7"/><path d="m4 18 6-6 3 3 3-3 4 5"/>',
 'music':'<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
 'type':'<path d="M4 6h16M12 6v14m-4 0h8M4 6v4m16-4v4"/>',
 'layers':'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
 'spark':'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z"/>',
 'wand':'<path d="M4 20 16 8l4 4L8 24M17 2v4m-2-2h4M6 3v6M3 6h6"/>',
 'eye':'<path d="M2 12q10-12 20 0-10 12-20 0Z"/><circle cx="12" cy="12" r="3"/>',
 'eyeoff':'<path d="M3 4l18 16M2 12q4-4 7-5m4-1q5 .2 9 6l-4 4m-4 2Q8 20 2 12"/>',
 'lock':'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 'unlock':'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0"/>',
 'dots':'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 'search':'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 'volume':'<path d="M3 9h5l5-5v16l-5-5H3zM17 8q5 4 0 8m2-11q9 7 0 14"/>',
 'key':'<path d="m12 3 9 9-9 9-9-9Z"/>',
 'move':'<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-9 3-3 3 3 3m12-6 3 3-3 3m-9 3 3 3 3-3"/>',
 'hand':'<path d="M7 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8q0 7-7 7-6 0-9-9 1-3 4 0z"/>',
 'target':'<circle cx="12" cy="12" r="7"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><circle cx="12" cy="12" r="2"/>',
 'check':'<path d="m4 12 5 5L20 6"/>',
 'upload':'<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
 'scissors':'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 12 12M8 16 20 4"/>',
 'sliders':'<path d="M6 3v7m0 4v7M12 3v3m0 4v11m6-18v11m0 4v3M3 10h6m0-4h6m0 8h6"/>',
 'clock':'<circle cx="12" cy="12" r="9"/><path d="M12 6v7h5"/>',
 'home':'<path d="M3 10 12 3l9 7v11h-5v-7H8v7H3Z"/>',
 'close':'<path d="m6 6 12 12M18 6 6 18"/>',
 'info':'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
 'file':'<path d="M5 3h9l5 5v13H5Z M14 3v5h5"/>',
 'layout':'<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M8 9v11"/>',
 'link':'<path d="M10 7 8 5a4 4 0 0 0-5 5l3 3a4 4 0 0 0 5 0m2 4 2 2a4 4 0 0 0 5-5l-3-3a4 4 0 0 0-5 0M8 16l8-8"/>',
}
def I(k,cls=''):
    return f'<svg class="ico {cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{paths[k]}</svg>'
names=[('deep','深海来信','Letters from the Deep','氛围 / 低频'),('road','日落公路','Afterglow Highway','Indie / 轻律动'),('bloom','花的独白','Bloom Within','Ambient / 舒展'),('orbit','破碎星辰','Shattered Orbit','Cinematic'),('digital','数字回声','Digital Echo','Electronic'),('vinyl','黑胶时代','Vinyl Memories','Lo-fi / Warm')]
def art(name, cls='', extra=''):
    # Reuse renderer concept assets by relative path (no duplicate generated images).
    source_map = {'deep':'01-letters-from-the-deep.webp','road':'02-afterglow-highway.webp','bloom':'03-bloom-within.webp','orbit':'04-shattered-orbit.webp','digital':'05-digital-echo.webp','vinyl':'06-vinyl-memories.webp'}
    rel='../template-concepts/'+source_map[name] if (BASE.parent/'template-concepts'/source_map[name]).exists() else 'assets/'+name+'.svg'
    return f'<img class="art {cls}" src="{rel}" alt="{next((x[1] for x in names if x[0]==name),name)}概念插画" {extra}>'
def brand(theme,compact=False):
    marks={
        'a':'<path d="M3 24 9 6l5 13L20 6l5 13 5-13 5 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/><path d="M4 27h32" stroke="currentColor" stroke-opacity=".6" stroke-width="1.8"/>',
        'b':'<path d="M18 4C7 4 2 12 7 23c5 11 17 11 22 0C34 12 28 4 18 4Z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 17c7-8 10 8 14 0 4-8 9 8 14 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="4" r="2.5" fill="currentColor"/>',
        'c':'<circle cx="18" cy="18" r="14.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="18" cy="18" r="10.6" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="18" cy="18" r="4.2" fill="currentColor"/><path d="M18 3v9m0 12v9" stroke="currentColor" stroke-width="3.2"/>',
    }
    return f'<div class="brand"><svg class="logomark" viewBox="0 0 38 36" width="34" height="32" aria-hidden="true">{marks[theme]}</svg><div class="wordmark">Muse<span>Canvas</span>{"" if compact else "<small>GIVE SOUND A SHAPE.</small>"}</div></div>'
def badge(t='概念效果图 · 非运行产品'):
    return f'<span class="concept-badge"><b></b>{t}</span>'
def chip(t, cls=''):
    return f'<span class="chip {cls}">{t}</span>'
def button(t, i=None, kind='secondary', cls=''):
    return f'<button class="btn {kind} {cls}">{I(i) if i else ""}<span>{t}</span></button>'
def ib(i, label=None, cls=''):
    return f'<button class="iconbtn {cls}" title="{label or i}" aria-label="{label or i}">{I(i)}</button>'
def sectionhead(title,sub='',right=''):
    return f'<div class="sectionhead"><div><h2>{title}</h2>{f"<p>{sub}</p>" if sub else ""}</div>{right}</div>'
def cards(which=names[:4],style=''):
    return '<div class="cards '+style+'">'+''.join(
        f'<article class="template-card"><div class="card-art">{art(n[0])}<span class="template-index">{names.index(n)+1:02d}</span><div class="card-hover">{I("play")}</div></div><div class="template-meta"><div><h3>{n[1]}</h3><p>{n[2]}</p></div><span>{I("arrow")}</span></div></article>'
        for n in which)+'</div>'
def wavebars(n=155,seed=5):
    r=random.Random(seed); bars=[]
    for i in range(n):
        p=i/n
        envelope=.15+.36*math.exp(-((p-.27)/.16)**2)+.9*math.exp(-((p-.68)/.15)**2)+.22*math.exp(-((p-.91)/.09)**2)
        m=min(1,envelope*(.32+.68*abs(math.sin(i*1.66)))*(.74+.26*r.random()))
        bars.append(f'<i style="--h:{max(8,m*100):.1f}%;--i:{i}"></i>')
    return '<div class="wavebars" aria-label="示意波形，非实际音频分析">'+''.join(bars)+'</div>'
def homeheader(theme):
    return f'<header class="home-header">{brand(theme)}<nav><a class="active" href="#">工作室</a><a href="#">模板</a><a href="#">创作指南</a></nav><div class="head-actions">{badge()}{button("新建作品","plus","primary")}</div></header>'
def hero_art(theme,caption=True):
    return f'<div class="hero-art">{art("deep")}{f"""<div class="art-caption"><div><small>01 / 深海系列</small><h3>深海来信</h3><span>LETTERS FROM THE DEEP</span></div><div class="art-play">{I("play")}</div></div>""" if caption else ""}<span class="on-art-badge">ART DIRECTION / STATIC</span></div>'
def recent_row():
    return f'<div class="recentrow"><div class="recentthumb">{art("deep")}</div><div><strong>深海来信 · 创作示例</strong><small>本地工程示意 · 16:9</small></div>{ib("dots","更多")}</div>'
def workflow():
    return '<div class="workflow">'+''.join(f'<span><b>{i:02d}</b> {s}</span>' for i,s in enumerate(['导入音乐与图像','让音乐驱动画面','编辑并导出'],1))+'</div>'
def home_a():
    return f'''{homeheader('a')}<main class="home-a"><div class="home-topline"><span>WORKSPACE <strong>/ 01</strong></span><span>{I("check")}  本地创作 · 无需登录</span></div>
    <section class="hero-a"><div class="intro-copy"><div class="kicker"><i></i> MUSIC VISUAL STUDIO</div><h1>让声音，<br>有自己的<br><em>形状。</em></h1><p>从一首歌、一张图开始。将旋律变成可编辑、会呼吸的视觉作品。</p><div class="cta-row">{button("从素材开始","upload","primary")}{button("使用示例","play")}</div><div class="subnote">支持 MP3 / WAV / PNG / JPG　·　全部在本机处理</div></div>
    <div class="hero-display">{hero_art('a')}<div class="preview-footer"><span>{I("music")} <strong>DEMO SCENE</strong><small>音画联动示意</small></span>{wavebars(63)}<span class="mono">1:1 &nbsp; 16:9 &nbsp; 9:16</span></div></div></section>
    <div class="a-bottom"><div>{sectionhead("精选模板","为不同音乐找到自己的形状",'<a class="more">浏览全部 '+I('arrow')+'</a>')}{cards(names[:4])}</div><aside>{sectionhead("最近编辑",right='<span class="kicker">LOCAL</span>')}{recent_row()}<div class="new-project">{I("plus")}<span>打开已有工程</span></div></aside></div>{workflow()}</main>'''
def home_b():
    return f'''{homeheader('b')}<main class="home-b"><section class="hero-b">{art("deep")}<div class="b-shade"></div><div class="b-over"><div class="kicker"><i></i> A NEW MEDIUM FOR SOUND</div><h1>让声音，<br>有自己的形状。</h1><p>让图像与旋律共同流动。用自己的语言，<br>创造独一无二的音乐动态艺术。</p><div class="cta-row">{button("开始创作","plus","primary")}{button("体验示例","play","ghost")}</div><div class="b-local">{I("lock")} 文件仅在此设备处理</div></div><div class="b-artinfo"><div class="line"></div><small>01 / FEATURED ARTWORK</small><h3>深海来信</h3><p>Letters from the Deep</p><div class="b-miniwave">{wavebars(35)}<span>静态概念图</span></div></div></section>
    <section class="b-gallery">{sectionhead("挑一束光，开始作曲","/  六个不同的视觉语言",'<div class="gallery-nav">'+ib('left','上一组')+ib('right','下一组')+'</div>')}{cards(names[:5],"wide")}<div class="b-footer"><div class="b-recent">{I("clock")}<span>最近编辑</span><strong>深海来信 · 创作示例</strong><a>打开工程 {I("arrow")}</a></div>{workflow()}</div></section></main>'''
def knob(label,val,deg=40,cls=''):
    return f'<div class="knobfield {cls}"><div class="knob" style="--angle:{deg}deg"><i></i></div><strong class="mono">{val}</strong><span>{label}</span></div>'
def home_c():
    return f'''{homeheader('c')}<main class="home-c"><section class="lab-hero"><div class="lab-copy"><div class="kicker">SOUND DESIGN / VISUAL LAB <span>ISSUE 001</span></div><h1>让声音，<br>有自己的形状<span>。</span></h1><p>把专辑封面放上创作台。给音乐加一点光、风与时间，调出你的独家动态视觉。</p><div class="cta-row">{button("进入创作台","plus","primary")}{button("试用素材","play","secondary")}</div><div class="lab-note">{I("lock")} 不上传私人素材　/　工程保存于本地</div></div>
    <div class="lab-deck"><div class="deck-head"><span>MUSE / VISUAL MONITOR</span><span><i></i> STATIC CONCEPT</span></div><div class="deck-screen">{art('deep')}<div class="deck-print"><small>ARTWORK 001</small><strong>深海来信</strong></div></div><div class="deck-controls"><div class="deck-play">{I("play")}</div><div class="deck-wave">{wavebars(47)}<span>ILLUSTRATIVE WAVEFORM</span></div>{knob('层次','64%',60)}{knob('强度','35%',-32)}{knob('响应','42%',10)}</div><div class="deck-footer"><span>LETTERS FROM THE DEEP</span><span>01 · 16:9</span></div></div></section>
    <div class="lab-library"><div class="lab-title"><div class="kicker">SOUND / MATERIALS</div><h2>创作素材架</h2><p>先选好音色，再塑造画面。</p><a class="more">浏览全部 {I("arrow")}</a><div class="lab-recent">{I("clock")} 最近编辑 <strong>深海来信 · 示例</strong></div></div>{cards(names[:4],"lab-cards")}</div>{workflow()}</main>'''
# Editor common.
def editorheader(theme):
    return f'''<header class="editor-header">{brand(theme,True)}<div class="project-label"><strong>深海来信 · 创作示例</strong>{I("chev")}<small>{I("check")} 本地工程</small></div><div class="top-tools">{ib("undo","撤销")}{ib("redo","重做","muted")}<span class="vline"></span><button class="btn compact">16:9 {I("chev")}</button><button class="btn compact">1920 × 1080</button></div><div class="head-actions">{badge()}{button("预览","play","secondary")}{button("导出","export","primary")}</div></header>'''
def navrail(kind='a'):
    opts=[('grid','模板'),('folder','素材'),('image','图片'),('music','音乐'),('type','文字'),('layers','图层'),('spark','特效'),('wand','助手')]
    return '<nav class="rail">'+''.join(f'<button class="railitem {"active" if k=="layers" else ""}">{I(k)}<span>{t}</span></button>' for k,t in opts)+f'<div class="rail-bottom">{ib("layout","工作区")}</div></nav>'
def layer_list(kind='a'):
    lst=[('type','歌曲标题','文字 · 标题',''),('spark','水下光柱','光影 · 动态',''),('spark','浮游光点','粒子 · 音乐响应',''),('image','水母主体','深海来信 / Scene','selected'),('image','深海背景','基础背景 · 锁定','lock'),('music','原创示例音源','音频轨道','')]
    return '<div class="layer-list">'+''.join(
      f'<div class="layer-row {cl}"><span class="layer-thumb {"image-thumb" if k=="image" else ""}">{art("deep") if k=="image" else I(k)}</span><div class="layer-name"><strong>{t}</strong><small>{sub}</small></div><span class="row-control">{I("lock" if cl=="lock" else "eye")}</span></div>' for k,t,sub,cl in lst)+'</div>'
def layerpane(kind='a'):
    return f'''<aside class="layerpane"><div class="pane-head"><h3>工作区</h3>{ib("dots","工作区菜单")}</div><div class="pane-tabs"><button class="sel">图层 <b>6</b></button><button>素材</button></div><div class="listhead"><span>构成 / LAYERS</span>{ib("plus","添加图层")}</div>{layer_list(kind)}
    <div class="pane-stock"><div class="listhead"><span>配套视觉素材</span>{I("right")}</div><div class="stock-grid"><div>{art("road")}<small>日落公路</small></div><div>{art("bloom")}<small>花的独白</small></div></div></div><div class="pane-bottom">{I("lock")} 工程与音频本地保存</div></aside>'''
def stagestuff(theme):
    return f'''<div class="stage-toolbar"><div>{ib("move","选择","tool-selected")}{ib("hand","平移")}{ib("target","对齐与吸附")}<span class="vline"></span><span class="text-small">选中：水母主体</span></div><div><button class="btn compact">适应 {I("chev")}</button><button class="btn compact mono">72%</button>{ib("expand","全屏预览")}</div></div>
    <div class="canvas-scroll"><div class="canvas-object"><div class="canvas-ruler"><span>0</span><span>480</span><span>960</span><span>1440</span><span>1920</span></div><div class="actual-canvas">{art("deep")}<div class="album-overlay"><div class="album-kicker">MUSE / CONCEPT SCENE 001</div><div class="album-title">深海来信</div><div class="album-en">LETTERS<br>FROM THE DEEP</div><div class="album-bar"></div><div class="album-credit">ORIGINAL DEMO / 2026</div></div><div class="guide-h"></div><div class="guide-v"></div><div class="selection"><i></i><i></i><i></i><i></i><span>水母主体</span></div><div class="safe">16:9 安全区</div></div><div class="canvas-status"><span>{I("grid")} 1920 × 1080 · 16:9</span><span>静态场景概念 · 非运行渲染</span></div></div></div>
    <div class="transport">{ib("skip","返回起点","reverse")}{ib("play","播放","transport-play")}{ib("skip","下一段")}{ib("loop","循环","tool-selected")}<span class="time mono">00:12.48 <small>/ 00:45.00</small></span><span class="transport-end"></span>{I("volume")}<span class="vol-line"></span><span class="text-small">100%</span></div>'''
def slider(label,value,pct,sub=''):
    return f'<div class="field"><div class="field-title"><span>{label}</span><span class="value mono">{value}</span>{ib("key","设置关键帧","keybtn")}</div><div class="range" style="--range:{pct}%"><i></i></div>{f"<div class='field-note'>{sub}</div>" if sub else ""}</div>'
def inspector(theme='a'):
    if theme=='c':
        return f'''<aside class="inspector analog-inspect"><div class="pane-head"><h3>参数调音台</h3>{ib("dots","更多")}</div><div class="pane-tabs"><button class="sel">参数</button><button>映射</button><button>关键帧</button></div><div class="insp-selected">{art("deep")}<div><strong>水母主体</strong><small>SCENE 04 / DEEP SEA</small></div>{I("eye")}</div>
        <div class="inspector-scroll"><div class="rack-section"><div class="listhead">01 / TRANSFORM <span>变换</span></div><div class="numbergrid"><label>X <span>960</span></label><label>Y <span>540</span></label><label>W <span>1024</span></label><label>H <span>768</span></label></div><div class="rack-knobs">{knob('旋转','0°',0)}{knob('不透明','100%',120)}</div></div>
        <div class="rack-section"><div class="listhead">02 / MOTION <span>自然运动</span></div><div class="rack-knobs">{knob('摆动速度','0.65',-15)}{knob('脉冲强度','38%',-32)}{knob('光泽','22%',-60)}</div></div>
        <div class="rack-section"><div class="listhead">03 / AUDIO MAP <span>低频</span></div><div class="switchrow">音乐响应 <span class="switch on"></span></div>{slider("响应量","42%",42)}<small class="field-note">低频 · 自然衰减</small></div>
        </div><div class="inspector-footer">{button("添加特效","plus","secondary")}{button("AI 助手","wand","secondary")}</div></aside>'''
    return f'''<aside class="inspector"><div class="pane-head"><h3>{"对象属性" if theme=="a" else "场景 · Inspector"}</h3>{ib("dots","更多")}</div><div class="pane-tabs"><button class="sel">属性</button><button>映射</button><button>关键帧</button></div><div class="insp-selected">{art("deep")}<div><strong>水母主体</strong><small>SCENE OBJECT / 04</small></div>{ib("eye","显示")}</div>
    <div class="inspector-scroll"><div class="insp-section"><div class="listhead">变换 <span>{I("chev")}</span></div><div class="numbergrid"><label>X <span>960</span></label><label>Y <span>540</span></label><label>W <span>1024</span></label><label>H <span>768</span></label></div><div class="inline-fields"><label>旋转 <span class="value mono">0°</span></label><label>比例 {I("link")}</label></div>{slider("不透明度","100%",100)}</div>
    <div class="insp-section"><div class="listhead">自然运动 <span>{I("chev")}</span></div>{slider("触须摆动","0.65×",65)}{slider("水母脉冲","38%",38)}<div class="switchrow"><span>自然衰减</span><span class="switch on"></span></div></div>
    <div class="insp-section audio-map"><div class="listhead">音画联动 <span class="small-label">LOW</span></div><div class="switchrow"><span>绑定低频能量</span><span class="switch on"></span></div>{slider("响应强度","42%",42)}<div class="field-note">低频驱动脉冲，不发生瞬时闪白。</div></div>
    </div><div class="inspector-footer">{button("添加特效","plus","secondary")}{button("AI 助手","wand","secondary")}</div></aside>'''
def timeline(theme='a'):
    tracks=[('music','示例音源','audio','0','100'),('type','歌曲标题','txt','0','61'),('spark','浮游光点','fx','15','75'),('image','水母主体','selected','0','96')]
    tmp=[]
    for i,(k,t,c,l,w) in enumerate(tracks):
        keys=(''.join(f'<b style="left:{x}%" class="keyframe"></b>' for x in (9,29,55,83)) if c=='selected' else ''.join(f'<b style="left:{x}%" class="keyframe"></b>' for x in (17,62)) if c=='fx' else '')
        tmp.append(f'<div class="trackhead {"sel" if c=="selected" else ""}">{I(k)}<span>{t}</span>{I("eye")}</div>')
        tmp.append(f'<div class="trackbody {"sel" if c=="selected" else ""}"><div class="clip {c}" style="left:{l}%;width:{w}%"><span>{t}</span>{wavebars(120) if c=="audio" else keys}</div></div>')
    return f'''<section class="timeline"><div class="timeline-top"><div class="timeline-title"><h3>时间轴</h3><span>TIME / 00:45</span></div><div class="timeline-tools">{I("scissors")} {I("key")} <span class="vline"></span>{I("loop")} <span class="text-small">循环区间 00:08 — 00:22</span></div><div class="timeline-end"><span>−</span><span class="timeline-zoom"></span><span>＋</span><span class="mono">100%</span>{ib("dots","时间轴菜单")}</div></div>
    <div class="timeline-grid"><div class="trackhead timeline-label"><span>轨道</span>{I("plus")}</div><div class="ruler"><div class="looparea"></div><div class="ticks">{''.join(f"<span><b>00:{i:02}</b></span>" for i in [0,5,10,15,20,25,30,35,40,45])}</div></div>{''.join(tmp)}<div class="playhead"><b>12.48</b></div></div>
    <div class="timeline-bottom"><span>拖动移动播放指针 · 点击菱形设置关键帧</span><span>波形与数值为设计示意</span></div></section>'''
def editor_a():
    return f'''{editorheader('a')}<main class="editor-a">{navrail()}{layerpane()}<section class="stage">{stagestuff("a")}</section>{inspector("a")}{timeline("a")}</main>'''
def atelier_drawer():
    return f'''<aside class="atelier-tools"><div class="pane-head"><h3>画廊</h3>{ib("plus","导入素材")}</div><div class="atelier-tabs"><button class="sel">模板</button><button>素材</button><button>图层</button></div><div class="mini-gallery">{''.join(f'<article class="{"sel" if i==0 else ""}">{art(n[0])}<div><strong>{n[1]}</strong><span>{i+1:02d}</span></div></article>' for i,n in enumerate([names[0],names[2],names[1]]))}</div><div class="atelier-bottom">{button("所有模板","grid","secondary")}</div></aside>'''
def editor_b():
    return f'''{editorheader('b')}<div class="atelier-mode"><span class="mode-id">STUDIO / 01</span><div><button class="sel">{I("image")} 创作画面</button><button>{I("layers")} 编排图层</button><button>{I("spark")} 动态特效</button><button>{I("wand")} AI 助手</button></div><span><b></b> 深海来信 / 当前风格</span></div><main class="editor-b">{atelier_drawer()}<section class="stage">{stagestuff("b")}</section>{inspector("b")}{timeline("b")}</main>'''
def editor_c():
    return f'''{editorheader('c')}<div class="lab-editor-mode"><span>VISUAL MIX / 01</span><div>{''.join(f'<button class="{"sel" if k=="layers" else ""}">{I(k)}{t}</button>' for k,t in [('grid','模板'),('folder','素材'),('image','图片'),('music','音乐'),('type','文字'),('layers','图层'),('spark','特效'),('wand','AI 助手')])}</div><span><b></b> 本地编辑</span></div><main class="editor-c">{layerpane('c')}<section class="stage">{stagestuff("c")}</section>{inspector("c")}{timeline("c")}</main>'''
def page(theme,view):
    fun=globals()[view+'_'+theme]
    title={'a':'Obsidian Studio','b':'Aurora Atelier','c':'Analog Lab'}[theme]
    return f'''<!doctype html><html lang="zh-CN" data-theme="{theme}" data-view="{view}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MuseCanvas / {title} / {view}概念探索</title><link rel="stylesheet" href="concepts.css"></head><body>{fun()}</body></html>'''
for theme in ['a','b','c']:
    for view in ['home','editor']:
        (BASE/f'{theme}-{view}.html').write_text(page(theme,view),encoding='utf8')
