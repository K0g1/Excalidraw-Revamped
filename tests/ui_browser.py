"""Trusted pointer/key UI regression tests. Disposable stub host and file store; not live-site evidence.
Run: python tests/ui_browser.py (Playwright and Chromium required).
"""
from pathlib import Path
import os, tempfile, json, sys
from playwright.sync_api import sync_playwright
EXT=Path(__file__).resolve().parents[1]/'extension'
HTML="""<!doctype html><html><body><main id="root"><div class="excalidraw"><button>Share</button><a href="https://plus.excalidraw.com/">Try Excalidraw+ free</a><a href="https://plus.excalidraw.com/docs/">Read SDK docs</a><canvas tabindex="0"></canvas></div></main></body></html>"""
FIXTURE="""() => {
 const capt=new WeakMap(), ori=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=ori.call(this,o);capt.set(this,r);return r;};window.testShell=()=>capt.get(document.querySelector('#exr-shell'));
 const bus={},local={};window.chrome={storage:{local:{async get(k){return {[k]:local[k]}},async set(v){Object.assign(local,v)}},onChanged:{addListener(){},removeListener(){}}}};
 function empty(){return {type:'excalidraw',version:2,source:'https://excalidraw.com',elements:[],appState:{viewBackgroundColor:'#ffffff'},files:{}};}
 const docs=new Map([['Reference.excalidraw',{scene:empty(),rev:1}]]),dirs=new Set(),metadata={},meta=new Map(),trash=[];
 const entry=(p,k='file')=>({path:p,name:p.split('/').at(-1),kind:k}),pathParent=p=>p.includes('/')?p.slice(0,p.lastIndexOf('/')):'', all=()=>[...[...dirs].map(p=>entry(p,'directory')),...[...docs.keys()].map(p=>entry(p))],add=(path,sc=empty())=>{if(!/\\.excalidraw$/i.test(path))path+='.excalidraw';if(docs.has(path))throw Error('File exists');docs.set(path,{scene:structuredClone(sc),rev:1});return entry(path)}, ws={activeId:'',activeName:'',async pick(){this.activeId='test';this.activeName='Demo workspace'},async use(){},async permission(){return 'granted'},async workspaces(){return this.activeId?[{id:'test',name:'Demo workspace'}]:[]},async list(d=''){return all().filter(e=>pathParent(e.path)===d)},async search(q){return all().filter(x=>q&&x.path.toLowerCase().includes(q.toLowerCase()))},async getMeta(k,f){return meta.get(k)??f},async setMeta(k,x){meta.set(k,x);return true},async createFile(p,s){return add(p,s)},async createFolder(p){dirs.add(p);return entry(p,'directory')},async read(p){const f=docs.get(p);if(!f)throw Error('Missing '+p);return {scene:structuredClone(f.scene),revision:f.rev}},async save(p,sc,r){const f=docs.get(p);if(!f||f.rev!==r)throw Object.assign(Error('File changed before save'),{code:'CONFLICT'});f.scene=structuredClone(sc);return {revision:++f.rev}},async changed(p,r){return docs.get(p)?.rev!==r},async saveCopy(p,s){return add(p.replace('.excalidraw',' (recovery).excalidraw'),s)},async duplicate(p){return add(p.replace('.excalidraw',' (copy).excalidraw'),docs.get(p).scene)},async rename(p,n){const f=docs.get(p);docs.delete(p);const d=pathParent(p);const x=(d?d+'/':'')+n;docs.set(x,f);return entry(x)},async move(p,to){const x=(to?to+'/':'')+p.split('/').at(-1);const f=docs.get(p);docs.delete(p);docs.set(x,f);return entry(x)},async remove(p){trash.push({token:'trash-'+trash.length,originalPath:p,state:'removed',kind:'file',s:docs.get(p)});docs.delete(p)},async listTrash(){return trash},async restore(t){const i=trash.findIndex(v=>v.token===t);const [x]=trash.splice(i,1);docs.set(x.originalPath,x.s);return entry(x.originalPath)}};
 const scenes={primary:empty(),secondary:empty()};let enabled=false,notify,focused;window.RevWorkspace={open:async()=>ws};window.RevEditor={allowed:()=>true,setEnabled:async b=>enabled=b,ready:async()=>({available:enabled}),getScene:async id=>structuredClone(scenes[id]),getView:async()=>({zoom:1}),getElements:async()=>[],hasUnsavedNativeScene:async()=>scenes.primary.elements.length>0,loadScene:async(id,s)=>{if(!enabled)throw Error('Disabled');scenes[id]=structuredClone(s);notify?.(id)},focus:async id=>{focused?.(id);document.querySelector('canvas').focus()},mountSecondary:async el=>{const c=document.createElement('div');c.textContent='Test second editor';el.append(c);},unmountSecondary:async()=>{},secondaryConfig:async()=>{},onChange:f=>{notify=f;return ()=>{}},onView:()=>()=>{},onFocus:f=>{focused=f;return ()=>{}},onAppCommand:()=>()=>{}};
 window.testHost={has:p=>docs.has(p),size:p=>docs.get(p)?.scene.elements.length,nativeEdit(id='primary'){scenes[id].elements.push({id:crypto.randomUUID(),type:'rectangle',version:1,versionNonce:123});notify(id)},external(p){docs.get(p).rev++},files:()=>[...docs.keys()],meta:()=>Object.fromEntries(meta),seed(n){for(let i=0;i<n;i++)docs.set('Data '+i+'.excalidraw',{scene:empty(),rev:1})}};
}"""
def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv('CHROME_BIN','/usr/bin/chromium'),headless=True,args=['--disable-dev-shm-usage'])
  ctx=browser.new_context(viewport={'width':1180,'height':780})
  pg=ctx.new_page();pg.set_default_timeout(4300);errors=[]
  pg.on('pageerror',lambda e:errors.append(str(e)));pg.route('https://excalidraw.com/**',lambda rt:rt.fulfill(status=200,content_type='text/html',body=HTML));pg.goto('https://excalidraw.com/')
  pg.evaluate(FIXTURE);pg.add_style_tag(path=str(EXT/'styles.css'))
  for script in ['keyboard.js','ui-theme.js','app.js']:pg.add_script_tag(path=str(EXT/script))
  pg.wait_for_function("window.testShell()?.querySelector('.welcome')")
  def get(css):
   pg.wait_for_function('sel=>[...testShell().querySelectorAll(sel)].some(el=>el.offsetWidth||el.offsetHeight)',arg=css)
   h=pg.evaluate_handle('sel=>[...testShell().querySelectorAll(sel)].find(el=>el.offsetWidth||el.offsetHeight)',css).as_element();assert h;return h
  def named(n): return get('[aria-label='+json.dumps(n,ensure_ascii=False)+']')
  def go(n): named(n).click()
  def textbutton(n):
   pg.wait_for_function("n=>[...testShell().querySelectorAll('button')].some(b=>b.textContent===n&&b.offsetWidth)",arg=n)
   return pg.evaluate_handle("n=>[...testShell().querySelectorAll('button')].find(b=>b.textContent===n&&b.offsetWidth)",n).as_element()
  def enter_name(name,sub='Create'):
   get('form input').fill(name);textbutton(sub).click()
  def board(name):
   go('New…');go('New whiteboard');enter_name(name)
   pg.wait_for_function("n=>testHost.has(n+'.excalidraw')",arg=name);pg.wait_for_function("n=>[...testShell().querySelectorAll('[role=tab]')].some(x=>x.textContent===n&&x.getAttribute('aria-selected')==='true')",arg=name)
  def testok(name): print('PASS',name,flush=True)
  assert pg.evaluate("document.querySelector('#exr-shell').shadowRoot===null");testok('private closed directory shell')
  go('Try the keys');get('.demo').focus();pg.keyboard.press('ArrowRight');assert 'Link' in get('.demo').get_attribute('aria-label');go('Done')
  go('Keyboard shortcuts');get('[aria-label="Find a command"]').fill('Move by a larger');assert get('.command').is_visible();go('Done');testok('onboarding interactive tour and shortcut search')
  go('Choose folder');pg.wait_for_function("document.documentElement.hasAttribute('data-exr-workspace')");assert pg.locator('text=Share').is_visible();assert pg.locator('text=Read SDK docs').is_visible();assert not pg.get_by_role('link',name='Try Excalidraw+ free').is_visible();testok('workspace activation + focused marketing-only suppression')
  board('Alpha');pg.evaluate('testHost.nativeEdit()');pg.wait_for_function("testHost.size('Alpha.excalidraw')===1");testok('trusted create + edited scene reaches debounced save')
  go('Split view');textbutton('Reference').click();pg.wait_for_function("!testShell().querySelector('.split').hidden");pg.evaluate("testHost.nativeEdit('secondary')");pg.wait_for_function("testHost.size('Reference.excalidraw')===1");assert pg.evaluate("testHost.size('Alpha.excalidraw')===1");go('Split view');pg.wait_for_function("testShell().querySelector('.split').hidden");testok('two editable pane paths preserve independent content')
  pg.evaluate("testHost.external('Alpha.excalidraw');testHost.nativeEdit()");pg.wait_for_function("testShell().querySelector('.status').textContent.includes('Resolve')");get('.status').click();go('Save a separate copy');pg.wait_for_function("testHost.has('Alpha (recovery).excalidraw')");assert pg.evaluate("testHost.size('Alpha (recovery).excalidraw')===2&&testHost.size('Alpha.excalidraw')===1");testok('external change retained; unsaved local scene recovered separately')
  go('Settings');go('Customize shortcuts');named('Find a command').fill('Toggle file explorer');go('Remap Toggle file explorer');pg.keyboard.press('Control+k')
  pg.wait_for_function("testShell().querySelector('.form-error')?.textContent.includes('Already assigned')");pg.keyboard.press('Control+Shift+F9');pg.wait_for_function("testShell().querySelector('.form-error')?.textContent.includes('Assigned')");go('Done');testok('remap conflict detection and accepted alternative')
  pg.evaluate("testHost.seed(3000)");go('Workspace options');go('Refresh files');pg.wait_for_function("testShell().querySelector('.tree').scrollHeight>70000");assert pg.evaluate("testShell().querySelectorAll('.tree .item').length<70");testok('3,000 entries virtualized')
  pg.evaluate("document.querySelector('.excalidraw').classList.add('theme--dark')");pg.wait_for_function("document.querySelector('#exr-shell').dataset.theme==='dark'");testok('native theme updates without clearing tabs')
  assert not errors,errors;browser.close()
if __name__=='__main__':main()
