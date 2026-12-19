#!/usr/bin/env python3
"""Real user-entrypoint settings/canvas/portability checks for an exact ZIP.

--installed runs the actual extension in a synthetic, offline editor with only
fixture drawings in OPFS. Screenshots include the UI the user actually opens.
This is not a benchmark of hardware or the live excalidraw.com deployment.
"""
import importlib.util
import json
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import TimeoutError as ScreenshotTimeout
from live import eventually

spec=importlib.util.spec_from_file_location("studio_paper",Path(__file__).with_name("v08-canvas-paper.py"))
paper=importlib.util.module_from_spec(spec);spec.loader.exec_module(paper)
workflow=paper.workflow
seed=paper.seed
with_boot=True

def capture_studio_stage(page,out,report,name):
    # A viewport capture on the hosted runner can take longer than the
    # 9-second default for UI lookups even after Playwright loads the fonts.
    # Retry just the capture, with no intervening user input or scene change.
    result={"status":"timeout","attempts":0}
    report.setdefault("studioCaptures",{})[name]=result
    for timeout in (20000,25000):
        result["attempts"]+=1
        try:
            page.screenshot(path=out/(name+".png"),animations="disabled",timeout=timeout)
        except ScreenshotTimeout:
            print(f"Studio screenshot {name}: capture timeout on attempt {result['attempts']}",flush=True)
        else:
            result["status"]="captured"
            return
    # Keep exercising the controls so their result remains distinguishable
    # from missing visual evidence. The scenario still fails at the end.

