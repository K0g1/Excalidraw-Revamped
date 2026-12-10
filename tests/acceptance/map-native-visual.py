#!/usr/bin/env python3
"""Render independent geometry receipts inside the genuine bundled Excalidraw renderer.
Offline, synthetic board, no real account, folder, host, or network access. This is native
visualization of the solver output, not evidence of installed UI/undo/persistence. """
import argparse,importlib.util,json,math,mimetypes,sys,time
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
def make(h,frame,g,res):
    scene=h.blank();ns={n['id']:n for n in g['nodes']};edge={e['id']:e for e in g['edges']};d={}
    if res is None:
        pos=g['nodes'];routes=[]
        for a in g['edges']:
            ends=[]
            for name in ('source','target'):
                n=ns[a[name]];ends.append([n['x']+n['width']/2,n['y']+n['height']/2])
            routes.append({'id':a['id'],'points':ends})
    else:pos=res['positions'];routes=res['routes']
    labels=frame.evaluate("""ns=>{const c=document.createElement('canvas').getContext('2d');return ns.map(n=>{c.font=n.fontSize+'px Arial';return c.measureText(n.label).width;});}""",g['nodes'])
    widths={n['id']:z for n,z in zip(g['nodes'],labels)}
    for j,n in enumerate(pos):
        meta=ns[n['id']];id=n['id'];a=h.F.rectangle(j+1);t=h.F.rectangle(j+2001)
        a.update(id=id,type='rectangle',x=n['x'],y=n['y'],width=n['width'],height=n['height'],backgroundColor='#ffdfa0' if id==g.get('hub') else '#dcf4eb',strokeColor='#255a50',roughness=0,roundness=None,strokeWidth=1,boundElements=[{'id':id+'/label','type':'text'}],locked=bool(meta.get('locked')))
        fs=meta['fontSize'];ww=min(a['width']-8,widths[id]);text=meta.get('label',id)
        t.update(id=id+'/label',type='text',x=a['x']+(a['width']-ww)/2,y=a['y']+(a['height']-fs*1.25)/2,width=ww,height=fs*1.25,strokeColor='#202b41',fontFamily=2,fontSize=fs,autoResize=True,lineHeight=1.25,containerId=id,textAlign='center',verticalAlign='middle',text=text,originalText=text,roughness=0)
        scene['elements'].extend((a,t));d[id]=a
    for j,n in enumerate(g.get('obstacles',[])):
        a=h.F.rectangle(j+4001);a.update(id='fixture-obstacle/'+str(j),x=n['x'],y=n['y'],width=n['width'],height=n['height'],strokeColor='#9f7a58',backgroundColor='#efdbba',locked=True);scene['elements'].append(a)
    arrows=[]
    for j,r in enumerate(routes):
        e=edge[r['id']];pts=r['points'];x,y=pts[0];q=[[v[0]-x,v[1]-y] for v in pts]
        a=h.F.rectangle(j+6001);a.update(id='wire/'+r['id'],type='arrow',x=x,y=y,width=max(p[0] for p in q)-min(p[0] for p in q),height=max(p[1] for p in q)-min(p[1] for p in q),roughness=0,roundness=None,strokeColor='#425674',strokeWidth=1,points=q,startArrowhead=None,endArrowhead='arrow',elbowed=False,lastCommittedPoint=None)
        for field,k,i in [('startBinding','source',0),('endBinding','target',-1)]:
            b=d[e[k]];b['boundElements'].append({'type':'arrow','id':a['id']});uv=[max(0,min(1,(pts[i][0]-b['x'])/b['width'])),max(0,min(1,(pts[i][1]-b['y'])/b['height']))]
            a[field]={'elementId':b['id'],'mode':'orbit','gap':0,'focus':0,'fixedPoint':uv}
        arrows.append(a)
    scene['elements']=arrows+scene['elements'];return scene
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--extension',type=Path,required=True);ap.add_argument('--support',type=Path,required=True);ap.add_argument('--corpus',type=Path,required=True);ap.add_argument('--native-sources',type=Path);ap.add_argument('--diagnose',action='store_true');ap.add_argument('--native-metrics',type=Path);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--browser',default='/tmp/chromium');ap.add_argument('--fixtures',default='weighted-study-tree,nonplanar-K3-3,dense-cyclic-mixed,500-node-tree')
    ar=ap.parse_args();ext=ar.extension.resolve();out=ar.out.resolve();out.mkdir(parents=True,exist_ok=True)
    sys.path.insert(0,str(ar.support));sp=importlib.util.spec_from_file_location('ref_fixture',ar.support/'fit-upgrade.py');h=importlib.util.module_from_spec(sp);sp.loader.exec_module(h)
    site='https://excalidraw.com/';realm='https://qa-native-iframe.test/'
    rows=[];with_browsed=[]
    with sync_playwright() as play:
        browser=play.chromium.launch(executable_path=ar.browser,headless=True,args=['--disable-dev-shm-usage']);ct=browser.new_context(viewport={'width':1400,'height':860},device_scale_factor=1)
        def serve(route):
            u=route.request.url
            if u==site:return route.fulfill(content_type='text/html',body='<style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><iframe src="'+realm+'editor-pane.html"></iframe>')
            if u.startswith(realm):
                f=(ext/unquote(urlsplit(u).path).lstrip('/')).resolve()
                if f.is_relative_to(ext) and f.is_file():return route.fulfill(content_type=mimetypes.guess_type(f.name)[0] or 'application/octet-stream',body=f.read_bytes())
            with_browsed.append(u);return route.abort()
        ct.route('**/*',serve);pg=ct.new_page();pg.goto(site);pg.wait_for_timeout(150);fr=next(f for f in pg.frames if f.url.startswith(realm))
        pg.evaluate("""origin=>{const ch=new MessageChannel(),replies=new Map();let count=0;window.requestScene=(op,value)=>new Promise((y,n)=>{const id=++count;replies.set(id,[y,n]);ch.port1.postMessage({id,op,value});});ch.port1.onmessage=e=>{const m=e.data,f=replies.get(m.id);if(f){replies.delete(m.id);m.ok?f[0](m.result):f[1](Error(m.error));}};document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},origin,[ch.port2]);}""",realm.rstrip('/'))
        assert pg.evaluate("requestScene('ready')")['available'];h.await_native(fr)
        if ar.native_sources:
            assert ar.native_metrics and ar.native_metrics.is_file()
            for file in [ar.native_metrics,ar.native_sources/'editor-fit.js',ar.native_sources/'editor-organize.js',ar.native_sources/'organize-layout.js']:
                module=file.read_text()
                if ar.diagnose and file.name=='editor-organize.js':
                    marker='if(curveHits(segment,inflate(b,pad),0))stopped("An arrow’s drawn stroke or arrowhead would touch another item. Make room around the fixed items, then try again. Nothing was changed.");'
                    replace='if(curveHits(segment,inflate(b,pad),0))stopped("Native ink collision (diagnostic-identities only): "+JSON.stringify({edge:e.id,start:e.startBinding?.elementId,end:e.endBinding?.elementId,obstacle:b.id,owner:b.owner,bounds:b,inkSegment:segment,pad,route:e.points.map(p=>[p[0]+e.x,p[1]+e.y]),stroke:e.strokeWidth,rough:e.roughness}));'
                    assert module.count(marker)==1;module=module.replace(marker,replace)
                fr.evaluate(module)
            assert fr.evaluate('()=>!!(globalThis.RevFitMetrics?.ink && globalThis.RevEditorOrganize?.verifyRoutes && globalThis.RevampedOrganizeLayout?.layoutMindmap)')
        for name in ar.fixtures.split(','):
            f=json.loads((ar.corpus/(name+'.json')).read_text());g,r=f['input'],f['result']
            for stage,geom in [('before',None),('after',r)]:
                sc=make(h,fr,g,None if ar.native_sources else geom);pg.evaluate("s=>requestScene('load',s)",sc);pg.wait_for_timeout(350)
                if ar.native_sources and stage=='after':
                    proof=fr.evaluate("""async()=>{const api="""+h.NATIVE+""",org=RevEditorOrganize;
                      async function solve(es){const prep=await org.prepare(es,[],{}, {},document,()=>{});if(prep.empty)throw Error(prep.message);
                        const attempts=[];
                        for(const inkClearance of org.inkRetryClearance||[0]){
                          const layout=RevampedOrganizeLayout.layoutMindmap({...prep.graph,inkClearance});
                          if(!layout.ok){attempts.push({inkClearance,refused:layout.reason});continue;}
                          const edits=org.finish(prep,layout);
                          if(edits.patches.size){try{await org.verifyRoutes(es,edits.patches,[...prep.m.edges.keys()]);}
                            catch(e){if(e.organizeInkConflict){attempts.push({inkClearance,edge:e.arrowId,obstacle:e.obstacleId});continue;}throw e;}}
                          return {edits,prep,inkClearance,attempts};
                        }throw Error('no safe native plan '+JSON.stringify(attempts));}
                      const es=api.getSceneElements(),first=await solve(es),edits=first.edits;
                      if(edits.patches.size)api.updateScene({elements:es.map(e=>edits.patches.has(e.id)?{...e,...edits.patches.get(e.id),version:e.version+1,versionNonce:(e.versionNonce||0)+1}:e),captureUpdate:'IMMEDIATELY'});
                      await new Promise(r=>setTimeout(r,100));const current=api.getSceneElements(),second=await solve(current);
                      if(second.edits.patches.size)throw Error('non-idempotent native workflow '+JSON.stringify({first:first.inkClearance,second:second.inkClearance,firstRejects:first.attempts,secondRejects:second.attempts,changed:second.edits.patches.size,ids:[...second.edits.patches.keys()].slice(0,12)}));
                      return {result:{...edits.result,clearance:first.inkClearance,retried:first.attempts,secondNativeClickChanged:0},nodes:first.prep.graph.nodes.length,edges:first.prep.graph.edges.length};}""")
                snapshot=h.native_elements(fr);idx={e['id']:e for e in snapshot}
                assert list(idx)==[e['id'] for e in sc['elements']],('stacking order changed',name,stage)
                for old in sc['elements']:
                    if old['type']=='arrow':
                        new=idx[old['id']];assert ((ar.native_sources and stage=='after') or new['points']==old['points']) and new['endArrowhead']=='arrow';assert new['startBinding']['elementId']==old['startBinding']['elementId'] and new['endBinding']['elementId']==old['endBinding']['elementId']
                h.show_shapes(fr,[n['id'] for n in g['nodes']]);pg.wait_for_timeout(170);pg.screenshot(path=str(out/(name+'-'+stage+'-native.png')))
                if stage=='after' and geom['routes']:
                    e=max((z for z in idx.values() if z['type']=='arrow'),key=lambda a:len(a['points']));h.show_shapes(fr,[e['id'],e['startBinding']['elementId'],e['endBinding']['elementId']]);pg.wait_for_timeout(150);pg.screenshot(path=str(out/(name+'-native-detail.png')))
                rows.append({'fixture':name,'stage':stage,'nativeStoredSourceIDsInOrder':len(idx),'edges':len(g['edges']),'sourceBindingIDsVerified':True,'nativeRouteAndLabelChecks':proof['result'] if ar.native_sources and stage=='after' else None})
        version=browser.version;ct.close();browser.close()
    (out/'visual-native.json').write_text(json.dumps({'browser':version,'method':('actual bundled native Excalidraw, production native label fitting, geometry solver and native stroke/arrowhead verification' if ar.native_sources else 'actual bundled native Excalidraw displaying the pure-geometry export; no label fitting')+'; wholly offline component, not an installed-release interaction','rows':rows,'unservedExternalURLsCount':len(with_browsed)},indent=2)+'\n');print('Done',len(rows),'native panels.')
if __name__=='__main__':main()

