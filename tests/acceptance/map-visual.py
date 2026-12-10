#!/usr/bin/env python3
"""Independent views of the pure engine's actual coordinates (not native app screenshots).
Usage: python3 tests/acceptance/map-visual.py <corpus output dir>. Writes PNGs there only."""
import sys, json, math
from pathlib import Path
from functools import lru_cache
from PIL import Image,ImageDraw,ImageFont
D=Path(sys.argv[1])
@lru_cache(None)
def font(size,bold=False):
    path='/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if bold else '')+'.ttf'
    try:return ImageFont.truetype(path,max(7,round(size)))
    except OSError:return ImageFont.load_default()
NAVY='#172d41'; FADE='#627183'; BLUE='#356075'; TEAL='#287766'; APRICOT='#fbecce'; LIGHT='#f6fafb'
def frame(d,box,g,r,after=True):
    x0,y0,x1,y1=box
    obs=g.get('obstacles',[]);ns={n['id']:n for n in g['nodes']}; edge={e['id']:e for e in g['edges']}
    P=r['positions'];R=r['routes']
    pts=[p for e in R for p in e['points']]+[(n['x'],n['y']) for n in P+obs]+[(n['x']+n['width'],n['y']+n['height']) for n in P+obs]
    if not pts:return
    x,y=map(min,zip(*pts));X,Y=map(max,zip(*pts))
    scale=min((x1-x0-26)/max(1,X-x),(y1-y0-26)/max(1,Y-y))
    tx=x0+(x1-x0-scale*(X-x))*.5-scale*x;ty=y0+(y1-y0-scale*(Y-y))*.5-scale*y
    def xy(p):return (p[0]*scale+tx,p[1]*scale+ty)
    def rect(n):return (xy((n['x'],n['y'])),xy((n['x']+n['width'],n['y']+n['height'])))
    def role(n):return n['id']==g.get('hub')
    for o in obs:d.rectangle(rect(o),fill='#f1e5da',outline='#976f54',width=1)
    for e in R:
        pp=[xy(p) for p in e['points']]
        if len(pp)<2:continue
        d.line(pp,fill='#466476' if after else '#8f9ca7',width=2 if scale>.33 else 1)
        a,b=pp[-2],pp[-1];v=math.dist(a,b)
        if v>3 and scale>.19:
            u=((b[0]-a[0])/v,(b[1]-a[1])/v);l=min(6,max(3,6*scale));v1=(-u[1],u[0])
            d.polygon([b,(b[0]-l*u[0]+l*.49*v1[0],b[1]-l*u[1]+l*.49*v1[1]),(b[0]-l*u[0]-l*.49*v1[0],b[1]-l*u[1]-l*.49*v1[1])],fill='#466476')
    for item in P:
        n={**ns[item['id']],**item};(a,b),(c,e)=rect(n);bg=APRICOT if role(n) else '#e5f3ef' if after else '#edf1f5';border='#b5773c' if role(n) else TEAL if after else '#8796a4'
        if n.get('locked'):bg='#e6e6f4';border='#756ca2'
        d.rounded_rectangle((a,b,c,e),radius=min(7,(e-b)/6),fill=bg,outline=border,width=2 if scale>.42 and role(n) else 1)
        if (e-b)<11 or (c-a)<19:continue
        label=n.get('label',n['id']); f=font(max(8,min((e-b)*.45, n.get('fontSize',16)*scale*.80,18)),role(n))
        if d.textlength(label,font=f)>c-a-6:
            # Keep true boxes and display budget. Never stretch the diagram to fit a label.
            while len(label)>2 and d.textlength(label+'…',font=f)>c-a-5:label=label[:-1]
            label+='…'
        center=((a+c)/2,(b+e)/2)
        if d.textlength(label,font=f)<c-a:d.text(center,label,fill=NAVY,font=f,anchor='mm')
def source(g):
    return {'positions':g['nodes'],'routes':[{'id':e['id'],'points':[[n['x']+n['width']/2,n['y']+n['height']/2] for k in ('source','target') for n in g['nodes'] if n['id']==e[k]]} for e in g['edges']]}
metrics=json.loads((D/'metrics.json').read_text())['reports'];pictures=[]
for m in metrics:
    if not m['ok'] or not (D/(m['fixture']+'.json')).exists():continue
    data=json.loads((D/(m['fixture']+'.json')).read_text());g,r=data['input'],data['result']
    img=Image.new('RGB',(1500,665),'#ffffff');d=ImageDraw.Draw(img)
    d.text((24,17),g['name'].replace('-',' ').title(),font=font(24,True),fill=NAVY)
    d.text((25,54),'Independent geometry rendering  ·  '+str(len(g['nodes']))+' boxes  ·  '+str(len(g['edges']))+' bound connectors',font=font(16),fill=FADE)
    for i,word in enumerate(('SCRAMBLED','ORGANIZED')):
        off=i*744;d.rounded_rectangle((14+off,86,740+off,637),radius=10,outline='#dce6e8',fill=LIGHT if i else '#f7f8fa')
        d.text((28+off,100),word,font=font(14,True),fill=TEAL if i else FADE)
        frame(d,(20+off,132,734+off,573),g,r if i else source(g),bool(i))
        x=m['after'] if i else m['before']
        d.text((26+off,593),str(x['nodeOverlaps'])+' box overlaps    •    '+str(x['unrelatedBodyPenetrations'])+' arrow/body hits    •    '+str(x['properUnrelatedCrossings'])+' strict crossings',font=font(15),fill=NAVY)
    stem=g['name']+'-geometry.png';img.save(D/stem);pictures.append((g['name'],img.copy()))
selected=[q for q in pictures if q[0] in {'weighted-study-tree','fixed-walls-and-locked-anchors','nonplanar-K3-3','dense-cyclic-mixed','100-node-tree','500-node-tree'}]
if selected:
    thumb=Image.new('RGB',(1200,math.ceil(len(selected)/2)*266),'#ffffff')
    for i,(_,im) in enumerate(selected):im.thumbnail((600,266));thumb.paste(im,(i%2*600,i//2*266))
    thumb.save(D/'map-contact-sheet.png')
print('Rendered',len(pictures),'independent geometry comparisons.')

