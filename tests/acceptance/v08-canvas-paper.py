#!/usr/bin/env python3
"""Exercise the packaged Canvas paper in the native renderer and its real split.

Uses the offline v07-workflow.py disposable host, storage and OPFS journey.
--installed requires full Chromium with extensions; default transport is a fixture.
Both modes drive production controls with browser input, not a product test API.
"""
import base64
import hashlib
import importlib.util
import io
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from live import blank, eventually, rectangle

spec = importlib.util.spec_from_file_location("workflow", Path(__file__).with_name("v07-workflow.py"))
workflow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workflow)
native = workflow.native
with_boot = with_pdf_controls = True
STATIC = ".excalidraw__canvas-wrapper > canvas.excalidraw__canvas.static"


def seed(store):
    plan = blank()
    items = plan["elements"]

    def add(ident, x, y, w, h, **kw):
        e = rectangle(len(items))
        e.update(id=ident, x=x, y=y, width=w, height=h, **kw)
        items.append(e)

    def label(ident, x, y, text, size, color):
        add(ident,x,y,len(text)*size*.51,size*1.15,type="text",fontFamily=2,fontSize=size,
            text=text,originalText=text,strokeColor=color,textAlign="left",verticalAlign="top",
            containerId=None,lineHeight=1.15,autoResize=True)

    label("heading",214,205,"Field notebook",34,"#263e58")
    for i,(name,x,y,color) in enumerate([
            ("Observe",215,330,"#a5d8ff"),("Sketch",532,388,"#ffffff"),("Compare",850,330,"#b2f2bb")]):
        add(name,x,y,206,112,backgroundColor=color,strokeWidth=2,strokeColor="#365475",roundness={"type":3})
        label("caption"+str(i),x+48,y+41,name,24,"#233952")
    for i,(x,y,dy) in enumerate([(437,390,48),(754,438,-48)]):
        add("edge"+str(i),x,y,79,48,type="arrow",strokeWidth=2,strokeColor="#365475",
            points=[[0,0],[79,dy]],endArrowhead="arrow",startArrowhead=None,
            startBinding=None,endBinding=None,lastCommittedPoint=None,elbowed=False)
    grid, mirror = blank(), blank()
    grid["appState"].update(gridModeEnabled=True,gridSize=20,gridStep=5)
    mirror["appState"].update(viewBackgroundColor="#24374c")
    store.evaluate("""async scenes=>{
      const db=await RevWorkspaceCore.Database.open();
      try {
        const m=await RevWorkspaceCore.Manager.open(db);
        for (const [path,scene] of Object.entries(scenes)) {
          const prior=await m.read(path);
          await m.save(path,scene,prior.revision);
        }
      } finally { db.db.close(); }
    }""",{workflow.BOARD:plan,"Scratch.excalidraw":grid,"Mirror.excalidraw":mirror})


def state(target):
    return target.evaluate("""()=>{
      const a=""" + native.NATIVE + """.getAppState();
      return {x:a.scrollX,y:a.scrollY,z:a.zoom.value,grid:a.gridModeEnabled,bg:a.viewBackgroundColor,
        dark:a.theme==='dark',dpr:devicePixelRatio,selected:Object.keys(a.selectedElementIds)};
    }""")


def camera(target,z=1,x=0,y=0):
    # Set exact *fixture views* via the native camera. Product choices never
    # use this path, and a separate pointer gesture exercises actual panning.
    target.evaluate("""async ([z,x,y])=>{
      const api=""" + native.NATIVE + """;
      api.updateScene({appState:{zoom:{value:z},scrollX:x,scrollY:y},captureUpdate:"NEVER"});
      for(let i=0;i<3;i++) await new Promise(requestAnimationFrame);
    }""",[z,x,y])
    a = state(target)
    assert [a["z"],a["x"],a["y"]]==[z,x,y],a


