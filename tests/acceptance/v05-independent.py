#!/usr/bin/env python3
"""v0.5 independent interaction probes. Pinned native renderer + disposable OPFS. Never opens personal boards.
Use --installed on a full Chrome runner. Component mode replaces workspace transport only.
"""
import argparse,importlib.util,json,hashlib,mimetypes,time,sys,statistics,traceback,tempfile,os
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
def module(name,path):
 s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def psummary(a):
 s=sorted(a);return {'n':len(a),'p50_ms':round(statistics.median(s),2),'p95_ms':round(s[min(len(s)-1,int(len(s)*.95))],2),'max_ms':round(max(s),2),'gaps_over_33ms':sum(x>33.34 for x in s)}
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--repo',type=Path,required=True);ap.add_argument('--extension',type=Path,required=True);ap.add_argument('--browser',required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--installed',action='store_true');ap.add_argument('--headed',action='store_true');ap.add_argument('--build-kind',default='candidate',choices=['baseline','candidate']);ap.add_argument('--only',default='all');args=ap.parse_args()
 out=args.out.resolve();out.mkdir(exist_ok=True,parents=True); e=args.extension.resolve(); repo=args.repo.resolve();mf=json.loads((e/'manifest.json').read_text());t=repo/'tests';sys.path.insert(0,str(t/'acceptance'));orig=module('resume_base',t/'workspace-resume-browser.py'); live=module('fit',t/'acceptance/fit-upgrade.py');v04=module('v04',t/'acceptance/v04-installed.py');host=orig.HOST
 scope='installed manifest, worker and RPC' if args.installed else 'component, direct real workspace Manager; no installed worker or file picker'
 report={'scope':scope+'; native pinned renderer, disposable OPFS and new browser profile; software cloud timing, not a physical display measurement','version':mf['version'],'cases':[],'screens':[],'errors':[]};write=lambda:(out/'proof.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 def case(name,fn):
  try: r=fn();rec={'case':name,'status':'pass','evidence':r}
  except Exception as err:rec={'case':name,'status':'fail','error':str(err)[:450],'trace':traceback.format_exc()[-850:]}
  report['cases'].append(rec);write();print(name,rec,flush=True);return rec
 with sync_playwright() as pw,tempfile.TemporaryDirectory(prefix='v05-disposable-profile-') as tmp:
  params={'executable_path':args.browser,'headless':not args.headed,'viewport':{'width':1420,'height':850},'device_scale_factor':1,'args':['--disable-dev-shm-usage','--force-renderer-accessibility']}
  if args.installed:params['ignore_default_args']=['--disable-extensions'];params['args']+=['--disable-extensions-except='+str(e),'--load-extension='+str(e)]
  ctx=pw.chromium.launch_persistent_context(tmp,**params)
  def serve(rt):
   u=urlsplit(rt.request.url)
   if u.scheme=='chrome-extension':return rt.continue_()
   if u.hostname not in ('excalidraw.com','reference.test'):return rt.abort()
   if u.hostname=='excalidraw.com' and u.path=='/':return rt.fulfill(content_type='text/html',body=orig.HTML)
   if u.path=='/seed':return rt.fulfill(content_type='text/html',body='<title>Disposable test seeder</title>')
   f=(e/unquote(u.path).lstrip('/')).resolve()
   if not f.is_relative_to(e) or not f.is_file():return rt.abort()
   rt.fulfill(content_type='text/javascript' if f.suffix in ('.js','.mjs') else mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
  ctx.route('**/*',serve)
  if not args.installed:
   # The offline component page substitutes only extension resource URLs and private config/storage.
   ctx.add_init_script("""if(location.hostname==='reference.test'){globalThis.chrome??={};chrome.runtime={getURL:q=>new URL('/'+q,location.origin).href,id:'fixture'};chrome.storage={local:{get:async()=>({}),set:async()=>{}},onChanged:{addListener(){}}};}""")

  pg=ctx.pages[0];report['browser']=pg.evaluate('navigator.userAgent');pg.on('pageerror',lambda ex:report['errors'].append(str(ex)[:170]));pg.set_default_timeout(7000)
  sp=ctx.new_page()
  if args.installed:
   w=next((w for w in ctx.service_workers if w.url.startswith('chrome-extension://')),None) or ctx.wait_for_event('serviceworker',timeout=20000)
   sp.goto(w.url.rsplit('/',1)[0]+'/workspace-picker.html#companion');report['actualInstall']=sp.evaluate('()=>({id:chrome.runtime.id,version:chrome.runtime.getManifest().version})');assert report['actualInstall']['version']==mf['version']
  else:
   sp.goto(host+'seed');sp.add_script_tag(path=str(e/'workspace-core.js'))
  sp.evaluate(orig.SEED);pg.bring_to_front()
  def storage(js):return sp.evaluate('async()=>{const m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());'+js+'}')
  def revisions():return storage("""const result={};async function walk(p){for(const f of await m.listEntries(p)){if(f.kind==='directory')await walk(f.path);else if(f.name.endsWith('.excalidraw'))result[f.path]=(await m.read(f.path)).revision}}await walk('');return result;""")
  def boot():
   if pg.url==host:pg.reload(wait_until='domcontentloaded')
   else:pg.goto(host,wait_until='domcontentloaded')
   pg.locator('.excalidraw canvas').first.wait_for(timeout=18500);pg.evaluate("async()=>await fixtureAsk('ready')")
   if not args.installed:
    pg.evaluate((e/'editor-main.js').read_text());c=ctx.new_cdp_session(pg);fid=c.send('Page.getFrameTree')['frameTree']['frame']['id'];cid=c.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'independent-fixture'})['executionContextId']
    def ev(s):
     out=c.send('Runtime.evaluate',{'expression':s,'contextId':cid,'returnByValue':True,'awaitPromise':True});
     if out.get('exceptionDetails'):raise Exception(out['exceptionDetails'].get('exception',{}).get('description',out['exceptionDetails']))
    ev((e/'workspace-core.js').read_text());ev(orig.UISTUB)
    # Load all manifest UI scripts except the real port transport, provided by direct Manager above.
    for entry in mf['content_scripts']:
     if entry.get('world')!='ISOLATED':continue
     for n in entry.get('js',[]):
      if n!='workspace.js':ev((e/n).read_text())
     for n in entry.get('css',[]):pg.add_style_tag(path=str(e/n))
    c.detach()
   return live.Ax(pg)
  ax=boot();ev=live.eventually
  def native_ids(target=None):return [x['id'] for x in live.native_elements(target or pg)]
  def view(target=None):
   return (target or pg).evaluate('()=>{const s='+live.NATIVE+'.getAppState();return {z:s.zoom.value,x:s.scrollX,y:s.scrollY,w:s.width,h:s.height};}')
  def same(a,b):
   return abs(a['x']-b['x'])<=.12 and abs(a['y']-b['y'])<=.12 and abs(a['z']-b['z'])<=.0001
  def bound(name,id):
   ev(lambda:v04.attr(ax,name,'tab')['selected']=='true' and id in native_ids(),12);ax.find('Save status: Saved locally','button')
  def tab(name,id):
   ax.click(name,'tab');bound(name,id);pg.wait_for_timeout(130)
  def renderpath(label,r):
   pg.wait_for_timeout(180);path=out/(label+'.png');pg.screenshot(path=str(path));report['screens'].append(path.name);write()
  def act(xd,yd,wheel,target=None):
   target=target or pg;before=view(target)
   box=target.locator('canvas.interactive').first.bounding_box();x=round(box['x']+box['width']*.65);y=round(box['y']+box['height']*.55)
   pg.mouse.move(x,y);pg.mouse.down(button='middle');pg.mouse.move(x+xd,y+yd,steps=8);pg.mouse.up(button='middle')
   pg.mouse.move(x,y);pg.keyboard.down('Control');pg.mouse.wheel(0,wheel);pg.keyboard.up('Control');pg.wait_for_timeout(350)
   result=view(target);assert abs(before['z']-result['z'])>.01 and abs(before['x']-result['x'])+abs(before['y']-result['y'])>3,(before,result)
   return result
  def row(name):
   return v04.attr(ax,name,'treeitem',"""function(){const s=getComputedStyle(this),b=this.getBoundingClientRect();return {selected:this.getAttribute('aria-selected'),active:this.getAttribute('aria-current'),class:this.className,bg:s.backgroundColor,color:s.color,shadow:s.boxShadow,border:s.borderLeft,outline:s.outline,before:getComputedStyle(this,'::before').content,bounds:[b.x,b.y,b.width,b.height],transition:s.transitionDuration,animation:s.animationDuration};}""")
  def check_eq(name,a,b):
   ok=same(a,b)
   assert ok,(name,{'expected':a,'actual':b});return {'expected':a,'actual':b}
  def capture_cells():
   nonlocal ax
   initial=revisions();bound('Beta','b');pg.wait_for_timeout(350);b0=view()
   b1=act(85,-43,-160);tab('Alpha','a');a0=view();a1=act(-125,62,260)
   tab('Beta','b');b2=view();case('beta returns to its own native pan and zoom',lambda:check_eq('Beta',b1,b2))
   tab('Alpha','a');a2=view();case('alpha returns to its own native pan and zoom',lambda:check_eq('Alpha',a1,a2))
   tab('Gamma','g');g0=view();case('first-visit board does not borrow previously viewed board camera',lambda:check_fresh(g0,a1,b1))
   g1=act(51,81,-240)
   args_xy=[('Alpha','a'),('Beta','b'),('Gamma','g')];buttons=[v04.bounds(pg,ax,key,'tab') for key,id in args_xy]
   v04.attr(ax,'Gamma','tab',"""function(){const root=this.getRootNode();root._v05Actual=[];root.addEventListener('click',e=>{if(!e.isTrusted)return;const t=e.target.closest('[role=tab]');if(t)root._v05Actual.push(t.getAttribute('aria-label')||t.textContent.trim());},true);return true;}""")
   for x,y in buttons:pg.mouse.click(x,y)
   actual=v04.attr(ax,'Gamma','tab','function(){return this.getRootNode()._v05Actual;}');report['rapidTrustedTargets']=actual;write()
   if actual!=['Alpha','Beta','Gamma']:raise AssertionError(('Driver did not hit all three tab buttons',actual))
   pg.wait_for_timeout(500);case('rapid tab clicks leave last chosen drawing and its viewport attached',lambda:quick(g1))
   # Prime native serialization of legacy fixture fields without conflating that normalization with view persistence.
   for key,id in [('Alpha','a'),('Gamma','g'),('Beta','b')]:tab(key,id)
   pg.wait_for_timeout(1100);initial=revisions()
   pb=act(-97,30,220);pg.wait_for_timeout(600);ax=boot();bound('Beta','b');case('ordinary reload restores last pan and zoom',lambda:check_eq('reload',pb,view()))
   pb=act(43,-39,-220);pg.wait_for_timeout(500)
   ax.click('Beta','treeitem',button='right');ax.click('Rename','menuitem');ax.find('Name','textbox');pg.keyboard.press('Control+a');pg.keyboard.insert_text('Beta renamed');pg.keyboard.press('Enter');bound('Beta renamed','b');case('rename of active board keeps the current canvas view',lambda:check_eq('renamed',pb,view()))
   tab('Gamma','g');tab('Beta renamed','b');case('returning to renamed board restores its pre-rename camera',lambda:check_eq('rename restore',pb,view()))
   def untouched():
    after=revisions();ref=dict(initial);ref['Nested/Beta renamed.excalidraw']=ref.pop('Nested/Beta.excalidraw');assert ref==after,(ref,after);return {'files':len(ref),'contentHashesUnchangedAcrossPanZoomSwitchReloadRename':True}
   case('view-only gestures do not rewrite drawing files',untouched)
   return {'initialBeta':b0,'firstAlpha':a0,'firstGamma':g0}
  def check_fresh(g,a,b):
   assert not same(g,a) and not same(g,b),{'new':g,'prevA':a,'prevB':b};return g
  def quick(v):
   bound('Gamma','g');return check_eq('last click',v,view())
  def visual(mode):
   name='Beta renamed' if args.only in ('all','camera') else 'Beta';bound(name,'b')
   if mode=='dark':pg.evaluate("()=>fixtureAsk('config',{theme:'dark'})");ev(lambda:pg.locator('#exr-shell').get_attribute('data-theme')=='dark',6)
   if mode=='narrow':pg.set_viewport_size({'width':860,'height':650});pg.wait_for_timeout(300)
   if mode=='reduced':pg.emulate_media(reduced_motion='reduce');pg.wait_for_timeout(200)
   pg.mouse.move(720,520);r=row(name);o=row('Alpha');renderpath('explorer-'+mode,r)
   assert r['active']=='true' and o['active']!='true' and r['bg']!=o['bg'],(r,o)
   if mode=='reduced':
    asnum=lambda v:sum(float(x.strip().removesuffix('ms').removesuffix('s')) for x in v.split(','))
    assert asnum(r['transition'])<=.01 and asnum(r['animation'])<=.01,r
   assert not any('inset' in s and ('3px 0px' in s or '2px 0px' in s) for s in r['shadow'].split('inset, ')),('left stripe remains',r)
   return {'active':r,'other':o,'reduced':pg.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")}
  def perf():
   pg.set_viewport_size({'width':1420,'height':850});pg.emulate_media(reduced_motion='no-preference');pg.evaluate("()=>fixtureAsk('config',{theme:'light'})");pg.wait_for_timeout(300)
   pg.evaluate("""()=>{window._samples=[];window._long=[];window._cad=true;new PerformanceObserver(l=>window._long.push(...l.getEntries().map(e=>e.duration))).observe({type:'longtask'});let prev=null;const f=t=>{if(prev!=null)window._samples.push(t-prev);prev=t;if(window._cad)requestAnimationFrame(f)};requestAnimationFrame(f);}""")
   samples=[];start=time.perf_counter()
   for i in range(8):
    key,id=(('Alpha','a') if i%2==0 else ('Gamma','g'));before=time.perf_counter();ax.click(key,'tab');ev(lambda:id in native_ids(),5);samples.append((time.perf_counter()-before)*1000);pg.wait_for_timeout(110)
   pg.wait_for_timeout(300);data=pg.evaluate('()=>{window._cad=false;return {frames:_samples,longtasks:_long}}');assert len(data['frames'])>=20,data
   return {'frameGaps':psummary(data['frames']),'trustedInputToObservedSceneMs':psummary(samples),'longTasksMs':[round(x,1) for x in data['longtasks']],'elapsed_s':round(time.perf_counter()-start,2),'scope':'8 deliberate tab actions; includes test driver AX lookup/polling, not direct latency or display FPS.'}
  def split():
   pg.set_viewport_size({'width':1420,'height':850});pg.emulate_media(reduced_motion='no-preference');tab('Alpha','a');pa=act(48,25,-180)
   ax.click('Split view','button');ax.find('Open in other pane','dialog');ax.click('Gamma','button')
   def frame():
    pg.wait_for_timeout(45);return next((f for f in pg.frames if urlsplit(f.url).path=='/editor-pane.html'),None)
   f=ev(frame,15);live.await_native(f);ev(lambda:'g' in native_ids(f),10)
   pg.wait_for_timeout(200);liveview=view(f);pg.mouse.move(1110,570);gc=act(53,-41,150,f);pr=view(pg)
   # Close split through UI; wait for resize and then reopen same board.
   ax.click(['Split view','Close split view'],'button');ev(lambda:frame() is None,8);pg.wait_for_timeout(200);ax.click('Split view','button');ax.find('Open in other pane','dialog');ax.click('Gamma','button');f=ev(frame,14);live.await_native(f);ev(lambda:'g' in native_ids(f),12);pg.wait_for_timeout(300);back=view(f)
   assert same(gc,back),(gc,back);assert abs(pr['z']-pa['z'])<.001,(pr,pa);return {'primaryCamera':pr,'primaryPre':pa,'secondaryFirst':liveview,'secondarySaved':gc,'secondaryRestored':back}
  def locked():
   if any(urlsplit(f.url).path=='/editor-pane.html' for f in pg.frames):
    try:ax.click(['Split view','Close split view'],'button');pg.wait_for_timeout(450)
    except:pass
   tab('Alpha','a');before=live.native_elements(pg)[0];pg.evaluate('id=>{const a='+live.NATIVE+';a.updateScene({elements:a.getSceneElements().map(e=>e.id===id?{...e,locked:true,version:e.version+1,versionNonce:e.versionNonce+5}:e),captureUpdate:"IMMEDIATELY"});}',before['id']);pg.wait_for_timeout(200);live.select_native(pg,[before['id']]);pg.locator('.excalidraw').first.focus();pg.keyboard.down('ArrowRight');pg.wait_for_timeout(320);pg.keyboard.up('ArrowRight');pg.wait_for_timeout(250);after=live.native_elements(pg)[0];assert (before['x'],before['y'])==(after['x'],after['y']),(before['x'],after['x'])
   # Native selection changes before the isolated world's batched viewport
   # notice. A quick physical key must not fall through to native movement.
   quick=[]
   for _ in range(12):
    live.select_native(pg,[]);pg.wait_for_timeout(65);initial=live.native_elements(pg)[0]
    live.select_native(pg,[before['id']]);pg.keyboard.press('ArrowRight');pg.wait_for_timeout(115)
    item=live.native_elements(pg)[0];quick.append([initial['x'],initial['y'],item['x'],item['y'],item['locked']])
   assert all((x,y)==(u,v) and locked for x,y,u,v,locked in quick),quick
   return {'before':[before['x'],before['y']],'after':[after['x'],after['y']],'fastTransitions':quick,'setup':'A locked shape receives a held ArrowRight, then twelve real ArrowRight taps immediately after native selections.'}
  def focus():
   tab('Gamma','g');live.select_native(pg,[]);pg.locator('.excalidraw').first.focus();pg.keyboard.press('Alt+Enter');pg.wait_for_timeout(400)
   ring=pg.locator('[data-exr-keyboard-focus]');ring.wait_for(state='visible',timeout=2200);r0=ring.bounding_box()
   pg.evaluate('()=>{const a='+live.NATIVE+';a.updateScene({elements:a.getSceneElements().map(e=>({...e,x:e.x+39,version:e.version+1,versionNonce:e.versionNonce+7})),captureUpdate:"IMMEDIATELY"});}')
   pg.wait_for_timeout(450);r1=ring.bounding_box();v=view();assert abs(r1['x']-r0['x']-39*v['z'])<2,(r0,r1,v)
   pg.evaluate('()=>{const a='+live.NATIVE+';a.updateScene({elements:a.getSceneElements().map(e=>({...e,isDeleted:true,version:e.version+1,versionNonce:e.versionNonce+7})),captureUpdate:"IMMEDIATELY"});}')
   ev(lambda:not ring.is_visible(),3);return {'oldRect':r0,'newRect':r1,'deleteCleared':True}
  bound('Beta','b')
  if args.only in ('all','camera'):case('camera scenario setup',capture_cells)
  if args.only in ('all','visual'):
   for mode in ('light','dark','narrow','reduced'):case('row highlight '+mode,lambda m=mode:visual(m))
  if args.only in ('all','perf'):case('tab switch timing sample',perf)
  if args.only in ('all','split'):case('split view secondary remembers its own camera',split)
  if args.only in ('all','keyboard'):
   case('locked item cannot be nudged',locked);case('keyboard focus follows native edits and clears on deletion',focus)
  ctx.close()
 write();return 1 if args.build_kind=='candidate' and any(x['status']!='pass' for x in report['cases']) else 0
if __name__=='__main__':sys.exit(main())