def run(page,ax,disk,out,report,passed,reference,navigation_idle,boot):
    before_disk=disk()
    def shot(name):
        capture_studio_stage(page,out,report,name)
    def open_settings():
        ax.click("Settings","button")
        ax.find("Workspace settings","dialog")
    def exact(name,role,body):
        n=ax.find(name,role)
        obj=ax.c.send("DOM.resolveNode",{"backendNodeId":n["backendDOMNodeId"]})["object"]["objectId"]
        try:
            res=ax.c.send("Runtime.callFunctionOn",{"objectId":obj,"functionDeclaration":"function(){"+body+"}","returnByValue":True})
            assert not res.get("exceptionDetails"),res
            return res["result"].get("value")
        finally:ax.c.send("Runtime.releaseObject",{"objectId":obj})
    def search(s):
        ax.click("Search settings","searchbox");page.keyboard.press("Control+a");page.keyboard.insert_text(s)
    def set_text(name,value,role="textbox"):
        ax.click(name,role);page.keyboard.press("Control+a");page.keyboard.insert_text(value);page.keyboard.press("Tab")
    def choose(name,value):
        vals=exact(name,"combobox","return [...this.options].map(o=>o.value)")
        n=ax.find(name,"combobox")
        ax.c.send("DOM.focus",{"backendNodeId":n["backendDOMNodeId"]})
        page.keyboard.press("Home")
        for _ in range(vals.index(value)):
            page.keyboard.press("ArrowDown")
        page.keyboard.press("Tab")
        actual=exact(name,"combobox","return this.value")
        assert actual==value,(name,value,actual)
    def upload(doc):
        # Paths take Chromium's browser-driven file-input path, not the
        # FilePayload helper that synthesizes an untrusted script event.
        with tempfile.TemporaryDirectory(prefix="exr-settings-chooser-") as td:
            f=Path(td)/"settings.json";f.write_text(json.dumps(doc),encoding="utf-8")
            with page.expect_file_chooser(timeout=5000) as chooser:ax.click("Import settings","button")
            chooser.value.set_files(f)
            ax.find("Apply imported settings","button")
    def native_accent():
        return page.locator(".excalidraw").first.evaluate("e=>getComputedStyle(e).getPropertyValue('--color-primary').trim().toLowerCase()")
    def palette():return page.locator("html").get_attribute("data-exr-palette")
    paper.camera(page);page.wait_for_timeout(160)
    surface=paper.surface(page);base=surface.getpixel((3,3));classic=native_accent()
    open_settings()
    ax.find("Search settings","searchbox")
    desktop=exact("Workspace settings","dialog","const r=this.getBoundingClientRect();return [r.width,r.height]")
    assert desktop[0]>=800 and desktop[1]>=620,desktop
    shot("01-settings-desktop")
    # Check actual input names rather than duplicated headings in the sidebar.
    cases=[
       ("interface palette","Interface palette","combobox"),("primary text","Primary text hex","textbox"),
       ("protect connections","Protect connections when moving shapes","checkbox"),("box selection","Box selection behavior","combobox"),
       ("canvas paper","Graph paper","radio"),("shape type","Shape type","combobox"),("connector width","Connector width (px)","spinbutton"),
       ("selection magnifier","Show selection magnifier","checkbox"),("magnifier opacity","Magnifier opacity (%)","spinbutton"),
       ("magnifier maximum","Magnifier maximum width (px)","spinbutton"),("magnifier width","Magnifier width (px)","spinbutton"),
       ("fill color","Fill color","checkbox"),("fill pattern","Fill pattern","checkbox"),("font size","Font size","checkbox"),
       ("label padding","Label padding (em)","spinbutton"),("after editing","Fit shapes after editing their labels","radio"),
       ("fine increment","Fine increment (px)","spinbutton"),("coarse adjustment","Coarse adjustment modifier","combobox"),
       ("scaling percentage","Scale up (%)","spinbutton"),("option+c","Scale up (%)","spinbutton"),
       ("extension updates","Extension updates","button"),("import settings","Import settings","button")
    ]
    for q,name,role in cases:search(q);ax.find(name,role)
    search("Add a shape right");ax.click("Add a shape right","button")
    assert exact("Find a command","searchbox","return [this.value,this.getRootNode().activeElement===this]")==["Add a shape right",True]
    ax.find("Remap Add a shape right","button");ax.find("Remap alternate Add a shape right","button")
    assert "Remap Connect marks or Shift-clicked shapes" not in ax.names(["button"])
    ax.click("Remap alternate Add a shape right","button");page.keyboard.press("Escape")
    assert exact("Remap alternate Add a shape right","button","return this.textContent")=="Add"
    search("nonmatching cottage umbrella 12345");ax.find("No matching settings.","StaticText")
    page.keyboard.press("Escape");ax.find("Workspace settings","dialog")
    ax.click("Appearance","button");ax.click("Browse 25 themes","button");ax.click("Use Blueprint theme","button")
    eventually(lambda:palette()=="blueprint" and native_accent()!=classic)
    themed=native_accent();ax.click("Theme native editor controls","checkbox")
    eventually(lambda:native_accent()==classic and palette()=="blueprint")
    ax.click("Edit theme colors","button");ax.click("Edit dark colors","button");set_text("Panel surface hex","#242232")
    eventually(lambda:page.locator("html").evaluate("e=>getComputedStyle(e).getPropertyValue('--exr-dark-bg').trim()")=="#242232")
    shot("02-preset-and-custom-colors")
    ax.click("Done","button");paper.camera(page);page.wait_for_timeout(100)
    same=paper.surface(page);assert same.getpixel((3,3))==base
    assert disk()==before_disk
    passed("Top-left live search reaches every section including advanced colors and an individual keyboard command; every color change is profile-only")
    # Use the display-only backdrop with blank paper: scene fills must survive.
    open_settings();ax.click("Canvas & selection","button");ax.click("Use a display-only canvas color","checkbox")
    set_text("Canvas display hex","#dbe7ed");ax.click("Done","button")
    bg=(219,231,237)
    eventually(lambda:paper.surface(page).getpixel((3,3))==bg)
    painted=paper.surface(page);fill=(165,216,255)
    swatches=[(x,y) for y in range(0,surface.height,5) for x in range(0,surface.width,5) if surface.getpixel((x,y))==fill]
    assert len(swatches)>35,len(swatches)
    assert all(painted.getpixel(xy)==fill for xy in swatches)
    assert disk()==before_disk
    open_settings();ax.click("Canvas & selection","button");ax.click("Use a display-only canvas color","checkbox");ax.click("Done","button")
    eventually(lambda:paper.surface(page).getpixel((3,3))==base)
    assert disk()==before_disk
    passed("Display-only backdrop visibly changes blank display pixels, preserves measured opaque shape pixels and the drawing file, then restores the original backdrop")
    open_settings();ax.click("Import & export","button")
    eventually(lambda:exact("Import & export","button","return this.getAttribute('aria-current')")=="location")
    ax.click("Include workspace preferences","checkbox");ax.click("Include key assignments","checkbox")
    with page.expect_download(timeout=6000) as dl:ax.click("Export settings","button")
    doc=json.loads(Path(dl.value.path()).read_text())
    assert set(doc)=={"format","version","sections"} and set(doc["sections"])=={"themes"}
    assert doc["sections"]["themes"]["palette"]=="blueprint" and doc["sections"]["themes"]["nativeControls"] is False
    assert doc["sections"]["themes"]["edits"]["blueprint"]["dark"]["bg"]=="#242232"
    for name in ("Nested/",workflow.BOARD,workflow.PDF,"Scratch.excalidraw","settings","overrides"):
        assert name not in json.dumps(doc["sections"]["themes"]),name
    ax.click("Appearance","button");ax.click("Browse 25 themes","button");ax.click("Use Cherry blossom theme","button");eventually(lambda:palette()=="petal")
    ax.click("Import & export","button");upload(doc);assert palette()=="petal";ax.click("Apply imported settings","button")
    eventually(lambda:palette()=="blueprint" and native_accent()==classic);ax.click("Done","button")
    ax=boot();assert palette()=="blueprint" and native_accent()==classic
    passed("A themes-only export omits commands, preferences and all workspace data; theme import requires a second action, survives reload and leaves the drawing unchanged")
    open_settings();ax.click("Movement","button")
    assert exact("Coarse adjustment modifier","combobox","return this.value")=="Shift"
    set_text("Resize increment (px)","43","spinbutton")
    def movement_unchanged():
        assert exact("Coarse adjustment modifier","combobox","return this.value")=="Shift"
        assert exact("Resize increment (px)","spinbutton","return this.valueAsNumber")==43
    movement_unchanged()
    # Valid shortcut-only export from a source that freed all four Alt+Shift
    # workspace arrows and moved its coarse modifier there. It can then assign
    # Shift+Right to shape creation. The receiver keeps its own coarse Shift.
    released_tabs=dict.fromkeys(("app.next","app.prev","app.tabLeft","app.tabRight"),"")
    mixed={**doc,"sections":{"themes":{**doc["sections"]["themes"],"palette":"petal"},
        "shortcuts":{"overrides":released_tabs,"secondaryOverrides":{"create.right":"Shift+ArrowRight"}}}}
    ax.click("Import & export","button");upload(mixed);assert palette()=="blueprint"
    ax.click("Apply imported settings","button");ax.find("Shortcut conflict:","StaticText",contains=True)
    assert palette()=="blueprint";movement_unchanged()
    ax.click("Include key assignments","checkbox");ax.click("Apply imported settings","button")
    eventually(lambda:palette()=="petal")
    movement_unchanged()
    ax.click("Keyboard shortcuts","button");ax.click("Find a command","searchbox");page.keyboard.insert_text("Add a shape right")
    assert exact("Remap alternate Add a shape right","button","return this.textContent")=="Add"
    ax.click("Done","button")
    passed("A conflicting selected shortcut leaves both scopes unchanged; unchecking shortcuts applies the theme without touching the receiver's movement or key assignments")
    open_settings();ax.click("Default shape","button")
    set_text("Default stroke hex","#94194b");choose("Stroke style","dashed")
    set_text("Opacity (%)","17","spinbutton");set_text("Connector width (px)","5","spinbutton")
    ax.click("Default shape","button")
    model=exact("Default shape preview","image","""
        const edge=this.querySelector('.preview-connector'),node=this.querySelector('g');
        return [node.querySelector('rect').getAttribute('stroke'),node.querySelector('rect').getAttribute('stroke-dasharray'),
        +node.getAttribute('opacity'),getComputedStyle(edge).stroke,getComputedStyle(edge).strokeDasharray,edge.parentElement===this,
        +getComputedStyle(edge).opacity,+edge.getAttribute('stroke-width')];
    """)
    assert model[:7]==["#94194b","8 5",.17,"rgb(27, 27, 31)","none",True,1],model
    assert abs(model[7]-5*min(156/180,70/80))<.001,model
    choose("Shape type","text");ax.click("Default shape","button")
    preview=exact("Default shape preview","image","return [this.querySelector('text').textContent,this.parentElement.querySelector('figcaption').textContent]")
    assert preview[0]=="Text" and "180 px wide · Auto height" in preview[1],preview
    assert exact("Height (px)","spinbutton","return this.value")=="80"
    shot("03-text-preview-auto-height")
    choose("Shape type","diamond")
    outline="const g=this.querySelector('g');return [g.querySelector('path')?.getAttribute('d')?.match(/C /g)?.length||0,g.querySelector('polygon')?.points.numberOfItems||0,+(g.querySelector('rect')?.getAttribute('rx')||0)];"
    assert exact("Default shape preview","image",outline)==[4,0,0]
    ax.click("Rounded corners","checkbox")
    assert exact("Default shape preview","image",outline)==[0,4,0]
    choose("Shape type","rectangle")
    assert exact("Default shape preview","image",outline)==[0,0,0]
    ax.click("Rounded corners","checkbox")
    rx=exact("Default shape preview","image",outline)
    assert rx[:2]==[0,0] and abs(rx[2]-20*min(156/180,70/80))<.001,rx
    ax.click("Done","button")
    passed("Shape preview matches the neutral connector, text auto height and native rounded-versus-sharp template geometry without changing saved dimensions")
    open_settings();ax.click("Selection magnifier","button")
    assert exact("Show selection magnifier","checkbox","return this.checked") is True
    set_text("Magnifier opacity (%)","67","spinbutton")
    set_text("Magnifier width (px)","330","spinbutton")
    set_text("Magnifier maximum width (px)","285","spinbutton")
    assert exact("Magnifier width (px)","spinbutton","return this.valueAsNumber")==285
    ax.click("Show selection magnifier","checkbox");ax.click("Done","button")
    ax=boot();open_settings();ax.click("Selection magnifier","button")
    assert exact("Show selection magnifier","checkbox","return this.checked") is False
    assert exact("Magnifier opacity (%)","spinbutton","return this.valueAsNumber")==67
    assert exact("Magnifier width (px)","spinbutton","return this.valueAsNumber")==285
    ax.click("Done","button")
    passed("Search finds the magnifier controls; visibility, opacity, and current width survive reload, and lowering the maximum clamps the saved width")
    open_settings();ax.click("Movement","button")
    get_reciprocal="return this.getRootNode().getElementById(this.getAttribute('aria-describedby')).textContent"
    assert exact("Scale up (%)","spinbutton","return this.valueAsNumber")==125
    assert exact("Scale up (%)","spinbutton",get_reciprocal).startswith("Scale down to 80%")
    px=exact("Resize increment (px)","spinbutton","return this.valueAsNumber")
    set_text("Scale up (%)","150.25","spinbutton")
    assert exact("Scale up (%)","spinbutton","return this.valueAsNumber")==150.25
    assert exact("Scale up (%)","spinbutton",get_reciprocal).replace(",",".").startswith("Scale down to about 66.56%")
    assert exact("Resize increment (px)","spinbutton","return this.valueAsNumber")==px
    ax.click("Done","button")
    passed("Scaling has a searchable fractional multiplier and readable reciprocal separate from fixed-pixel resizing")
    divider=ax.find("Resize explorer","separator")["backendDOMNodeId"]
    open_settings();page.set_viewport_size({"width":360,"height":660})
    ax.click("Default shape","button")
    # The real sidebar divider used to cross this button at 360px. A click
    # captured by the divider looked normal to AX, but never selected the
    # section and took keyboard focus out of the Settings dialog.
    compact_hit=exact("Default shape","button","""
        const sh=this.getRootNode(),g=sh.querySelector('.side-grip'),
              d=sh.querySelector('.split-grip'),r=this.getBoundingClientRect(),
              box=g.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
        return {hitButton:this.contains(sh.elementFromPoint(x,y)),focus:sh.activeElement?.id||'',
                gripInert:g.inert,splitGripInert:d.inert,buttonCenter:[x,y],
                explorerGrip:[box.left,box.top,box.right,box.bottom]};
    """)
    report["compactModalHitTest"]=compact_hit
    assert compact_hit["hitButton"] and compact_hit["focus"]=="exr-studio-shape",compact_hit
    assert compact_hit["gripInert"] and compact_hit["splitGripInert"],compact_hit
    assert "Resize explorer" not in ax.names(["separator"])
    compact=exact("Workspace settings","dialog","const b=this.querySelector('.studio-body'),c=this.getBoundingClientRect();return [b.clientWidth,b.scrollWidth,c.left,c.right]")
    assert compact[1]<=compact[0]+1 and 0<=compact[2]<compact[3]<=360,compact
    shot("04-default-shape-compact")
    page.emulate_media(reduced_motion="reduce")
    actual=exact("Rounded corners","checkbox","return [getComputedStyle(this,'::before').transitionDuration,this.labels.length]")
    assert actual[0]=="0s" and actual[1]>=1,actual
    page.keyboard.press("Control+f");assert exact("Search settings","searchbox","return this.getRootNode().activeElement===this") is True
    page.keyboard.insert_text("movement speed");ax.find("Movement speed (px/s)","spinbutton");shot("05-search-compact")
    page.keyboard.press("Escape");ax.click("Done","button")
    assert ax.find("Resize explorer","separator")["backendDOMNodeId"]==divider
    assert exact("Resize explorer","separator","return !this.inert") is True
    passed("The modal and its compact category controls stay above both workspace dividers, which return to the normal pointer and focus order when it closes")
    # The exact same browser dialog is reused, but it must behave like a
    # fresh opening and return focus to the toolbar after either close path.
    open_settings();live_card=ax.find("Workspace settings","dialog")["backendDOMNodeId"]
    ax.click("Import & export","button");ax.click("Include workspace preferences","checkbox")
    page.keyboard.press("Escape")
    eventually(lambda:"Workspace settings" not in ax.names(["dialog"]))
    assert exact("Settings","button","return this.getRootNode().activeElement===this") is True
    open_settings();assert ax.find("Workspace settings","dialog")["backendDOMNodeId"]==live_card
    assert exact("Search settings","searchbox","return [this.value,this.getRootNode().activeElement===this]")==["",True]
    assert exact("Include workspace preferences","checkbox","return this.checked") is True
    ax.click("Done","button")
    assert exact("Settings","button","return this.getRootNode().activeElement===this") is True
    passed("Settings reuses the same native dialog, resets transient state and restores toolbar focus on Escape and Done")
    report["studio"]={"desktopDialog":desktop,"compactGeometry":compact,"searchCases":len(cases)+2,"themeOnlyKeys":list(doc["sections"]),"nativeAccentBefore":classic,"nativeAccentThemed":themed,"opaqueShapePixelsChecked":len(swatches),"backdropOriginal":list(base),"backdropOverride":list(bg)}
    assert disk()==before_disk
    passed("360-pixel layout has no horizontal form overflow; labeled switches respect reduced motion and Ctrl+F focuses live settings search")
    missing=[name for name,result in report["studioCaptures"].items() if result["status"]!="captured"]
    assert not missing,f"Missing Studio screenshots after a bounded retry: {missing}"

if __name__=="__main__":workflow.main(sys.modules[__name__])
