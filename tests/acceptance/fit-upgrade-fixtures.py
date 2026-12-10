"""Independent on-disk synthetic boards and browser geometry oracle (no product imports)."""
import math
import unicodedata
from live import blank, rectangle


# ID suffix, native type, exact underlying text, font family, em size, rotation.
CASES = (
    ('short', 'rectangle', 'Fit me', 2, 14, 0),
    ('large', 'rectangle', 'Fit me', 2, 32, 0),
    ('ellipse', 'ellipse', 'Read the long label\nincluding the second line', 3, 16, 0),
    ('diamond', 'diamond', '東京 🙂 e\u0301 — four words', 2, 21, .29),
    ('sticky', 'stickynote', 'Plan A\n\nPlan B', 2, 18, 0),
    ('long', 'rectangle', 'antidisestablishmentarianism_' * 3, 3, 14, 0),
    ('undersize', 'rectangle', 'A handwritten label has room to breathe', 5, 22, 0),
    ('locked', 'rectangle', 'Locked box never changes', 2, 20, 0),
    ('empty', 'rectangle', '   ', 2, 16, 0),
    ('rounded-edge','rectangle','\n'.join(['MATH NUCLEI BOUNDARY TEST']*12),2,12,0),
    ('rounded-center','rectangle','\n'.join(['MATH NUCLEI BOUNDARY TEST']*12),2,12,0),
)
REQUIRED = ('short', 'large', 'ellipse', 'diamond', 'long', 'undersize','rounded-center')
POS = ('x', 'y', 'width', 'height', 'angle')
STABLE = ('id','type','fontFamily','fontSize','lineHeight','originalText','containerId','boundElements','angle','groupIds','frameId','locked','strokeColor','backgroundColor','customData')