def surface(target):
    data = target.locator(STATIC).evaluate("c=>c.toDataURL()")
    return Image.open(io.BytesIO(base64.b64decode(data.split(",",1)[1]))).convert("RGB")


def hooked(target):
    return target.locator(STATIC).evaluate("""c=>{
      const ctx=c.getContext("2d");
      const ui=document.querySelector(".excalidraw__canvas.interactive").getContext("2d");
      const fresh=document.createElement("canvas").getContext("2d");
      const native=CanvasRenderingContext2D.prototype;
      return ["setTransform","fillRect","clearRect"].map(k=>[
        Object.hasOwn(ctx,k), !Object.hasOwn(ui,k)&&ui[k]===native[k],
        !Object.hasOwn(fresh,k)&&fresh[k]===native[k],String(native[k]).includes("[native code]")]);
    }""")


def difference(a,b):
    return max(abs(x-y) for x,y in zip(a,b))


def verify_pitch(im,mode,spacing,z=1,dpr=1,x=0,y=0):
    # n*spacing are retained world coordinates. Zoom changes how finely
    # they are subdivided. Sample both axes, include an off-line negative.
    scale = dpr*z
    dx = math.floor(x*scale+.5)
    dy = math.floor(y*scale+.5)
    pitch = spacing*scale / 2**math.floor(math.log2(z))
    col = dx % pitch
    row = dy % pitch
    half = pitch/4
    baseline = im.getpixel((round(col+half),round(row+half)))

    def near(cx,cy):
        return max(difference(baseline,im.getpixel((px,py)))
                   for px in range(round(cx)-1,round(cx)+2)
                   for py in range(round(cy)-1,round(cy)+2))

    far_x = col+pitch*max(2,math.floor((im.width-col-8)/pitch))
    off = near(col+pitch+half,row+pitch+half)
    on = min(near(col+pitch*i,row+pitch) for i in (1,2,3,4))
    far_y = row+pitch*max(2,math.floor((im.height-row-8)/pitch))
    between = half if mode=="graph" else 0
    right = near(far_x,row+pitch+between)
    bottom = near(col+pitch+between,far_y)
    vertical = near(col+pitch,row+pitch+half)
    horizontal = near(col+pitch+half,row+pitch)
    assert min(on,right,bottom)>=4 and off<=2,(mode,pitch,on,right,bottom,off)
    assert (min(horizontal,vertical)>=4 if mode=="graph" else max(horizontal,vertical)<=2),(mode,horizontal,vertical)
    return dict(pitch=pitch,near=on,right=right,bottom=bottom,between=off,bar=horizontal)


