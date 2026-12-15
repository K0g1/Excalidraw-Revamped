#!/usr/bin/env python3
"""Compare a real native drag to one configured movement key, through the ZIP.
Only the disposable test workspace and preference store are used.
"""
from pathlib import Path
import importlib.util
import sys

HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    part = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(part)
    return part


workflow = load('journey', HERE/'v07-workflow.py')
fixture = load('keyboard_parity', HERE.parent/'keyboard-connectors-browser.py')
native, eventually = workflow.native, workflow.eventually
scene, (dx, dy) = fixture.board('Up', 'a', 'drag')
with_boot = True


def seed(store):
    store.evaluate("""async ([path,scene,step])=>{
        const changes={'exr.keyboard.v1':{settings:{coarseStep:step,animations:false}}};
        if(location.protocol==='chrome-extension:'){
          await chrome.storage.local.set(changes);
        }else{
          const r=await fetch('/__fixture_storage__',{method:'POST',body:JSON.stringify({set:changes}),
                               headers:{'Content-Type':'application/json'}});
          if(!r.ok)throw Error('Could not prepare disposable preferences');
        }
        const db=await RevWorkspaceCore.Database.open();
        try {
          const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);
          await m.save(path,scene,old.revision);
        }finally{db.db.close()}
    }""",[workflow.BOARD,scene,abs(dy)])


def run(page, ax, disk, out, report, passed, reference, navigation_idle, *, boot):
    get = lambda:{e['id']:e for e in native.native_elements(page)}
    key = page.keyboard.press
    eventually(lambda:'edge' in get())
    src = get()
    x, y = fixture.point(src['a'])
    dest = (x+dx, y+dy)

    def display():
        page.evaluate("""()=>{
          const api="""+native.NATIVE+""",s=api.getAppState();
          api.updateScene({captureUpdate:'NEVER',appState:{
            zoom:{value:1},scrollX:s.width/2-720,scrollY:s.height/2-450}});
        }""")
        page.wait_for_timeout(175)
        left,top=page.evaluate("""()=>{
          const a="""+native.NATIVE+""".getAppState();
          return [a.scrollX+a.offsetLeft,a.scrollY+a.offsetTop];
        }""")
        return x+left,y+top

    def landed():
        return fixture.point(get()['a'])==dest

    def saved():
        return fixture.point(fixture.index(disk())['a'])==dest

    def shot(name):
        page.wait_for_timeout(160)
        page.screenshot(path=out/(name+'.png'))

    sx,sy=display()
    page.mouse.move(sx,sy)
    page.mouse.down()
    page.mouse.move(sx+dx,sy+dy,steps=7)
    page.mouse.up()
    eventually(landed,5)
    expected=get()
    ends=fixture.world(expected['edge'])
    assert abs(ends[0][1]-expected['a']['y']-expected['a']['height']-6)<.025
    assert abs(expected['b']['y']-ends[-1][1]-6)<.025
    report['mouse']=ends
    shot('drag')
    passed('Pointer drag reversed both attached sides with six scene units of clearance')

    key('Control+z')
    eventually(lambda:fixture.point(get()['a'])==(x,y),4)
    sx,sy=display()
    page.mouse.click(sx,sy)
    key('Shift+ArrowUp')
    eventually(landed,5)
    shot('keys')
    actual=get()
    fixture.compare(expected,actual)
    report['keyboard']=fixture.world(actual['edge'])
    passed('A physical coarse key move matches the native path, endpoints and bindings')

    key('Control+z')
    eventually(lambda:fixture.point(get()['a'])==(x,y),5)
    key('Control+Shift+z')
    eventually(landed,5)
    fixture.compare(expected,get())
    eventually(saved,15)
    fixture.compare(expected,fixture.index(disk()))
    boot()
    eventually(landed,8)
    fixture.compare(expected,get())
    passed('One Undo/Redo pair, persisted OPFS and page reload keep both endpoints attached')


if __name__ == '__main__':
    workflow.main(sys.modules[__name__])