def drawing(prefix=''):
    scene = blank()
    scene['appState']['fitFixtureLegacyField'] = 'keep this unknown field'
    for i, (short, kind, label, family, size, angle) in enumerate(CASES):
        key = prefix + short
        x, y = (i % 3) * 575 + 50, (i // 3) * 370 + 50
        s = rectangle(i + 1)
        s.update(id=key, type=kind, x=x, y=y, width=510, height=315, angle=angle,
                 strokeColor='#112244', backgroundColor='#feec99' if kind == 'stickynote' else '#ddf4fb',
                 boundElements=[{'type':'text', 'id':key+'-label'}], locked=short=='locked',
                 customData={'legacyFixture': short})
        if kind == 'stickynote': s['baseHeight'] = s['height']
        if short.startswith('rounded-'):s.update(width=265,height=267,roundness={'type':3},strokeWidth=3,roughness=0,backgroundColor='#afe8ee',strokeColor='#116788')
        if short=='undersize':s.update(width=32,height=20)
        t = rectangle(i+51)
        t.update(id=key+'-label', type='text', x=x+140, y=y+105, width=230, height=size*1.25*len(label.split('\n')),
                 text=label, originalText=label, containerId=key, angle=angle, fontSize=size, fontFamily=family,
                 lineHeight=1.25, textAlign='center', verticalAlign='middle', autoResize=True, customData={'label':short})
        if short.startswith('rounded-'):
            edge=short=='rounded-edge';t.update(x=x+(5 if edge else 41),y=y+(5 if edge else 43.5),width=183,height=180,strokeColor='#25042e',textAlign='left' if edge else 'center',verticalAlign='top' if edge else 'middle')
        if short=='undersize':t.update(x=x+3,y=y+2,width=26,height=27.5,textAlign='left',verticalAlign='top')
        if short=='ellipse':t.update(textAlign='right',verticalAlign='bottom')
        scene['elements'].extend((s, t))
    lone=rectangle(110); lone.update(id=prefix+'unbound',type='text',x=1700,y=100,width=120,height=20,text='Plain text',originalText='Plain text',fontFamily=2,fontSize=16,lineHeight=1.25,textAlign='left',verticalAlign='top',containerId=None,autoResize=True)
    # This connector is anchored to two objects. Never accept a lost/rewired binding.
    arr=rectangle(120); arr.update(id=prefix+'wire',type='arrow',x=560,y=207.5,width=65,height=0,points=[[0,0],[65,0]],startArrowhead=None,endArrowhead='arrow',lastCommittedPoint=None,elbowed=False,startBinding={'elementId':prefix+'short','focus':0,'gap':0,'fixedPoint':[1,.5],'mode':'orbit'},endBinding={'elementId':prefix+'large','focus':0,'gap':0,'fixedPoint':[0,.5],'mode':'orbit'})
    for suffix in ('short','large'):
        next(e for e in scene['elements'] if e['id']==prefix+suffix)['boundElements'].append({'type':'arrow','id':arr['id']})
    scene['elements'].extend((lone,arr))
    return scene


def index(elements): return {e['id']:e for e in elements if not e.get('isDeleted')}
def geom(e): return tuple(e.get(k) for k in POS)
def center(e): return e['x']+e['width']/2, e['y']+e['height']/2

# Browser's independent canvas measureText implementation, observed on the REAL document.
# Uses Helvetica, Cascadia and the actual default handwritten font in the respective pane.
MEASURE = '''async e=>{await document.fonts.ready;const family=e.fontFamily===3?'Cascadia, monospace':e.fontFamily===5?'Excalifont, Xiaolai, sans-serif':'Helvetica, Arial, sans-serif';const c=document.createElement('canvas').getContext('2d');c.font=`${e.fontSize}px ${family}`;return (e.text||'').split('\\n').map(s=>{const m=c.measureText(s);return {advance:m.width,left:m.actualBoundingBoxLeft,right:m.actualBoundingBoxRight,ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent};});}'''

def optical_check(target, s, l):
    """Test visible ink at all four corners against the shape, not just the text's reported width."""
    metrics = target.evaluate(MEASURE,l)
    assert metrics and s['width']>0 and s['height']>0
    cx, cy = center(s); cw, ch = s['width']/2, s['height']/2
    assert abs(l['angle']-s['angle']) < 1e-5, ('rotation', s['id'], s['angle'], l['angle'])
    worst=0.0; nonempty=0
    for row, m in enumerate(metrics):
        if not m['advance']:continue
        nonempty+=1
        factor = {'left':0,'center':.5,'right':1}[l['textAlign']]
        anchor = l['x'] + factor*l['width'] - factor*m['advance']
        x1=anchor-m['left'];x2=anchor+m['right']; h=l['fontSize']*l['lineHeight']
        # Conservative em line box with 1 px tolerance for native baseline rounding.
        y1=l['y']+row*h+1; y2=l['y']+(row+1)*h-1
        for x in (x1,x2):
            for y in (y1,y2):
                dx,dy=abs((x-cx)/cw),abs((y-cy)/ch)
                norm=dx+dy if s['type']=='diamond' else math.hypot(dx,dy) if s['type']=='ellipse' else max(dx,dy)
                if s['type']=='rectangle' and s.get('roundness'):
                    r=min(32,cw/2,ch/2);bx=cw-abs(x-cx);by=ch-abs(y-cy)
                    assert min(bx,by)>=-.45 and math.hypot(max(0,r-bx),max(0,r-by))<=r+.45,('glyph crosses rounded area',s['id'],row)
                worst=max(worst,norm)
    assert nonempty and worst<=1.005, ('visual protrusion',s['id'],round(worst,4),s['width'],s['height'],l['text'])
    return {'boundingRatio':round(worst,4),'fontFamily':l['fontFamily'],'fontSize':l['fontSize'],'lines':len(metrics)}


def diff_checks(before,after,prefix,target):
    a,b=index(before),index(after); assert set(a)==set(b),'IDs lost or added'
    notes={}
    for ident,old in a.items():
        for field in STABLE:
            assert old.get(field)==b[ident].get(field),('legacy property changed',ident,field)
    for short in REQUIRED:
        k=prefix+short; s,l=b[k],b[k+'-label']; old=a[k]
        assert geom(s)!=geom(old),('still original size',k)
        assert math.dist(center(s),center(old))<.8,('center drift',k,center(s),center(old))
        if short=='undersize':
            assert s['width']>old['width'] and s['height']>l['fontSize']*l['lineHeight'],('undersized fixture did not expand in width',k)
            if old['height']<l['fontSize']*l['lineHeight']:assert s['height']>old['height']
        else:
            assert s['width']*s['height']<old['width']*old['height']*.90,('did not meaningfully tighten oversized fixture',k)
        assert l.get('originalText')==a[k+'-label']['originalText']
        assert unicodedata.normalize('NFC',''.join(l['text'].split()))==unicodedata.normalize('NFC',''.join(l['originalText'].split())),('display text changed',k)
        notes[k]=optical_check(target,s,l)
    sm,bg=b[prefix+'short'],b[prefix+'large']; assert bg['height']>sm['height']*1.3 and bg['width']>sm['width']*1.3,('font scaling', sm['width'],bg['width'])
    for name in ('locked','locked-label','empty','empty-label','unbound','sticky','sticky-label','rounded-edge','rounded-edge-label'):
        assert b[prefix+name]==a[prefix+name],('non-target mutated',name)
    edge=prefix+'wire'; old,new=a[edge],b[edge]
    for k in ('startBinding','endBinding'):
        assert new[k]['elementId']==old[k]['elementId'],('connector lost',k)
    # Both initial attachments are at the true middle of their faces, with zero gap.
    # A stable binding ID alone is not evidence the drawn line still meets the box.
    for k, point, side in [('startBinding',new['points'][0],1),('endBinding',new['points'][-1],0)]:
        box=b[new[k]['elementId']]; endpoint=(new['x']+point[0],new['y']+point[1]);face=(box['x']+side*box['width'],box['y']+box['height']/2)
        oldbox=a[old[k]['elementId']]; op=old['points'][0 if side else -1]; oldface=(oldbox['x']+side*oldbox['width'],oldbox['y']+oldbox['height']/2)
        oldgap=(old['x']+op[0]-oldface[0],old['y']+op[1]-oldface[1]);gap=(endpoint[0]-face[0],endpoint[1]-face[1])
        assert math.dist(gap,oldgap)<.8,('detached visible connector',k,gap,oldgap)
    notes['safeSkips']=['sticky (native owned layout)','locked box','empty label','unbound text','unfit corner-aligned rounded rectangle'];notes['attachmentEndpointsVerified']=2
    return notes