def run(page,ax,disk,out,report,passed,reference,navigation_idle,boot,pdf_pane,click_control):
    key = page.keyboard.press
    shot = lambda name:page.screenshot(path=out/(name+".png"))
    initial = disk()
    report["profiles"] = {}
    mode_names = {"graph":"Graph paper","dots":"Dot paper","blank":"Blank paper"}

    def choose(mode,via_settings=False,keep=False):
        if via_settings:
            ax.click("Settings","button")
            ax.find("Workspace settings","dialog")
        else:
            page.locator(".excalidraw").first.focus()
            key("Control+k")
            ax.find("Find a command","searchbox")
            page.keyboard.insert_text("Canvas paper")
            key("Enter")
            ax.find("Canvas paper","dialog")
        ax.click(mode_names[mode],"radio")
        page.wait_for_timeout(185)
        if not keep:
            ax.click("Done","button")
            page.wait_for_timeout(85)

    def export_png(name):
        ax.click("Export drawing","button")
        ax.find("Export drawing","dialog")
        ax.find("Long edge (px)","spinbutton")
        with page.expect_download(timeout=30000) as item:
            ax.click("Download","button")
        assert item.value.suggested_filename.lower().endswith(".png")
        path = out/(name+".png")
        item.value.save_as(path)
        image = Image.open(path).convert("RGBA")
        return image.size,hashlib.sha256(image.tobytes()).hexdigest()

    eventually(lambda:len(native.native_elements(page))==9)
    camera(page)
    baseline = surface(page)
    assert hooked(page)==[[False,True,True,True]]*3
    assert len(baseline.crop((0,0,500,180)).getcolors(1))==1
    exported = export_png("blank-export")
    passed("Blank by default. No hooks, native drawing exports normally")

    # Simulate an unsupported renderer whose context is already decorated.
    # A scoped own property cannot affect other editors or browser prototypes.
    page.locator(STATIC).evaluate("c=>{const q=c.getContext('2d');q.fillRect=q.fillRect;}")
    choose("graph",keep=True)
    ax.find("Paper isn’t available",contains=True)
    shot("unsupported")
    assert surface(page).tobytes()==baseline.tobytes()
    ax.click("Blank paper","radio")
    ax.click("Done","button")
    page.locator(STATIC).evaluate("c=>{delete c.getContext('2d').fillRect;}")
    passed("An occupied native context is left intact, with an explicit fallback in the dialog")

    for mode in ["graph","dots"]:
        choose(mode,via_settings=mode=="graph",keep=True)
        assert hooked(page)==[[True,True,True,True]]*3
        shot(mode+"-controls")
        ax.click("Done","button")
        camera(page)
        first = surface(page)
        for region in [(230,342,403,363),(548,401,713,422),(868,343,1030,361)]:
            assert first.crop(region).tobytes()==baseline.crop(region).tobytes(),(mode,region)
        shot(mode+"-notebook")
        evidence = report["profiles"][mode] = []
        evidence.append(verify_pitch(first,mode,20))
        # At a level boundary the two visible lattices should match, up to
        # antialiasing. A half-pixel rounding error can shift every line.
        reference_patch = first.crop((0,0,480,180))
        for z in [.9999999,1.0000001,1.9999999,2.0000001]:
            camera(page,z)
            delta=ImageChops.difference(reference_patch,surface(page).crop((0,0,480,180)))
            mean=max(ImageStat.Stat(delta).mean)
            assert mean<.20,(mode,z,mean)
            evidence.append(dict(zoom=z,mean_channel_delta=mean))
        camera(page,1,13,-9)
        moved = surface(page)
        assert moved.crop((13,0,513,130)).tobytes()==first.crop((0,9,500,139)).tobytes()
        for z in [.1,.5,1.5,2,4,30]:
            camera(page,z,0,1280 if z<1 else 0)
            result=verify_pitch(surface(page),mode,20,z)
            evidence.append(dict(zoom=z,**result))
            if z==1.5:
                assert difference(surface(page).getpixel((15,15)),(255,255,255))>=3
            if z==2:
                assert difference(first.getpixel((10,10)),(255,255,255))==0
                assert difference(surface(page).getpixel((20,20)),(255,255,255))>=5
        camera(page,1.5,37,-93)
        shot(mode+"-subdivision")
        camera(page)
        passed(mode+": both axes stay world-anchored, 10–3000% zoom, new subdivisions, opaque white/colored shapes occlude paper")

    box=page.locator(".excalidraw canvas.interactive").bounding_box()
    page.mouse.click(box["x"]+245,box["y"]+352)
    eventually(lambda:"Observe" in state(page)["selected"])
    page.mouse.click(box["x"]+750,box["y"]+725)
    eventually(lambda:not state(page)["selected"])
    page.keyboard.down("Control")
    try:
        page.mouse.wheel(0,-105)
    finally:
        page.keyboard.up("Control")
    eventually(lambda:state(page)["z"]>1)
    page.wait_for_timeout(220)
    zoomed=state(page)
    verify_pitch(surface(page),"dots",20,zoomed["z"],zoomed["dpr"],zoomed["x"],zoomed["y"])
    camera(page)
    passed("Real canvas clicks select through paper. Ctrl+wheel zoom retains dot spacing at the viewport edges")
    page.evaluate("()=>fixtureAsk('config',{theme:'dark'})")
    eventually(lambda:state(page)["dark"])
    page.wait_for_timeout(160)
    dark = surface(page)
    verify_pitch(dark,"dots",20)
    assert dark.getpixel((20,20))[1] > dark.getpixel((23,23))[1] + 12
    shot("dark-dots")
    choose("dots",keep=True)
    shot("dark-controls")
    ax.click("Done","button")
    page.evaluate("()=>fixtureAsk('config',{theme:'light'})")
    eventually(lambda:not state(page)["dark"])
    camera(page)
    assert export_png("dots-export")==exported
    report["export"] = dict(size=exported[0],rgba_sha256=exported[1])
    assert disk()==initial
    passed("Native dark/light switch, unchanged board file and pixel-identical PNG exports with paper on and off")

    # Keep Playwright and Chromium's physical input area in sync across
    # the DPR sweep. Clearing a second CDP session's override alone can
    # leave the bottom of a later split PDF outside the input surface.
    viewport = page.viewport_size
    assert viewport and [viewport["width"],viewport["height"]] == page.evaluate("[innerWidth,innerHeight]")
    probe_size = {"width":1300,"height":830}
    session=page.context.new_cdp_session(page)
    window = session.send("Browser.getWindowForTarget")
    bounds = {key:window["bounds"][key] for key in ("width","height")}
    page.set_viewport_size(probe_size)
    for ratio in [1.5,2]:
        session.send("Emulation.setDeviceMetricsOverride",{**probe_size,"mobile":False,
                                                            "deviceScaleFactor":ratio})
        for mode in ["graph","dots"]:
            choose(mode)
            camera(page,1.273,-13.325,14.625)
            assert page.evaluate("[innerWidth,innerHeight]") == [probe_size["width"],probe_size["height"]]
            assert state(page)["dpr"]==ratio
            scale=page.locator(STATIC).evaluate("c=>c.width/c.getBoundingClientRect().width")
            assert abs(scale-ratio)<.005,scale
            report["profiles"][mode].append(dict(ratio=ratio,**verify_pitch(surface(page),mode,20,1.273,ratio,-13.325,14.625)))
            if ratio==2 and mode=="dots":
                shot("retina-dots")
    session.send("Emulation.clearDeviceMetricsOverride")
    session.detach()
    page.set_viewport_size(viewport)
    # A viewport resize can reset the extra space reserved by the full
    # Chromium workflow for controls near the bottom of the screen.
    restore = page.context.new_cdp_session(page)
    restore.send("Browser.setWindowBounds", {"windowId":window["windowId"],"bounds":bounds})
    restore.detach()
    eventually(lambda:page.evaluate("[innerWidth,innerHeight]") == [viewport["width"],viewport["height"]])
    eventually(lambda:state(page)["dpr"]==1)
    camera(page)
    passed("Fractional and 2× device pixel ratios with fractional, negative pan stay aligned through the far edge")

    choose("dots",keep=True)
    for invalid in ["bad hex","#00ff00aa"]:
        ax.click("Paper ink hex","textbox")
        key("Control+a")
        page.keyboard.insert_text(invalid)
        key("Tab")
        ax.find("Enter six hex digits",contains=True)
    ax.click("Paper ink hex","textbox")
    key("Control+a")
    page.keyboard.insert_text("#CB2244")
    key("Tab")
    for field in ["Paper spacing","Paper strength"]:
        ident = ax.find(field,"combobox")["backendDOMNodeId"]
        ax.c.send("DOM.focus",{"backendNodeId":ident})
        key("End")
    page.wait_for_timeout(240)
    shot("custom-controls")
    ax.click("Done","button")
    camera(page)
    custom = surface(page)
    verify_pitch(custom,"dots",28)
    r,g,b = custom.getpixel((28,28))
    assert r>g+35 and r>b+22 and g<165,(r,g,b)
    ax = boot()
    camera(page)
    eventually(lambda:hooked(page)==[[True,True,True,True]]*3)
    assert surface(page).crop((0,0,500,180)).tobytes()==custom.crop((0,0,500,180)).tobytes()
    assert disk()==initial
    passed("Reject invalid ink, save custom red ink, Roomy spacing and Bold dots; exact raster survives page reload")

    ax.click("Scratch","tab")
    eventually(lambda:state(page)["grid"])
    navigation_idle(ax)
    camera(page)
    grid = surface(page)
    assert grid.crop((0,0,300,160)).getcolors(1) is None
    choose("blank")
    assert state(page)["grid"] and grid.tobytes()==surface(page).tobytes()
    choose("graph")
    assert state(page)["grid"] and grid.tobytes()==surface(page).tobytes()
    ax.click("Plan","tab")
    eventually(lambda:not state(page)["grid"] and len(native.native_elements(page))==9)
    navigation_idle(ax)
    camera(page)
    verify_pitch(surface(page),"graph",28)
    passed("Native snap grid keeps its exact pixels across all paper choices; returning to an ordinary tab restores paper")

    ax.click("Mirror","treeitem",contains=True,button="right")
    with page.expect_event("framenavigated",predicate=lambda f:f.url==reference+"editor-pane.html") as mounted:
        ax.click("Open in other pane","menuitem")
    other=mounted.value
    native.await_native(other)
    navigation_idle(ax)
    eventually(lambda:state(other)["bg"]=="#24374c" and hooked(other)==[[True,True,True,True]]*3)
    camera(page)
    camera(other,1.5,24,-8)
    for mode in ["graph","dots"]:
        if mode=="dots":
            choose(mode,via_settings=True)
        camera(page)
        camera(other,1.5,24,-8)
        primary = surface(page)
        verify_pitch(primary,mode,28)
        verify_pitch(surface(other),mode,28,1.5,1,24,-8)
        camera(other,2,-17,19)
        assert surface(page).tobytes()==primary.tobytes()
        verify_pitch(surface(other),mode,28,2,1,-17,19)
        shot("split-"+mode)
    assert disk()==initial
    assert disk("Mirror.excalidraw")["appState"]["viewBackgroundColor"]=="#24374c"
    with page.expect_event("framedetached",predicate=lambda f:f==other):
        ax.click("Split view","button")
    navigation_idle(ax)
    passed("Independent split cameras on light and custom dark boards; both receive settings without changing saved boards")

    # Insert an actual PDF.js crop onto the board, then compare its complete
    # interior with the paper switched off. Only the surrounding area may vary.
    ax.click("Rocks.pdf","treeitem",contains=True)
    key("Enter")
    # A newly painted PDF can become actionable before its separate renderer
    # is receiving input. Prove a trusted pointer move in that frame, click
    # once, then use the focus set by the real button (no forced refocus).
    pdf = pdf_pane()
    # A visible, enabled footer alone doesn't prove the target is reachable.
    # Record both DOM hit tests before the trusted input check below.
    owner = pdf.frame_element()
    button = pdf.locator("#select").bounding_box()
    assert button
    point = [button["x"] + button["width"] / 2, button["y"] + button["height"] / 2]
    report["paperInput"] = hit = owner.evaluate("""(el,[x,y])=>{
      const r = el.getBoundingClientRect();
      return {frame:el.getRootNode().elementFromPoint(x,y)===el, inert:!!el.closest("[inert]"),
        local:[x-r.x,y-r.y], viewport:[innerWidth,innerHeight,outerWidth,outerHeight]};
    }""", point)
    hit["button"] = pdf.evaluate("""([x,y])=>document.getElementById("select")
      .contains(document.elementFromPoint(x,y))""", hit["local"])
    assert hit["frame"] and hit["button"] and not hit["inert"], hit
    click_control(pdf, "#select")
    pdf.locator("#cropBody").wait_for(state="visible")
    eventually(lambda:pdf.evaluate('document.hasFocus() && document.activeElement?.id==="cropBody"'))
    key("Enter")
    crop = eventually(lambda:next((e for e in disk()["elements"] if e["type"]=="image"),None))
    assert crop["id"].startswith("rev-crop-")
    with page.expect_event("framedetached",predicate=lambda f:f==pdf):
        click_control(pdf, "#close")
    native.select_native(page,[])
    camera(page,1,210-crop["x"],220-crop["y"])
    page.wait_for_timeout(240)
    filled = surface(page)
    region=(218,228,math.floor(210+crop["width"])-8,math.floor(220+crop["height"])-8)
    assert region[2]-region[0]>25 and region[3]-region[1]>25
    shot("opaque-pdf-crop")
    choose("blank")
    unfilled = surface(page)
    assert hooked(page)==[[False,True,True,True]]*3
    assert filled.crop(region).tobytes()==unfilled.crop(region).tobytes()
    assert filled.crop((0,0,125,125)).tobytes()!=unfilled.crop((0,0,125,125)).tobytes()
    assert "paper" not in str(disk()["appState"]).lower()
    passed("Real PDF.js crop masks every dot; turning paper off restores untouched native canvas methods")

    # A paper preference change cannot consume the user's next undo.
    page.locator(".excalidraw").first.focus()
    key("Control+z")
    eventually(lambda:not any(e["type"]=="image" for e in native.native_elements(page)))
    choose("graph")
    page.locator(".excalidraw").first.focus()
    key("Control+Shift+z")
    eventually(lambda:any(e["id"]==crop["id"] for e in native.native_elements(page)))
    passed("Native Undo and Redo cross paper changes without losing the inserted crop")

    native.select_native(page,[])
    camera(page)
    box=page.locator(".excalidraw canvas.interactive").bounding_box()
    page.mouse.move(box["x"]+780,box["y"]+615)
    page.mouse.down(button="middle")
    page.mouse.move(box["x"]+837,box["y"]+648,steps=7)
    page.mouse.up(button="middle")
    moved = eventually(lambda:state(page) if abs(state(page)["x"])>10 else None)
    verify_pitch(surface(page),"graph",28,moved["z"],moved["dpr"],moved["x"],moved["y"])
    # Keyboard-only radio changes on a narrow window must not hide any controls.
    page.set_viewport_size({"width":390,"height":800})
    page.locator(".excalidraw").first.focus()
    key("Control+k")
    ax.find("Find a command","searchbox")
    page.keyboard.insert_text("Canvas paper")
    key("Enter")
    ax.find("Canvas paper","dialog")
    key("ArrowRight")
    def checked(name):
        return any(x.get("name")=="checked" and x["value"]["value"]=="true"
                   for x in ax.find(name,"radio").get("properties",[]))
    eventually(lambda:checked("Dot paper"))
    for name,role in [("Paper spacing","combobox"),("Paper ink hex","textbox"),("Automatic paper ink","button")]:
        node=ax.find(name,role)
        quad=ax.c.send("DOM.getBoxModel",{"backendNodeId":node["backendDOMNodeId"]})["model"]["border"]
        assert min(quad[::2])>=0 and max(quad[::2])<=390,(name,quad)
    ax.click("Automatic paper ink","button")
    page.wait_for_timeout(185)
    shot("narrow-controls")
    ax.click("Done","button")
    page.set_viewport_size({"width":1630,"height":960})
    camera(page)
    verify_pitch(surface(page),"dots",28)
    passed("Keyboard-only radio switching in a 390px viewport; all options fit and automatic ink can be restored")
    ax.click("Workspace options","button")
    ax.click("Hide workspace","menuitem")
    ax.find("Workspace","button")
    eventually(lambda:hooked(page)==[[False,True,True,True]]*3)
    passed("Trusted middle-button drag pans through graph paper; hiding the workspace restores native context methods")


if __name__ == "__main__":
    workflow.main(sys.modules[__name__])
