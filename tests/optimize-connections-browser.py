"""Offline real-renderer adapter / native history test. Uses the production split
pane's postMessage handoff, not a mock updateScene. Toolbar entry and installed
host transport are covered separately. No network or user workspaces used."""
import argparse,json,mimetypes
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
def scene():
    def shape(i,t,x,y,w,h,refs):
        return dict(id=i,type=t,x=x,y=y,width=w,height=h,angle=0,strokeColor='#222222',backgroundColor='transparent',fillStyle='solid',strokeWidth=1,strokeStyle='solid',roughness=0,opacity=100,groupIds=[],frameId=None,roundness=None,seed=4,version=1,versionNonce=91,isDeleted=False,boundElements=refs,updated=1,link=None,locked=False)
    a=shape('left','rectangle',20,10,120,130,[dict(type='arrow',id='link')])
    b=shape('right','rectangle',340,100,100,80,[dict(type='arrow',id='link')])
    e=shape('link','arrow',80,146,310,120,[])
    e.update(points=[[0,0],[170,120],[310,36]],startArrowhead=None,endArrowhead='arrow',lastCommittedPoint=None,elbowed=False,
             startBinding=dict(elementId=a['id'],mode='orbit',fixedPoint=[.5,1],gap=0),endBinding=dict(elementId=b['id'],mode='orbit',fixedPoint=[.5,1],gap=0))
    for j,v in enumerate([a,b,e]):v['index']='a'+str(j)
    return dict(type='excalidraw',version=2,elements=[a,b,e],appState={},files={})
def main():
    p=argparse.ArgumentParser();p.add_argument('--browser',default='/usr/bin/chromium');p.add_argument('--built-assets',type=Path,default=ROOT/'extension');a=p.parse_args()
    init='''<iframe id="pane" title="Split editor" src="https://bundle.test/editor-pane.html" style="width:900px;height:620px"></iframe><script>
      const pending=new Map();let callId=0;const channel=new MessageChannel();channel.port1.onmessage=({data:m})=>{if(!m.id)return;const f=pending.get(m.id);if(f){pending.delete(m.id);m.ok?f[0](m.result):f[1](Error(m.error));}};
      pane.onload=()=>{pane.contentWindow.postMessage({kind:"excalidraw-revamped:secondary-v1"},"https://bundle.test",[channel.port2]);window.rpc=(op,value)=>new Promise((res,rej)=>{const id=++callId;pending.set(id,[res,rej]);channel.port1.postMessage({id,op,value});});};</script>'''
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--disable-dev-shm-usage']);ctx=browser.new_context();page=ctx.new_page()
        def serve(r):
            u=urlsplit(r.request.url)
            if u.hostname=='excalidraw.com' and u.path=='/':return r.fulfill(body=init,content_type='text/html')
            if u.hostname!='bundle.test':return r.abort()
            path=unquote(u.path).lstrip('/')
            for d in [a.built_assets]:
                f=(d/path).resolve()
                if d.resolve() in f.parents and f.is_file():return r.fulfill(body=f.read_bytes(),content_type='text/javascript' if f.suffix in ['.mjs','.js'] else mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
            r.abort()
        ctx.route('**/*',serve);page.goto('https://excalidraw.com/');page.wait_for_function('typeof rpc==="function"');assert page.evaluate("rpc('ready')")['available']
        rpc=lambda op,v=None:page.evaluate('([op,v])=>rpc(op,v)',[op,v]);get=lambda:rpc('scene')['elements']
        rpc('load',scene());page.wait_for_timeout(180)
        before=get();r=rpc('command',dict(type='optimizeConnections'));assert r['changed']==1,r
        page.wait_for_timeout(150);out=get();edge=out[-1]
        assert len(edge['points'])==2 and abs(edge['points'][1][1])<.05 and abs(edge['y']-120)<.05,(edge['points'],edge['y'])
        for i in [0,1]:
            assert all(out[i][k]==before[i][k] for k in ['id','x','y','width','height','boundElements','version'])
        assert rpc('command',dict(type='optimizeConnections'))['unchanged']==1
        # Physical key events exercise Excalidraw's own undo / redo stack.
        rpc('focus');page.keyboard.press('Control+z');page.wait_for_timeout(200);undo=get()[-1]
        assert len(undo['points'])==len(before[-1]['points']) and undo['startBinding']==before[-1]['startBinding'],undo['points']
        page.keyboard.press('Control+Shift+z');page.wait_for_timeout(200);redo=get()[-1]
        assert redo['points']==edge['points'] and redo['startBinding']==edge['startBinding'] and redo['endBinding']==edge['endBinding'],(edge['points'],redo['points'])
        assert rpc('command',dict(type='optimizeConnections'))['unchanged']==1
        rpc('load',dict(type='excalidraw',version=2,elements=out,files={},appState={}));page.wait_for_timeout(100)
        assert rpc('command',dict(type='optimizeConnections'))['unchanged']==1
        print(json.dumps(dict(renderer='pinned Excalidraw, native split postMessage',changed=r['changed'],originalPoints=len(before[-1]['points']),optimizedPoints=len(edge['points']),lineDy=edge['points'][1][1],overlapMidY=120,actualY=edge['y'],ownersUnchanged=True,nativeUndo=True,nativeRedo=True,repeatNoOp=True,reloadNoOp=True)))
        browser.close()
if __name__=='__main__':main()
