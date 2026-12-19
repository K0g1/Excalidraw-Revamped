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
 window.chrome={storage:{local:{async get(k){return {[k]:JSON.parse(sessionStorage.getItem('fixture:setting:'+k)||'null')}},async set(v){for(const [k,val] of Object.entries(v))sessionStorage.setItem('fixture:setting:'+k,JSON.stringify(val))}},onChanged:{addListener(){},removeListener(){}}}};
 function empty(){return {type:'excalidraw',version:2,source:'https://excalidraw.com',elements:[],appState:{viewBackgroundColor:'#ffffff'},files:{}};}
 const docs=new Map([['Reference.excalidraw',{scene:empty(),rev:1}]]),dirs=new Set(),metadata={},meta=new Map(),trash=[], drafts=new Map();let allowed=true;
 const entry=(p,k='file')=>({path:p,name:p.split('/').at(-1),kind:k}),pathParent=p=>p.includes('/')?p.slice(0,p.lastIndexOf('/')):'', all=()=>[...[...dirs].map(p=>entry(p,'directory')),...[...docs.keys()].map(p=>entry(p))],add=(path,sc=empty())=>{if(!/\\.excalidraw$/i.test(path))path+='.excalidraw';if(docs.has(path))throw Object.assign(Error('File exists'),{code:'EXISTS'});docs.set(path,{scene:structuredClone(sc),rev:1});return entry(path)}, ws={activeId:'',activeName:'',async pick(){this.activeId='test';this.activeName='Demo workspace'},async use(){},async permission(request=false){if(request)allowed=true;return allowed?'granted':'denied'},async workspaces(){return this.activeId?[{id:'test',name:'Demo workspace'}]:[]},async list(d=''){return all().filter(e=>pathParent(e.path)===d)},async search(q){return all().filter(x=>q&&x.path.toLowerCase().includes(q.toLowerCase()))},async getMeta(k,f){return meta.get(k)??f},async setMeta(k,x){meta.set(k,x);return true},async createFile(p,s){return add(p,s)},async createFolder(p){dirs.add(p);return entry(p,'directory')},async read(p){const f=docs.get(p);if(!f)throw Error('Missing '+p);return {scene:structuredClone(f.scene),revision:f.rev}},async save(p,sc,r){if(!allowed)throw Object.assign(Error('Folder permission denied'),{code:'PERMISSION'});const f=docs.get(p);if(!f||f.rev!==r)throw Object.assign(Error('File changed before save'),{code:'CONFLICT'});f.scene=structuredClone(sc);return {revision:++f.rev}},async keepDraft(p,s,r){const x={scene:structuredClone(s),revision:r,token:crypto.randomUUID()};drafts.set(p,x);return x},async getDraft(p){return drafts.get(p)||null},async clearDraft(p,t){if(drafts.get(p)?.token!==t)return false;return drafts.delete(p)},async changed(p,r){return docs.get(p)?.rev!==r},async saveCopy(p,s){return add(p.replace('.excalidraw',' (recovery).excalidraw'),s)},async duplicate(p){return add(p.replace('.excalidraw',' (copy).excalidraw'),docs.get(p).scene)},async rename(p,n){const f=docs.get(p);docs.delete(p);const d=pathParent(p);const x=(d?d+'/':'')+n;docs.set(x,f);return entry(x)},async move(p,to){const x=(to?to+'/':'')+p.split('/').at(-1);const f=docs.get(p);docs.delete(p);docs.set(x,f);return entry(x)},async remove(p){trash.push({token:'trash-'+trash.length,originalPath:p,state:'removed',kind:'file',s:docs.get(p)});docs.delete(p)},async listTrash(){return trash},async restore(t){const i=trash.findIndex(v=>v.token===t);const [x]=trash.splice(i,1);docs.set(x.originalPath,x.s);return entry(x.originalPath)}};
 const scenes={primary:empty(),secondary:empty()};let enabled=false,notify,focused;window.RevWorkspace={open:async()=>ws};window.RevEditor={allowed:()=>true,command:async(id,cmd)=>{if(cmd.type==='cancelFit')return true;throw Error('Unsupported fixture editor command: '+cmd.type)},setEnabled:async b=>enabled=b,ready:async()=>({available:enabled}),getScene:async id=>structuredClone(scenes[id]),getView:async()=>({zoom:1}),getElements:async()=>[],hasUnsavedNativeScene:async()=>scenes.primary.elements.length>0||scenes.primary.appState?.viewBackgroundColor!=='#ffffff',loadScene:async(id,s)=>{if(!enabled)throw Error('Disabled');scenes[id]=structuredClone(s);notify?.(id)},focus:async id=>{focused?.(id);document.querySelector('canvas').focus()},mountSecondary:async el=>{const c=document.createElement('div');c.textContent='Test second editor';el.append(c);},unmountSecondary:async()=>{},secondaryConfig:async()=>{},onChange:f=>{notify=f;return ()=>{}},onView:()=>()=>{},onFocus:f=>{focused=f;return ()=>{}},onAppCommand:()=>()=>{}};
 window.testHost={has:p=>docs.has(p),size:p=>docs.get(p)?.scene.elements.length,hasDraft:p=>drafts.has(p),background:c=>{if(c)scenes.primary.appState.viewBackgroundColor=c;return scenes.primary.appState.viewBackgroundColor},revoke(){allowed=false},replace(id='primary'){scenes[id].elements=[{id:crypto.randomUUID(),type:'ellipse',version:1,versionNonce:456}];notify(id)},nativeEdit(id='primary'){scenes[id].elements.push({id:crypto.randomUUID(),type:'rectangle',version:1,versionNonce:123});notify(id)},external(p){docs.get(p).rev++},files:()=>[...docs.keys()],meta:()=>Object.fromEntries(meta),seed(n){for(let i=0;i<n;i++)docs.set('Data '+i+'.excalidraw',{scene:empty(),rev:1})}};
}"""
def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv('CHROME_BIN','/usr/bin/chromium'),headless=True,args=['--disable-dev-shm-usage'])
  ctx=browser.new_context(viewport={'width':1180,'height':780})
  pg=ctx.new_page();pg.set_default_timeout(4300);errors=[]
  pg.on('pageerror',lambda e:errors.append(str(e)));pg.route('https://excalidraw.com/**',lambda rt:rt.fulfill(status=200,content_type='text/html',body=HTML));pg.goto('https://excalidraw.com/')
  def inject():
   pg.evaluate(FIXTURE);pg.add_style_tag(path=str(EXT/'styles.css'))
   for script in ['keyboard.js','ui-theme.js','settings-studio.js','app.js']:pg.add_script_tag(path=str(EXT/script))
  inject()
  pg.wait_for_function("window.testShell()?.querySelector('.welcome')")
  def get(css):
   pg.wait_for_function('sel=>[...testShell().querySelectorAll(sel)].some(el=>el.offsetWidth||el.offsetHeight)',arg=css)
   h=pg.evaluate_handle('sel=>[...testShell().querySelectorAll(sel)].find(el=>el.offsetWidth||el.offsetHeight)',css).as_element();assert h;return h
  def named(n): return get('[aria-label='+json.dumps(n,ensure_ascii=False)+']')
  def go(n): named(n).click()
  def textbutton(n):
   pg.wait_for_function("n=>[...testShell().querySelectorAll('button')].some(b=>b.textContent===n&&b.offsetWidth)",arg=n)
   return pg.evaluate_handle("n=>[...testShell().querySelectorAll('button')].find(b=>b.textContent===n&&b.offsetWidth)",n).as_element()
  def labeled_number(n):
   expr="n=>[...testShell().querySelectorAll('.dialog label.field')].filter(x=>x.offsetWidth&&x.querySelector('span')?.textContent===n).map(x=>x.querySelector('input[type=number]')).filter(Boolean)"
   pg.wait_for_function("n=>("+expr+")(n).length===1",arg=n)
   return pg.evaluate_handle("n=>("+expr+")(n)[0]",n).as_element()
  def enter_name(name,sub='Create'):
   get('form input').fill(name);textbutton(sub).click()
  def board(name):
   go('New…');go('New whiteboard');enter_name(name)
   pg.wait_for_function("n=>testHost.has(n+'.excalidraw')",arg=name);pg.wait_for_function("n=>[...testShell().querySelectorAll('[role=tab]')].some(x=>x.textContent===n&&x.getAttribute('aria-selected')==='true')",arg=name)
  def row(n):
   pg.wait_for_function("n=>[...testShell().querySelectorAll('.item .name')].some(x=>x.textContent===n)",arg=n)
   return pg.evaluate_handle("n=>[...testShell().querySelectorAll('.item .name')].find(x=>x.textContent===n).closest('.item')",n).as_element()
  def testok(name): print('PASS',name,flush=True)
  assert pg.evaluate("document.querySelector('#exr-shell').shadowRoot===null");testok('private closed directory shell')
  go('Try the keys');get('.demo').focus();pg.keyboard.press('ArrowRight');assert 'Link' in get('.demo').get_attribute('aria-label');go('Done')
  go('Keyboard shortcuts');get('[aria-label="Find a command"]').fill('Move by a larger');assert get('.command').is_visible();go('Done');testok('onboarding interactive tour and shortcut search')
  go('Choose folder');pg.wait_for_function("document.documentElement.hasAttribute('data-exr-workspace')");assert pg.locator('text=Share').is_visible();assert pg.locator('text=Read SDK docs').is_visible();assert not pg.get_by_role('link',name='Try Excalidraw+ free').is_visible();testok('workspace activation + focused marketing-only suppression')
  board('Alpha');pg.evaluate('testHost.nativeEdit()');pg.wait_for_function("testHost.size('Alpha.excalidraw')===1");testok('trusted create + edited scene reaches debounced save')
  go('Split view');textbutton('Reference').click();pg.wait_for_function("!testShell().querySelector('.split').hidden");pg.evaluate("testHost.nativeEdit('secondary')");pg.wait_for_function("testHost.size('Reference.excalidraw')===1");assert pg.evaluate("testHost.size('Alpha.excalidraw')===1");testok('two editable pane paths preserve independent content')
  def focus_name():return pg.evaluate("testShell().activeElement?.getAttribute('aria-label')")
  def widths():return pg.evaluate("[testShell().querySelector('.split').getBoundingClientRect().width,document.querySelector('#root').getBoundingClientRect().width]")
  split_grip=named('Resize split views');before=widths()
  pg.locator('canvas').focus();split_grip.click();assert focus_name()=='Resize split views'
  pg.keyboard.press('ArrowRight');narrower=widths()
  assert before[0]>narrower[0] and before[1]<narrower[1] and split_grip.get_attribute('aria-valuenow')=='48',(before,narrower)
  pg.locator('canvas').focus();split_grip.click();assert focus_name()=='Resize split views'
  pg.keyboard.press('ArrowLeft');assert widths()==before and split_grip.get_attribute('aria-valuenow')=='50'
  named('Workspace options').focus();pg.keyboard.press('Tab');assert focus_name()=='Resize explorer'
  pg.keyboard.press('Tab');assert focus_name()=='Resize split views';testok(f'trusted split click and ArrowRight/Left change pane geometry {before} -> {narrower} -> {widths()}, both grips reachable by Tab')
  a=split_grip.bounding_box();x=a['x']+a['width']/2;y=a['y']+a['height']/2;pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+50,y,steps=5);pg.mouse.up()
  assert widths()[0]<before[0]-40 and widths()[1]>before[1]+40;testok('trusted physical split-divider drag still works')
  go('Split view');pg.wait_for_function("testShell().querySelector('.split').hidden")
  pg.evaluate("testHost.external('Alpha.excalidraw');testHost.nativeEdit()");pg.wait_for_function("testShell().querySelector('.status').textContent.includes('Resolve')");get('.status').click();go('Save a separate copy');pg.wait_for_function("testHost.has('Alpha (recovery).excalidraw')");assert pg.evaluate("testHost.size('Alpha (recovery).excalidraw')===2&&testHost.size('Alpha.excalidraw')===1");testok('external change retained; unsaved local scene recovered separately')
  go('Settings');go('Customize shortcuts');named('Find a command').fill('Toggle file explorer');go('Remap Toggle file explorer');pg.keyboard.press('Control+k')
  pg.wait_for_function("testShell().querySelector('.form-error')?.textContent.includes('Already assigned')");pg.keyboard.press('Control+Shift+F9');pg.wait_for_function("testShell().querySelector('.form-error')?.textContent.includes('Assigned')");go('Done');testok('remap conflict detection and accepted alternative')
  pg.evaluate("testHost.replace()");pg.wait_for_function("testShell().querySelector('.status').textContent.includes('Review replacement')");assert pg.evaluate("testHost.size('Alpha (recovery).excalidraw')===2");get('.status').click();go('Replace after backup');pg.wait_for_function("testHost.size('Alpha (recovery).excalidraw')===1&&testHost.size('Alpha (recovery) (recovery).excalidraw')===2");testok('native import or clear cannot silently replace linked board; separate original backup')
  pg.evaluate("testHost.revoke();testHost.nativeEdit()");pg.wait_for_function("testHost.hasDraft('Alpha (recovery).excalidraw')");assert pg.evaluate("testHost.size('Alpha (recovery).excalidraw')===1");get('.status').click();go('Retry save');pg.wait_for_function("testHost.size('Alpha (recovery).excalidraw')===2&&!testHost.hasDraft('Alpha (recovery).excalidraw')");testok('permission loss preserves extension draft; reconnect and retry clear it only after disk save')
  row('Reference').click();pg.keyboard.press('Enter');pg.wait_for_function("[...testShell().querySelectorAll('[role=tab]')].some(b=>b.textContent==='Reference'&&b.getAttribute('aria-selected')==='true')");row('Alpha').dblclick();pg.wait_for_function("[...testShell().querySelectorAll('[role=tab]')].some(b=>b.textContent==='Alpha'&&b.getAttribute('aria-selected')==='true')");testok('first-click Enter and double-click use clicked file identity')
  row('Reference').click(button='right');go('Add to favorites');go('Favorites');row('Reference').click(button='right');go('Use as template');go('Templates');row('Reference').dblclick();enter_name('From example');pg.wait_for_function("testHost.size('From example.excalidraw')===1");testok('favorites and reusable templates create an independent note with source content')
  go('Files');row('Reference').click(button='right');go('Duplicate');pg.wait_for_function("testHost.has('Reference (copy).excalidraw')");row('Reference (copy)').click(button='right');go('Rename');enter_name('Moved.excalidraw','Rename');pg.wait_for_function("testHost.has('Moved.excalidraw')");go('New…');go('New folder');enter_name('Notes');row('Moved').click(button='right');go('Move to…');go('Notes');pg.wait_for_function("testHost.has('Notes/Moved.excalidraw')")
  named('Search files').fill('Moved');row('Moved').click(button='right');go('Move to trash');textbutton('Move to trash').click();pg.wait_for_function("!testHost.has('Notes/Moved.excalidraw')");go('Workspace options');go('Workspace trash');go('Restore Moved.excalidraw');pg.wait_for_function("testHost.has('Notes/Moved.excalidraw')");testok('duplicate + rename + create nested folder + move + recoverable trash restore')
  named('Search files').fill('');grip=named('Resize explorer');before=int(grip.get_attribute('aria-valuenow'));pg.locator('canvas').focus();grip.click();assert focus_name()=='Resize explorer';pg.keyboard.press('ArrowRight');assert int(grip.get_attribute('aria-valuenow'))==before+12;pg.keyboard.press('ArrowLeft');assert int(grip.get_attribute('aria-valuenow'))==before;testok('trusted explorer-grip click then ArrowRight/Left updates width and ARIA')
  pg.evaluate("testHost.seed(3000)");go('Workspace options');go('Refresh files');pg.wait_for_function("testShell().querySelector('.tree').scrollHeight>70000");assert pg.evaluate("testShell().querySelectorAll('.tree .item').length<70");testok('3,000 entries virtualized')
  pg.evaluate("document.querySelector('.excalidraw').classList.add('theme--dark')");pg.wait_for_function("document.querySelector('#exr-shell').dataset.theme==='dark'");testok('native theme updates without clearing tabs')
  go('Settings');go('Customize shortcuts');named('Find a command').fill('Chrome handles this clipboard');assert pg.evaluate("""[...testShell().querySelectorAll('.command')].length===7&&[...testShell().querySelectorAll('.command')].every(row=>!!row.querySelector('kbd')&&!row.querySelector('button')&&!!row.querySelector('.browser-managed'))""")
  named('Find a command').fill('Insert an image');assert pg.evaluate("""[...testShell().querySelectorAll('.command')].some(row=>row.textContent.includes('user gesture')&&row.querySelector('kbd').textContent==='9'&&!row.querySelector('button'))""")
  go('Done');pg.keyboard.press('Control+k');named('Find a command').fill('Paste unformatted text');assert 'No matching commands' in get('.list').inner_text();pg.keyboard.press('Escape');testok('clipboard and native file-picker keys shown read-only and not invoked by the palette')
  go('Settings');increment=labeled_number('Move increment (px)');increment.fill('12');increment.press('Tab');go('Done')
  pg.wait_for_function("""JSON.parse(sessionStorage.getItem('fixture:setting:exr.keyboard.v1'))?.settings?.step===12""")
  pg.reload();inject();go('Choose folder');go('Settings');assert labeled_number('Move increment (px)').input_value()=='12'
  go('Customize shortcuts');named('Find a command').fill('Toggle file explorer');assert 'F9' in named('Remap Toggle file explorer').inner_text();go('Done');testok('shortcut remap and movement settings survive a document reload')
  pg.locator('canvas').focus();pg.keyboard.press('Control+o');named('Import whiteboard')
  src={'type':'excalidraw','version':2,'source':'https://excalidraw.com','elements':[{'type':'rectangle','id':'copy-only','x':100,'y':100,'width':80,'height':50}],'appState':{},'files':{}}
  with tempfile.TemporaryDirectory(prefix='workspace-import-') as tmp:
   fixture_file=Path(tmp)/'Reference.excalidraw';fixture_file.write_text(json.dumps(src))
   get('input[type=file]').set_input_files(str(fixture_file));go('Continue');textbutton('Save copy').click()
  pg.wait_for_function("testShell().querySelector('form input')?.value==='Reference copy'");textbutton('Save copy').click()
  pg.wait_for_function("testHost.size('Reference.excalidraw')===0&&testHost.size('Reference copy.excalidraw')===1");pg.wait_for_function("[...testShell().querySelectorAll('[role=tab]')].some(x=>x.textContent==='Reference copy'&&x.getAttribute('aria-selected')==='true')")
  pg.locator('canvas').focus()
  with pg.expect_download() as download:
   pg.keyboard.press('Control+Shift+e')
  saved=download.value;assert saved.suggested_filename=='Reference copy.excalidraw'
  assert json.loads(Path(saved.path()).read_text())==src
  assert pg.evaluate("document.documentElement.hasAttribute('data-exr-workspace')&&!!testShell().querySelector('[role=tab][aria-selected=true]')")
  testok('source-verified import/export aliases preserve collision and keep workspace open after an actual download')
  go('Close Reference copy');pg.wait_for_function("!testShell().querySelector('[role=tab]')")
  pg.evaluate("testHost.background('#e1eaff')");row('Reference').click();pg.keyboard.press('Enter');named('Keep the current drawing?');go('Cancel')
  assert pg.evaluate("testHost.background()==='#e1eaff'&&!testShell().querySelector('[role=tab]')")
  row('Reference').click();pg.keyboard.press('Enter');go('Save a copy');enter_name('Custom background','Save')
  pg.wait_for_function("testHost.has('Custom background.excalidraw')&&testHost.background()==='#ffffff'&&testShell().querySelector('[role=tab][aria-selected=true]')?.textContent==='Reference'")
  testok('background-only unlinked canvas preserved on Cancel and saved as a separate copy on request')
  assert not errors,errors;browser.close()
if __name__=='__main__':main()
