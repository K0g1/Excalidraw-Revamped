"""Polling and trusted canvas input shared by the installed-browser acceptance drivers.
No Playwright dependency: the routing guards are also exercised by isolated unit checks.
"""
import time

# The input canvas is a sibling of the static canvas's wrapper. A UI overlay
# must not pass merely because it appears inside the editor.
INPUT_CANVAS = '.excalidraw canvas.excalidraw__canvas.interactive'

def eventually(fn,timeout=12):
    t=time.monotonic();last=None
    while time.monotonic()-t<timeout:
        try:
            result=fn()
            if result: return result
        except Exception as ex: last=ex
        time.sleep(.12)
    raise AssertionError(str(last) if last else 'Condition not observed within '+str(timeout)+'s')

class TrustedFrameCanvasPointer:
    """Require one real, correctly routed click, in the primary canvas or its OOPIF."""
    def __init__(self,page,frame):
        assert frame is page.main_frame or frame.parent_frame is page.main_frame and not frame.is_detached()
        self.page,self.frame=page,frame
        self.owner=None if frame is page.main_frame else frame.frame_element()
        frame.evaluate("""selector=>{
          window.qaOwnedCanvasInput?.abort.abort();
          const state=window.qaOwnedCanvasInput={seq:0,events:[],abort:new AbortController()};
          for(const type of ['pointermove','pointerdown','pointerup']){
            document.addEventListener(type,e=>{
              if(!e.isTrusted||e.pointerType!=='mouse'||!e.isPrimary)return;
              state.events.push({type,seq:++state.seq,x:e.clientX,y:e.clientY,buttons:e.buttons,
                button:e.button,shift:e.shiftKey,canvas:e.target.matches?.(selector)===true});
              if(state.events.length>20)state.events.shift();
            },{capture:true,passive:true,signal:state.abort.signal});
          }
        }""",INPUT_CANVAS)

    def cursor_events(self):
        return self.frame.evaluate("()=>({seq:qaOwnedCanvasInput.seq,events:qaOwnedCanvasInput.events})")

    @staticmethod
    def at(event,type,point):
        return event.get('type')==type and abs(event['x']-point[0])<=1.5 and abs(event['y']-point[1])<=1.5

    def click(self,point,*,shift=False,receipt=None,timeout=5):
        # The caller supplies current frame-local canvas coordinates. Nothing
        # clicks before both DOM owner and the actual trusted compositor route
        # are proven. Alternate by one pixel only to obtain a new hover event.
        row=receipt if receipt is not None else {}
        row['hoverAttempts']=0
        row['clickIssued']=False
        row.pop('failure',None)

        def hover_ready():
            row['hoverAttempts']+=1
            viewport=self.page.evaluate('()=>({x:0,y:0,width:innerWidth,height:innerHeight})')
            b=self.owner.bounding_box() if self.owner is not None else viewport
            if not b:return False
            x,y=point()
            off=(0,-1,1)[(row['hoverAttempts']-1)%3]
            local=(x+off,y)
            if not (1<=local[0]<b['width']-1 and 1<=local[1]<b['height']-1):return False
            screen=(b['x']+local[0],b['y']+local[1])
            row.update(frameBox=b,framePoint=list(local),screenPoint=list(screen),viewport=viewport)
            if not (0<=screen[0]<viewport['width'] and 0<=screen[1]<viewport['height']):return False
            if self.owner is not None:
                row['ownerHit']=self.owner.evaluate("""(frame,[x,y])=>{
                  const host=document.elementFromPoint(x,y),exact=frame.getRootNode().elementFromPoint?.(x,y);
                  return {atFrame:exact===frame,outer:host?.id||host?.tagName||null,
                          local:exact?.tagName||null,frame:frame.getAttribute('src')?.split(/[?#]/)[0]?.split('/').pop()};
                }""",screen)
                if not row['ownerHit']['atFrame']:return False
            row['canvasHit']=self.frame.evaluate("""([p,selector])=>{
                const hit=document.elementFromPoint(...p);
                return {interactive:hit?.matches(selector)===true,tag:hit?.tagName??null,
                        classes:hit?.getAttribute('class')??null};
            }""",[local,INPUT_CANVAS])
            if not row['canvasHit']['interactive']:return False
            prior=self.cursor_events()['seq']
            self.page.mouse.move(*screen,steps=3)
            state=self.cursor_events()
            row['hoverEvent']=state['events'][-1] if state['events'] else None
            e=row['hoverEvent'] or {}
            if not (e.get('seq',0)>prior and self.at(e,'pointermove',local) and e['canvas'] and e['buttons']==0):
                return False
            # A native camera reveal can finish between reading the scene and
            # the compositor hover. Never click the former location of the target.
            now=point()
            row['livePointAfterHover']=list(now)
            return (local,state['seq']) if abs(now[0]-x)<=.5 and abs(now[1]-y)<=.5 else False

        try:
            local,floor=eventually(hover_ready,timeout)
        except AssertionError as e:
            row['failure']=str(e).split('Call log:')[0][:300]
            raise AssertionError({'wrongFrameOrCanvasHover':row,'nativeClickIssued':False}) from e
        # No retry (and no extra implicit mousemove) after this point.
        if shift:self.page.keyboard.down('Shift')
        try:
            row['clickIssued']=True
            self.page.mouse.down()
            self.page.mouse.up()
        finally:
            if shift:self.page.keyboard.up('Shift')

        def delivered():
            events=[e for e in self.cursor_events()['events'] if e['seq']>floor and e['type'] in ('pointerdown','pointerup')]
            row['nativePointerEvents']=events
            if len(events)!=2:return False
            down,up=events
            return (self.at(down,'pointerdown',local) and self.at(up,'pointerup',local) and down['canvas']
                    and down['buttons']==1 and up['buttons']==0 and down['button']==up['button']==0
                    and down['shift']==up['shift']==shift)

        try:
            eventually(delivered,2)
        except AssertionError as e:
            raise AssertionError({'oneClickDidNotReachOwnedCanvas':row}) from e
        return row
