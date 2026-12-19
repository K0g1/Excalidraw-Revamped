#!/usr/bin/env python3
"""Installed native Zen acceptance. All actions use synthetic disposable boards."""
from pathlib import Path
import importlib.util
import sys
from live import eventually
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('workflow',HERE/'v07-workflow.py')
workflow=importlib.util.module_from_spec(spec)
spec.loader.exec_module(workflow)
NATIVE=workflow.native.NATIVE


def seed(store):
    pass


def run(page,ax,disk,out,report,passed,reference,navigation_idle):
    c=ax.c
    def button(name):
        return ax.find(name,'button')['backendDOMNodeId']
    def bar():
        obj=c.send('DOM.resolveNode',{'backendNodeId':button('Toggle explorer')})['object']['objectId']
        try:
            return c.send('Runtime.callFunctionOn',{'objectId':obj,'functionDeclaration':"""function(){
              const b=this.closest('.bar'),s=getComputedStyle(b),r=b.getBoundingClientRect(),root=b.getRootNode();
              return {opacity:Number(s.opacity),pointer:s.pointerEvents,height:r.height,top:r.top,
                focus:!!b.contains(root.activeElement),duration:s.transitionDuration,
                edge:parseFloat(getComputedStyle(b,'::before').height)||0};
            }""",'returnByValue':True})['result']['value']
        finally:c.send('Runtime.releaseObject',{'objectId':obj})
    def top():
        return page.locator('#root').evaluate('r=>r.getBoundingClientRect().top')
    def native_mode(p):
        return p.evaluate('()=>'+NATIVE+'.getAppState().zenModeEnabled')
    def key_mode(target,expect):
        target.locator('.excalidraw').first.focus()
        page.keyboard.press('Alt+z')
        eventually(lambda:native_mode(target)==expect)
    def shell_mode(expect):
        eventually(lambda:page.locator('#exr-shell').evaluate('el=>el.hasAttribute("data-zen")')==expect)
        eventually(lambda:top()==(0 if expect else 43))
    def hide():
        page.mouse.move(900,220)
        eventually(lambda:bar()['opacity']==0)
        assert page.evaluate("document.elementFromPoint(750,24)?.id !== 'exr-shell'")
    def show():
        page.mouse.move(900,1)
        eventually(lambda:bar()['opacity']==1)
        page.mouse.move(900,25)
        assert bar()['opacity']==1 and page.evaluate("document.elementFromPoint(900,25)?.id==='exr-shell'")
        assert top()==0 and bar()['height']==43
    assert top()==43 and bar()['opacity']==1
    page.mouse.move(900,220)
    key_mode(page,True);shell_mode(True);hide()
    screenshot=lambda name:page.screenshot(path=out/(name+'.png'))
    screenshot('zen-hidden')
    show();screenshot('zen-reveal')
    hide()
    passed('Native Alt+Z reclaims all 43px, retains only a top hit strip, and fades the entire toolbar over rather than resizing the canvas')
    # Keyboard route starts at a formerly hidden control, then moves with a
    # real tab press. Focus the real accessible button (closed shadow).
    c.send('DOM.focus',{'backendNodeId':button('Toggle explorer')})
    page.keyboard.press('Tab')  # actual keyboard modality, not mouse/programmatic focus
    eventually(lambda:bar()['opacity']==1 and bar()['focus'])
    page.keyboard.press('Tab')
    assert bar()['focus'] and top()==0
    page.locator('.excalidraw').first.focus();hide()
    page.emulate_media(reduced_motion='reduce')
    assert bar()['duration']=='0s'
    show();page.mouse.move(900,220)
    assert bar()['opacity']==0
    passed('Keyboard focus exposes the controls and remains visible across Tab; OS reduced-motion removes the transition')
    # Enter real fullscreen using a trusted click in the offline fixture, not
    # a CSS imitation. The toolbar remains reachable beneath browser chrome.
    page.evaluate("document.addEventListener('click',()=>document.documentElement.requestFullscreen(),{once:true})")
    page.mouse.click(880,240)
    eventually(lambda:page.evaluate('document.fullscreenElement===document.documentElement'))
    show();hide()
    page.evaluate('()=>document.exitFullscreen()')
    eventually(lambda:page.evaluate('!document.fullscreenElement'))
    # Switch through the revealed real tab; switching boards does not
    # silently make native Zen normal or persist Zen into the .excalidraw file.
    show();ax.click('Scratch','tab');navigation_idle(ax);shell_mode(True);hide()
    assert native_mode(page)
    assert 'zenModeEnabled' not in disk('Scratch.excalidraw')['appState']
    passed('Document fullscreen and tab navigation retain native Zen; no board-file preference is written')
    show();ax.click('Plan','tab',button='right')
    ax.click('Open in other pane','menuitem')
    def split_frame():
        # page.frames is cached in Playwright's sync API. Pump protocol events
        # while the OOPIF navigates; sleeping in a Python-only predicate can
        # leave frame.url at its provisional value even after it mounted.
        page.wait_for_timeout(25)
        return next((f for f in page.frames if f.parent_frame is page.main_frame and
                     not f.is_detached() and f.url==reference+'editor-pane.html'),None)
    second=eventually(split_frame,22)
    workflow.native.await_native(second)
    eventually(lambda:not native_mode(second))
    second.locator('.excalidraw__canvas.interactive').click(position={'x':180,'y':125})
    shell_mode(False)
    key_mode(second,True);shell_mode(True);hide()
    assert second.frame_element().bounding_box()['y']==0
    key_mode(second,False);shell_mode(False)
    page.locator('.excalidraw__canvas.interactive').click(position={'x':170,'y':125})
    shell_mode(True)
    passed('Split follows the focused native pane, preserves separate mode state, and the split iframe reclaims the header space')
    # Independent exit path proves this is driven by native state, not just
    # handling the keyboard shortcut or replaying it across both panes.
    exit_button=page.locator('.disable-zen-mode--visible').first
    exit_button.click()
    eventually(lambda:not native_mode(page));shell_mode(False)
    assert bar()['height']==43 and bar()['opacity']==1
    passed('Native Exit Zen button restores ordinary toolbar layout without a shortcut')


if __name__=='__main__':
    workflow.main(sys.modules[__name__])
