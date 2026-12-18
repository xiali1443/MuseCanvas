"""Calculate the UI role contrast that can be evaluated from declared opaque colors.
Actual renderer art overlays and component states require independent browser QA too.
"""
from pathlib import Path
import json,re
root=Path(__file__).resolve().parents[2]
tokens=(root/'src/theme/tokens.css').read_text()
colors=dict(re.findall(r'(--mc-[\w-]+):\s*#([0-9a-fA-F]{6})(?=;)', tokens))
def lum(raw):
    parts=[int(raw[i:i+2],16)/255 for i in (0,2,4)]
    return sum(k*(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for k,x in zip((.2126,.7152,.0722),parts))
def ratio(f,b):
    a,z=sorted([lum(colors[f'--mc-{f}']),lum(colors[f'--mc-{b}'])])
    return (z+.05)/(a+.05)
tests=[]
def add(f,b,min_):
    v=ratio(f,b)
    tests.append({'foreground':f,'background':b,'ratio':round(v,3),'required':min_,'passed':v>=min_})
surfaces=['bg','panel','panel-2','panel-3','selected']
for f in ['text','text-muted','text-soft','accent','focus']:
    for b in surfaces:
        add(f,b,4.5 if f!='focus' else 3)
for f in ['border-control','selection-border']:
    for b in ['panel','panel-2','panel-3','selected']:
        add(f,b,3)
for f in ['accent','accent-hover','accent-pressed']:
    add('on-accent',f,4.5)
for role in ['success','warning','danger','info']:
    add(role,role+'-bg',4.5)
    add(role,'panel',4.5)
for f,b in [('track-audio-text','track-audio'),('track-effect-text','track-effect'),('track-text-ink','track-text'),('track-active-text','track-active')]:
    add(f,b,4.5)
results={'count':len(tests),'passed':sum(t['passed'] for t in tests),'minimum':min(t['ratio'] for t in tests),'cases':tests}
out=Path(__file__).parent/'evidence'
out.mkdir(exist_ok=True)
(out/'contrast.json').write_text(json.dumps(results,indent=2),encoding='utf8')
print('Contrast declared-role checks:',results['passed'],'/',results['count'],'min',results['minimum'])
print('Failures:',[x for x in tests if not x['passed']])
assert results['passed']==results['count']
