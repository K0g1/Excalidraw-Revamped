#!/usr/bin/env python3
"""Installed release acceptance for Organize and proportional resize.
Only runs the native OS picker in a disposable hosted CI job on a private temp folder.
Uses real Chromium, live native Excalidraw, normal keyboard events and extension toolbar;
the native API is used to arrange selected IDs and read the synthetic scene, not execute commands.
ZIP readback, installed same-ID upgrades and native screenshots are separate from the pure oracle.
"""
import argparse, hashlib, importlib.util, json, math, os, re, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
HERE=Path(__file__).resolve().parent
def stack(at):
    sys.path.insert(0,str(at))
    s=importlib.util.spec_from_file_location('map_acceptance_support',at/'fit-upgrade.py')
    h=importlib.util.module_from_spec(s);s.loader.exec_module(h);return h
def drawing(h,p=''):
    g=h.blank();g['appState']['mapQAVersion']='retained-1';z=0;index={}
    def identifier(s):return p+s
    def skeleton():
        nonlocal z;z+=1
        return h.F.rectangle(z)
    def pair(k,xy,wh,label,font=18,kind='rectangle',**kw):
        id=identifier(k);x,y=xy;w,hg=wh
        a=skeleton();a.update(id=id,type=kind,x=x,y=y,width=w,height=hg,angle=0,backgroundColor='#def3ed',strokeColor='#29526a',boundElements=[{'type':'text','id':id+'-label'}],customData={'roundtrip':k});a.update(kw)
        l=skeleton();ww=min(w-12,len(label)*font*.55);l.update(id=id+'-label',type='text',x=x+(w-ww)*.5,y=y+(hg-font*1.25)*.5,width=ww,height=font*1.25,text=label,originalText=label,fontFamily=2,fontSize=font,lineHeight=1.25,textAlign='center',verticalAlign='middle',autoResize=True,containerId=id,angle=a['angle'],groupIds=a['groupIds'])
        index[k]=a;g['elements']+=[a,l]
    pair('hub',(100,110),(280,120),'Study plan',28)
    pair('leaf-a',(122,135),(215,109),'Recall',16)
    pair('leaf-b',(135,142),(205,106),'Compare',22)
    pair('leaf-c',(33,220),(190,104),'Test',18)
    pair('detail',(120,176),(185,104),'Examples',16)
    pair('other-a',(620,48),(240,104),'Other topic',20)
    # This positive selection case needs a valid boundary wire, facing away from A.
    pair('other-b',(940,70),(205,96),'Other related topic',15)
    pair('locked',(350,125),(165,83),'Fixed annotation',18,locked=True)
    pair('rotated',(-180,-95),(180,83),'Rotated entity',18,angle=.36)
    pair('grouped',(-195,206),(174,80),'Grouped entity',16,groupIds=[identifier('g')])
    pair('shape-only-example',(360,474),(210,106),'Resize me',20)
    pair('mix-small',(24,455),(170,96),'Small text',16)
    pair('mix-large',(190,475),(238,116),'Large',32)
    def link(i,j):
        a,b=index[i],index[j];d=skeleton();id=identifier('edge-'+i+'--'+j)
        x,y=a['x']+a['width'], a['y']+a['height']/2;xe,ye=b['x'],b['y']+b['height']/2
        d.update(id=id,type='arrow',x=x,y=y,width=abs(xe-x),height=abs(ye-y),angle=0,points=[[0,0],[xe-x,ye-y]],startArrowhead=None,endArrowhead='arrow',elbowed=False,lastCommittedPoint=None,startBinding={'elementId':a['id'],'focus':0,'gap':0,'fixedPoint':[1,.5],'mode':'orbit'},endBinding={'elementId':b['id'],'focus':0,'gap':0,'fixedPoint':[0,.5],'mode':'orbit'})
        for obj in (a,b):obj['boundElements'].append({'type':'arrow','id':id})
        g['elements'].append(d)
    for i,j in [('hub','leaf-a'),('hub','leaf-b'),('hub','leaf-c'),('leaf-b','detail'),('leaf-a','leaf-c'),('leaf-c','detail'),('other-a','other-b')]:link(i,j)
    return g
def geom(e):
    def val(k):
        v=e.get(k)
        return round(v,4) if isinstance(v,(float,int)) and not isinstance(v,bool) else v
    return {k:val(k) for k in ('id','type','x','y','width','height','angle','fontSize','text','originalText','fontFamily','containerId','groupIds','locked','points','startBinding','endBinding','boundElements','customData')}
def geometry(elements):return {e['id']:geom(e) for e in elements if not e.get('isDeleted')}
def get(elements):return {e['id']:e for e in elements if not e.get('isDeleted')}
def center(e):return (e['x']+.5*e['width'],e['y']+.5*e['height'])
def bound_targets(a):
    return (a.get('startBinding',{}).get('elementId'),a.get('endBinding',{}).get('elementId'))
def overlap(a,b):
    return min(a['x']+a['width'],b['x']+b['width'])-max(a['x'],b['x'])>.05 and min(a['y']+a['height'],b['y']+b['height'])-max(a['y'],b['y'])>.05
def eq(a,b,tol=.04):return abs(a-b)<=tol
def canonical(e):
    # Ignore native history metadata, measured wrapping, focus and renderer bookkeeping.
    return (e['id'],e['type'],*(round(e.get(k,0),3) for k in ('x','y','width','height','angle')),e.get('fontSize'),e.get('originalText'),e.get('fontFamily'),e.get('containerId'),e.get('groupIds'),e.get('locked'),e.get('customData'),bound_targets(e) if e['type']=='arrow' else None)
def native_semantics(h,a,b):
    # Native Undo may reorder a shape's reciprocal binding records as it rebuilds
    # them. Layer stacking is separate and must stay exactly unchanged. Sort only
    # that unordered member index; still compare all individual records, geometry,
    # points, end binding/arrowhead, source text, fonts, native stamps and group IDs.
    if [e['id'] for e in a]!=[e['id'] for e in b]:return False,{'drawOrderChanged':True}
    extra=('strokeWidth','strokeStyle','roughness','roundness','opacity','fillStyle','startArrowhead','endArrowhead','fileId','scale','crop','customData')
    for old,new in zip(a,b):
        if any(old.get(k)!=new.get(k) for k in extra):return False,{'changedStrictFields':(old['id'],[k for k in extra if old.get(k)!=new.get(k)])}
        for row in (old,new):
            refs=[ref['id'] for ref in (row.get('boundElements') or [])]
            if len(refs)!=len(set(refs)):return False,{'duplicatedReciprocalReference':row['id']}
    def norm(rows):
        return [dict(e,boundElements=sorted(e['boundElements'],key=lambda q:(q.get('id',''),q.get('type','')))) if isinstance(e.get('boundElements'),list) else dict(e) for e in rows]
    return h.native_equivalence(norm(a),norm(b))
def same_geom(a,b):
    return geometry(a)==geometry(b)
def active_ids(target,h):
    return set(target.evaluate('()=>Object.entries('+h.NATIVE+'.getAppState().selectedElementIds||{}).filter(e=>e[1]).map(e=>e[0])'))
def assert_identity(a,b,p):
    A,B=get(a),get(b);assert list(A)==list(B),'native stacking order or ID membership changed'
    for i,old in A.items():
        new=B[i]
        for prop in ('id','type','customData','containerId','originalText','fontFamily','endArrowhead','startArrowhead','strokeColor','strokeStyle','strokeWidth','roundness','roughness','groupIds','frameId','locked','angle'):
            if prop=='customData' and old['type']=='arrow':
                # The organizer stores one provenance signature on adjusted connectors;
                # every pre-existing user field remains byte-equivalent. Undo and file
                # round-trip tests still compare the complete customData including stamp.
                left=dict(old.get(prop) or {});right=dict(new.get(prop) or {});old_sig=left.pop('revampedMindMapRouteV1',None);sig=right.pop('revampedMindMapRouteV1',None)
                assert left==right,('user arrow metadata lost',i)
                assert sig==old_sig or isinstance(sig,str) and re.fullmatch(r'r1:[0-9a-f]{16}',sig),('unexpected provenance marker',i,sig)
                continue
            assert old.get(prop)==new.get(prop),('identity property',i,prop)
        if old.get('boundElements'):
            assert sorted((k['id'],k['type']) for k in old['boundElements'])==sorted((k['id'],k['type']) for k in new['boundElements']),('bound membership',i)
        if old['type']=='arrow':assert bound_targets(old)==bound_targets(new),('rewired',i)
def readback(h,target,doc):
    assert h.eventually(lambda:same_geom(h.stand(doc)['elements'],h.native_elements(target)),20),'file and native geometry diverged'
def baseline(h,target,pg):
    # Canonicalize legacy imported metrics through *native* history independently
    # of Revamped. Synthetic arbitrary edit/undo is never used to execute product command.
    target.evaluate("()=>{const a="+h.NATIVE+";a.updateScene({elements:a.getSceneElements().map(e=>e.locked?e:{...e,x:e.x+2,version:e.version+1,versionNonce:(e.versionNonce||0)+7}),captureUpdate:'IMMEDIATELY'});document.querySelector('.excalidraw').focus();}")
    pg.wait_for_timeout(200);pg.keyboard.press('Control+z');pg.wait_for_timeout(500)
    return h.native_elements(target)
def organize(h,drive,target,doc,p=''):
    pg,ax=drive.pg,drive.ax;gids=[p+i for i in ['hub','leaf-a','leaf-b','leaf-c','detail']]
    ids=gids+[e['id'] for e in h.native_elements(target) if e['type']=='arrow' and all(k in gids for k in bound_targets(e))]
    prev=baseline(h,target,pg);h.select_native(target,ids);drive.capture(('secondary' if p else 'primary')+'-map-before')
    ax.click('Organize mind map','button',20);old=get(prev)
    def done():
        cur=h.native_elements(target);a=get(cur)
        return cur if any((a[k]['x'],a[k]['y'])!=(old[k]['x'],old[k]['y']) for k in gids) else None
    out=h.eventually(done,22);A,B=get(prev),get(out);assert_identity(prev,out,p);assert active_ids(target,h)==set(ids),'selection changed'
    did=[]
    for k in gids:
        assert A[k+'-label']['fontSize']==B[k+'-label']['fontSize'],('Organize changed type size',k)
        assert h.F.optical_check(target,B[k],B[k+'-label'])
        if A[k]['width']!=B[k]['width'] or A[k]['height']!=B[k]['height']:did.append(k)
    assert len(did)>=3,('visible label fitting missing',did)
    assert not any(overlap(B[k],B[j]) for n,k in enumerate(gids) for j in gids[n+1:]),'organized boxes overlap'
    for k in ['other-a','other-b','locked','grouped','rotated','shape-only-example','mix-small','mix-large']:
        assert A[p+k]==B[p+k] and A[p+k+'-label']==B[p+k+'-label'],('changed unrelated object',k)
    readback(h,target,doc);disk0=doc.read_bytes();ax.click('Organize mind map','button');pg.wait_for_timeout(1600)
    assert h.native_elements(target)==out,'second click changed geometry/version/nonces';assert doc.read_bytes()==disk0,'idle repeat rewrote document'
    target.evaluate("()=>document.querySelector('.excalidraw').focus({preventScroll:true})");pg.keyboard.press('Control+z')
    h.eventually(lambda:all(canonical(get(h.native_elements(target))[k])==canonical(A[k]) for k in gids),12)
    undone=h.native_elements(target);eq_native,detail=h.native_equivalence(prev,undone);assert eq_native,('one undo did not restore entire baseline',detail)
    pg.keyboard.press('Control+Shift+z');h.eventually(lambda:all(canonical(get(h.native_elements(target))[k])==canonical(B[k]) for k in gids),12)
    redo=h.native_elements(target);assert h.native_equivalence(out,redo)[0],('redo differs',h.native_equivalence(out,redo)[1]);readback(h,target,doc)
    # Independently exercise a *proper* subset of a live connected component
    # with an unselected boundary arrow. Refitting only one native object
    # must not move its bound neighbor (the v0.3 behavior being replaced).
    pick=p+'other-b';before_local=h.native_elements(target);old_local=get(before_local)
    h.select_native(target,[pick]);ax.click('Organize mind map','button')
    local=h.eventually(lambda:cur if canonical(get(cur:=h.native_elements(target))[pick])!=canonical(old_local[pick]) else None,16)
    local_index=get(local);allowed={pick,pick+'-label',p+'edge-other-a--other-b'}
    for k in old_local:
        if k not in allowed:assert old_local[k]==local_index[k],('localized Organize touched unselected neighbor',k)
    assert active_ids(target,h)=={pick} and bound_targets(local_index[p+'edge-other-a--other-b'])==(p+'other-a',pick)
    readback(h,target,doc);ax.click('Organize mind map','button');pg.wait_for_timeout(800);assert h.native_elements(target)==local
    target.evaluate("()=>document.querySelector('.excalidraw').focus({preventScroll:true})");pg.keyboard.press('Control+z')
    h.eventually(lambda:h.native_equivalence(before_local,h.native_elements(target))[0],12);readback(h,target,doc)
    h.show_shapes(target,gids);pg.wait_for_timeout(200);drive.capture(('secondary' if p else 'primary')+'-map-organized-native')
    return {'explicitlySelectedShapesAndArrows':ids,'componentNodeCount':len(gids),'fitted':len(did),'zeroNodeOverlaps':True,'skippedUnrelated':8,'stableFileBytesOnRepeat':True,'oneNativeUndoAndRedo':True,'preservedSelection':True}
def resize(h,drive,target,doc,p=''):
    pg=drive.pg;ids=[p+'mix-small',p+'mix-large-label',p+'locked'];initial=h.native_elements(target)
    def press(keys,selection):
        h.select_native(target,selection);target.evaluate("()=>document.querySelector('.excalidraw').focus({preventScroll:true})");pg.keyboard.press(keys)
    press('Alt+e',ids);A=get(initial)
    scaled=h.eventually(lambda: (q if eq(get(q:=h.native_elements(target))[p+'mix-large-label']['fontSize'],A[p+'mix-large-label']['fontSize']*1.25) else None),12);B=get(scaled)
    assert_identity(initial,scaled,p);ratios={}
    for k in [p+'mix-small',p+'mix-large']:
        for t in ('width','height'):assert eq(B[k][t],A[k][t]*1.25),(k,t)
        assert math.dist(center(B[k]),center(A[k]))<.04
        ratios[k]=B[k+'-label']['fontSize']/A[k+'-label']['fontSize'];assert eq(ratios[k],1.25)
        assert h.F.optical_check(target,B[k],B[k+'-label'])
    assert B[p+'locked']==A[p+'locked'] and B[p+'locked-label']==A[p+'locked-label']
    press('Alt+c',ids);h.eventually(lambda:all(eq(get(h.native_elements(target))[k][t],A[k][t]) for k in ratios for t in ('width','height')),12)
    inverse=get(h.native_elements(target));assert all(eq(inverse[k+'-label']['fontSize'],A[k+'-label']['fontSize']) for k in ratios)
    k=p+'shape-only-example';C=get(h.native_elements(target))
    press('Alt+BracketRight',[k]);inc=h.eventually(lambda: (x if x[k]['width']>C[k]['width'] else None) if (x:=get(h.native_elements(target))) else None,10)
    assert eq(max(inc[k]['width'],inc[k]['height']),max(C[k]['width'],C[k]['height'])+20)
    assert eq(inc[k+'-label']['fontSize'],C[k+'-label']['fontSize'])
    press('Alt+BracketLeft',[k]);h.eventually(lambda:eq(get(h.native_elements(target))[k]['width'],C[k]['width']),12);readback(h,target,doc)
    return {'mixedFontActualRatios':ratios,'inverseReturnedOriginalSizes':True,'physicalBracketShapeOnlyStep':20,'lockedPairUnchanged':True,'sameFileReadback':True}
def open_routed(h,drive,folder):
    pg=drive.pg;doc=folder/'Routed map.excalidraw';h.opened(pg,drive.ax,folder,'Routed map')
    prev=h.native_elements(pg);h.select_native(pg,[]);drive.ax.click('Organize mind map','button');h.eventually(lambda:any(e.get('type')=='arrow' and len(e.get('points') or [])>=3 and (e.get('customData') or {}).get('revampedMindMapRouteV1') for e in h.native_elements(pg)),20)
    result=routed_scale(h,drive,pg,doc);h.opened(pg,drive.ax,folder,'Alpha');return result
def routed_scale(h,drive,target,doc):
    pg=drive.pg;initial=h.native_elements(target);nodes=get(initial);routes=[e for e in initial if e['type']=='arrow' and len(e.get('points') or [])>=3]
    assert routes,'Fixture has no newly routed multi-point arrow; shape resize compatibility was not tested.'
    labels={e.get('containerId'):e['id'] for e in initial if e['type']=='text' and e.get('containerId')};candidates={}
    for e in routes:
        for k in bound_targets(e):
            if k and k in nodes and not nodes[k].get('locked') and k in labels:candidates[k]=candidates.get(k,0)+1
    assert candidates,'No eligible multi-route node; test must not bypass this scenario'
    nid=max(candidates,key=lambda k:(len(nodes[k].get('boundElements') or []),candidates[k],nodes[labels[k]]['fontSize']));lid=labels[nid]
    h.select_native(target,[nid]);raw=h.native_elements(target);base=get(raw);h.show_shapes(target,[nid]+[e['id'] for e in routes if nid in bound_targets(e)][:1])
    pg.wait_for_timeout(190);drive.capture('native-routed-hub-before-scale')
    pg.keyboard.press('Alt+e')
    scaled=h.eventually(lambda:(v if eq(get(v:=h.native_elements(target))[lid]['fontSize'],base[lid]['fontSize']*1.25) else None),14)
    nxt=get(scaled);assert_identity(raw,scaled,'')
    assert math.dist(center(nxt[nid]),center(base[nid]))<.04 and all(eq(nxt[nid][k],base[nid][k]*1.25) for k in ('width','height'))
    assert h.F.optical_check(target,nxt[nid],nxt[lid])
    for old in routes:
        e=nxt[old['id']];assert bound_targets(e)==bound_targets(old) and e.get('endArrowhead')==old.get('endArrowhead')
        for endpoint,other in [('startBinding',0),('endBinding',-1)]:
            obj=nxt[e[endpoint]['elementId']];x,y=e['points'][other];x+=e['x'];y+=e['y']
            dx=max(obj['x']-x,0,x-obj['x']-obj['width']);dy=max(obj['y']-y,0,y-obj['y']-obj['height'])
            assert math.hypot(dx,dy)<=max(2,e[endpoint].get('gap',0)+2),('visibly detached after scale',old['id'],endpoint,dx,dy)
    assert all(nxt[k]==base[k] for k in base if k not in [nid,lid] and (base[k]['type']!='arrow' or nid not in bound_targets(base[k]))),'proportional resize touched an unrelated element'
    readback(h,target,doc);drive.capture('native-routed-hub-after-scale');pg.keyboard.press('Control+z')
    h.eventually(lambda:native_semantics(h,raw,h.native_elements(target))[0],12)
    pg.keyboard.press('Control+Shift+z');h.eventually(lambda:native_semantics(h,scaled,h.native_elements(target))[0],12)
    h.select_native(target,[nid]);pg.keyboard.press('Alt+c');h.eventually(lambda:eq(get(h.native_elements(target))[lid]['fontSize'],base[lid]['fontSize']),12)
    restored=get(h.native_elements(target));assert all(eq(restored[nid][k],base[nid][k]) for k in ('x','y','width','height'));readback(h,target,doc)
    return {'nodeWithPreviouslyOrganizedMultiPointEdge':nid,'multiPointEdgesBefore':len(routes),'mixedShapeTextRatio':1.25,'verifiedBindingTargetsAndVisibleEndpoints':True,'nativeUndoRedo':True,'inverseHotkeyAndDiskReadback':True}
def pane_snapshot(h,target,doc):
    # These are tiny generated files only. Detect even a rewrite of identical bytes.
    return {'live':h.native_elements(target),'raw':doc.read_bytes(),'mtimeNs':doc.stat().st_mtime_ns}
def ready_saved_pane(h,drive,target,doc,tab,phase,unedited_import=False):
    # Geometry alone permits an ABA race: proportional up/down returns to the
    # previous coordinates while autosave still owes a new version/nonce. Observe
    # the active pane's status, exact serialized native elements, and a quiet period
    # exceeding the 650ms debounce without forcing an artificial write or switch.
    quiet=.85
    evidence=drive.r.runtime.setdefault('paneIsolation',{}).setdefault('barriers',{})
    diagnostic=evidence.setdefault(phase,{'tab':tab,'minimumQuietMs':int(quiet*1000)})
    stable=[None,0.0]
    def probe():
        pg_status=drive.ax.nodes()
        active=any(n.get('role',{}).get('value')=='tab' and n.get('name',{}).get('value')==tab and
            any(q['name']=='selected' and q['value']['value'] is True for q in n.get('properties',[])) for n in pg_status)
        visible=[n.get('name',{}).get('value','') for n in pg_status if n.get('role',{}).get('value')=='button' and n.get('name',{}).get('value','').startswith('Save status: ')]
        snap=pane_snapshot(h,target,doc)
        disk_elements=json.loads(snap['raw']).get('elements',[]);full_match=disk_elements==snap['live']
        # A freshly opened untouched synthetic fixture is intentionally never
        # rewritten merely to normalize imported metadata (fractional IDs, etc.).
        expected_import_ids=set(get(disk_elements))==set(get(snap['live']))
        sig=(hashlib.sha256(snap['raw']).hexdigest(),snap['mtimeNs'])
        diagnostic.update({'activeTabConfirmed':active,'saveStatus':visible,'nativeElementJSONExactlyMatchesDisk':full_match,'expectedImportedIDs':expected_import_ids,'readOnlyImportBarrier':unedited_import,'sha256':sig[0],'mtimeNs':sig[1]})
        if not (active and 'Save status: Saved locally' in visible and (full_match or (unedited_import and expected_import_ids))):
            stable[:]=[None,0.0];return None
        now=time.monotonic()
        if stable[0]!=sig:stable[:]=[sig,now]
        diagnostic['observedQuietMs']=round(1000*(now-stable[1]))
        return snap if now-stable[1]>=quiet else None
    try:return h.eventually(probe,14)
    except Exception as ex:raise AssertionError(('did not observe full native save barrier',phase,diagnostic)) from ex
    finally:drive.r.flush()
def isolation_delta(h,doc,prior,after):
    a,b=prior['live'],after['live'];before=get(a);current=get(b)
    scalar=[]
    for eid,old in before.items():
        if eid not in current:continue
        new=current[eid]
        for key in sorted(old.keys()|new.keys()):
            if old.get(key)!=new.get(key) or (key in old)!=(key in new):
                def detail(vals):
                    if key not in vals:return '<missing>'
                    value=vals[key]
                    return value if isinstance(value,(int,float,bool)) or value is None else str(value)[:100]
                scalar.append((eid,key,detail(old),detail(new)))
    return {'exactNativeElements':a==b,'drawOrderUnchanged':list(before)==list(current),
        'missingIDs':sorted(before.keys()-current.keys()),'extraIDs':sorted(current.keys()-before.keys()),'changedScalarFields':scalar[:18],
        'disk':h.race_disk_delta({doc.name:prior['raw']},{doc.name:after['raw']})[doc.name],
        'diskMtimeNs':[prior['mtimeNs'],after['mtimeNs']]}
def reopen(h,drive,folder):
    pg,ax=drive.pg,drive.ax;ax.click('Split view','button')
    h.opened(pg,ax,folder,'Beta');h.opened(pg,ax,folder,'Routed map');doc=folder/'Routed map.excalidraw'
    # Scale followed by inverse may reroute; first get a canonical native Organize, then close/reopen.
    h.select_native(pg,[]);ax.click('Organize mind map','button');pg.wait_for_timeout(1500);readback(h,pg,doc)
    baseline=h.native_elements(pg);files=doc.read_bytes();lookup=get(baseline)
    routes=[e for e in baseline if e['type']=='arrow' and len(e.get('points') or [])>=3 and e.get('endArrowhead')=='arrow'];assert routes,'Missing routed arrowhead geometry'
    opt=max(routes,key=lambda e:len(e['points']));ax.click('Close Routed map','button');h.eventually(lambda:'Routed map' not in ax.names(['tab']),12)
    h.opened(pg,ax,folder,'Routed map')
    seen=h.native_elements(pg);assert_identity(baseline,seen,'');assert h.native_equivalence(baseline,seen)[0],('saved native path changed on reopen',h.native_equivalence(baseline,seen)[1]);assert doc.read_bytes()==files
    ids=[opt['id'],*bound_targets(opt)];h.show_shapes(pg,ids);pg.wait_for_timeout(220);drive.capture('reopened-native-arrowhead-and-bends')
    h.select_native(pg,[]);before=h.native_elements(pg);ax.click('Organize mind map','button');pg.wait_for_timeout(1600)
    assert h.native_elements(pg)==before and doc.read_bytes()==files,'reopening caused a second organize to alter the result'
    return {'physicalFileReopened':True,'tabClosedBeforePhysicalRead':True,'stackingOrderStable':True,'multiPointArrowID':opt['id'],'pointCount':len(opt['points']),'renderedNativeArrowheadCloseup':'reopened-native-arrowhead-and-bends.png','styleAndBindingsUnchanged':True,'repeatAfterReloadExact':True}
def stale(h,drive,folder,which):
    # Hold the real, successful native prepare Promise just before control goes back to
    # the command. Nothing about layout, state or output is faked. This isolates exactly
    # the scheduling interleaving and is explicitly labeled as timing instrumentation.
    pg,ax=drive.pg,drive.ax;h.opened(pg,ax,folder,'Beta');h.opened(pg,ax,folder,'Alpha');doc=folder/'Alpha.excalidraw';other=folder/'Beta.excalidraw'
    marker='shape-only-example';old=get(h.native_elements(pg))[marker]['strokeWidth']
    # A normal editable history mark allows one Undo to test whether cancellation secretly
    # pushed a new undo entry. This test-only style edit happens BEFORE the receipt baseline.
    increase=old+1
    pg.evaluate("(m=>{const a="+h.NATIVE+";a.updateScene({elements:a.getSceneElements().map(e=>e.id===m.id?{...e,strokeWidth:m.s,version:e.version+1,versionNonce:((e.versionNonce||0)+19)%2147483647}:e),captureUpdate:'IMMEDIATELY'});})",{'id':marker,'s':increase})
    h.eventually(lambda:get(h.stand(doc)['elements'])[marker]['strokeWidth']==increase,16)
    h.select_native(pg,['hub']);pg.wait_for_timeout(1400);ax.find('Save status: Saved locally','button',12);expected=h.native_elements(pg);src=doc.read_bytes();dst=other.read_bytes()
    pg.evaluate("""()=>{const desc=Object.getOwnPropertyDescriptor(globalThis,'RevEditorOrganize'),original=desc?.value;if(!original?.prepare)throw Error('Native organizer not loaded');
      let unlock;const gate=new Promise(r=>unlock=r);globalThis.__mapReceipt={seen:0,released:0,restore(){unlock();Object.defineProperty(globalThis,'RevEditorOrganize',desc);delete globalThis.__mapReceipt;},release:unlock};
      Object.defineProperty(globalThis,'RevEditorOrganize',{...desc,value:Object.freeze({...original,async prepare(...args){const result=await Reflect.apply(original.prepare,original,args);globalThis.__mapReceipt.seen++;await gate;globalThis.__mapReceipt.released++;return result;}})}); }""")
    try:
        ax.click('Organize mind map','button');h.eventually(lambda:pg.evaluate('()=>globalThis.__mapReceipt.seen')==1,15)
        assert pg.evaluate('()=>globalThis.__mapReceipt.released')==0 and h.native_elements(pg)==expected
        if which=='selection':
            h.select_native(pg,['other-a']);after_switch=h.native_elements(pg)
        else:
            ax.click('Beta','tab');h.eventually(lambda:'B-hub' in get(h.native_elements(pg)),12);after_switch=h.native_elements(pg)
        pg.evaluate('()=>globalThis.__mapReceipt.release()');h.eventually(lambda:pg.evaluate('()=>globalThis.__mapReceipt.released')==1,8);pg.wait_for_timeout(1600)
        assert h.native_elements(pg)==after_switch,'late Organize touched the replacement context'
        if doc.read_bytes()!=src or other.read_bytes()!=dst:
            # Some editor builds persist *view state* on ordinary focus/tab moves. Expose
            # paths, do not dismiss a physical-byte difference or call it a pass.
            delta=h.race_disk_delta({doc.name:src,other.name:dst},{doc.name:doc.read_bytes(),other.name:other.read_bytes()})
            raise AssertionError(('files changed during delayed Organize '+which,delta))
        if which=='selection':
            pg.evaluate("()=>document.querySelector('.excalidraw').focus()");pg.keyboard.press('Control+z');h.eventually(lambda:get(h.native_elements(pg))[marker]['strokeWidth']==old,10)
            h.eventually(lambda:get(h.stand(doc)['elements'])[marker]['strokeWidth']==old,14)
        else:
            h.opened(pg,ax,folder,'Alpha');assert h.native_equivalence(expected,h.native_elements(pg))[0]
        return {'timing':'deferred actual native prepare result in installed build, then resumed','race':which,'nativeResultWasReady':True,'noLateSceneWrite':True,'bothPhysicalFileDigestsUnchanged':True,'oneUndoRestoredPrecedingEdit':which=='selection'}
    finally:
        pg.evaluate('()=>globalThis.__mapReceipt?.restore()')

def installed_map_workflow(args, report, root, browser, ext):
    """Fresh Chromium profiles. The separate native folder tests still run."""
    digest=report.metadata['artifact_sha256']
    cases=(
        ('map', HERE/'v08-map-workflow.py',13),
        ('snap', HERE/'v08-keyboard-snap.py',3),
        ('images', HERE/'connected-images.py',9),
        ('lasso', HERE.parent/'lasso-browser.py',20),
        ('paper', HERE/'v08-canvas-paper.py',14),
        ('folders', HERE.parent/'workspace-folders-browser.py',22),
    )
    for name,script,minimum in cases:
        out=root/('synthetic-'+name)
        record='installedSynthetic'+name.title()+'Workflow'
        command=[sys.executable,str(script),'--installed','--browser',browser,'--out',str(out)]
        if name=='folders':
            # Use only the extension unpacked from the same checked ZIP.
            command+=['--extension',str(ext)]
        else:
            command+=['--zip',str(args.zip),'--digest',digest,'--version',args.version]
        try:
            subprocess.run(command,check=True,timeout=240)
        finally:
            receipt=out/('folder-ui.json' if name=='folders' else 'workflow.json')
            if receipt.exists():
                report.runtime[record]=json.loads(receipt.read_text())
            for png in out.glob('*.png'):
                (args.evidence/(name+'-workflow-'+png.name)).write_bytes(png.read_bytes())
            report.flush()
        details=report.runtime[record]
        assert details.get('complete') and details.get('installedVersion')==args.version,name
        assert len(details.get('passed',[]))>=minimum,name
        if name=='folders':
            assert details.get('scope')=='installed extension'
        else:
            assert details.get('sha256')==digest and details.get('mode','').startswith('installed extension')
        if name=='map':
            for key in ('organizeClearance','wideCaptionBeforeRedo','wideCaptionAfterRedo','optimizeClearance'):
                assert details.get(key,0)>=15,key


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--zip',type=Path,required=True);parser.add_argument('--version',required=True)
    parser.add_argument('--support',type=Path,default=HERE,help='test suite of the same candidate (defaults to adjacent acceptance helpers)')
    parser.add_argument('--evidence',type=Path,required=True);parser.add_argument('--browser',default=os.environ.get('EXR_BROWSER'))
    parser.add_argument('--track',choices=['interaction','upgrade'],default='interaction')
    parser.add_argument('--old-zip',type=Path);parser.add_argument('--old-version');parser.add_argument('--old-sha256')
    args=parser.parse_args();h=stack(args.support);args.evidence.mkdir(parents=True,exist_ok=True);report=h.Report(args.evidence)
    report.metadata.update(artifact_sha256=h.sha(args.zip),version=args.version,method='headed installed ZIP, live browser gestures, real synthetic workspace; no Mac/GPU claim',track=args.track)
    cases=(['installed','primary_organize','organize_then_scale_routed_node','primary_resize','secondary_organize','secondary_resize','panes_isolated','native_multipoint_reopen','cancel_inflight_selection','cancel_inflight_board'] if args.track=='interaction' else ['installed_baseline','legacy_remap_and_setting','same_id_real_chrome_upgrade','settings_files_and_command'])
    try:
        assert sys.flags.optimize==0 and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY'),'Native picker authorization is restricted to a disposable headed GitHub CI job'
        with tempfile.TemporaryDirectory(prefix='exr-independent-') as k,h.sync_playwright() as play:
            root=Path(k);folder=root/'boards';folder.mkdir();other=root/'other-boards';other.mkdir();ext=root/'unpacked'
            if args.track=='upgrade':
                assert args.old_zip and args.old_version in ('0.1.0','0.2.0') and re.fullmatch('[a-f0-9]{64}',args.old_sha256 or '') and h.sha(args.old_zip)==args.old_sha256
                if args.old_version=='0.1.0':assert args.old_sha256==h.OLD_SHA
                report.metadata.update(baseline=args.old_version,baseline_sha256=args.old_sha256)
            h.unpack(args.old_zip if args.track=='upgrade' else args.zip,ext,args.old_version if args.track=='upgrade' else args.version)
            if args.track=='interaction' and tuple(map(int,args.version.split('.'))) >= (0,8,0):
                installed_map_workflow(args,report,root,args.browser or play.chromium.executable_path,ext)
            for name,p in [('Alpha',''),('Beta','B-')]:h.render(folder/(name+'.excalidraw'),drawing(h,p))
            if args.track=='interaction':h.render(folder/'Routed map.excalidraw',json.loads((HERE/'map-routed-board.json').read_text()))
            else:
                for name in ['Group old','Group next']:h.render(folder/(name+'.excalidraw'),json.loads((HERE/'map-legacy-group.json').read_text()))
            h.render(other/'Other board.excalidraw',h.blank());(folder/'keep.txt').write_text('Synthetic control bytes.\n')
            opts={'headless':False,'ignore_default_args':['--disable-extensions'],'args':['--disable-dev-shm-usage','--no-first-run','--force-renderer-accessibility','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)],'viewport':{'width':1440,'height':940},'device_scale_factor':1,'locale':'en-US'}
            if args.browser:opts['executable_path']=args.browser
            else:opts['channel']='chromium'
            ct=play.chromium.launch_persistent_context(str(root/'profile'),**opts)
            try:
                pg=ct.pages[0];pg.set_default_timeout(10000);d=h.Installed(pg,folder,report);ax=d.ax;report.onfailure=lambda name:d.capture('failure-'+name)
                d.cases(cases[0],d.setup);h.opened(pg,ax,folder,'Alpha')
                if args.track=='interaction':
                    d.cases('primary_organize',lambda:organize(h,d,pg,folder/'Alpha.excalidraw'))
                    d.cases('organize_then_scale_routed_node',lambda:open_routed(h,d,folder))
                    d.cases('primary_resize',lambda:resize(h,d,pg,folder/'Alpha.excalidraw'))
                    alpha=folder/'Alpha.excalidraw';beta=folder/'Beta.excalidraw'
                    immediate_unsafely_timed=pane_snapshot(h,pg,alpha)
                    pre_split=ready_saved_pane(h,d,pg,alpha,'Alpha','alphaBeforeOpeningSplit')
                    report.runtime['paneIsolation']['afterPrimaryResizeBeforeAndAfterQuietBarrier']=isolation_delta(h,alpha,immediate_unsafely_timed,pre_split)
                    report.flush()
                    ax.click('Split view','button');ax.find('Open in other pane','dialog');ax.click('Beta','button',18)
                    def secondary_frame():
                        # Pump synchronous Playwright's event transport before reading
                        # its cached frame list (the new frame loads asynchronously).
                        pg.wait_for_timeout(60)
                        return next((f for f in pg.frames if (u:=urlsplit(f.url)).scheme=='chrome-extension' and u.hostname==d.extid and u.path=='/editor-pane.html'),None)
                    right=h.eventually(secondary_frame,22);h.await_native(right)
                    h.eventually(lambda:set(get(h.native_elements(right)))==set(get(h.stand(folder/'Beta.excalidraw')['elements'])),14)
                    right.locator('canvas.interactive').first.click(position={'x':115,'y':110},force=True)
                    ready_saved_pane(h,d,right,beta,'Beta','betaAfterOpeningSplit',unedited_import=True)
                    before_right=pane_snapshot(h,pg,alpha)
                    report.runtime['paneIsolation']['splitSetup']=isolation_delta(h,alpha,pre_split,before_right)
                    report.flush()
                    d.cases('secondary_organize',lambda:organize(h,d,right,beta,'B-'))
                    d.cases('secondary_resize',lambda:resize(h,d,right,beta,'B-'))
                    def isolate():
                        beta_done=ready_saved_pane(h,d,right,beta,'Beta','betaAfterSecondaryEdits')
                        alpha_done=pane_snapshot(h,pg,alpha)
                        info=report.runtime['paneIsolation']
                        info['duringSecondaryEdits']=delta=isolation_delta(h,alpha,before_right,alpha_done)
                        info['preservedUnknownAppState']={path.name:json.loads(snap['raw']).get('appState',{}).get('mapQAVersion') for path,snap in ((alpha,alpha_done),(beta,beta_done))}
                        report.flush()
                        split=info['splitSetup']
                        assert split['exactNativeElements'] and split['disk']['exact'],('opening Split changed settled primary native content or disk bytes',split['changedScalarFields'][:3],split['disk'])
                        assert delta['exactNativeElements'],('right-side edit changed left native scene/order',delta['changedScalarFields'][:4],delta['missingIDs'],delta['extraIDs'])
                        assert delta['disk']['exact'] and before_right['mtimeNs']==alpha_done['mtimeNs'],('right-side edit caused unrelated physical primary write',delta['disk'],delta['diskMtimeNs'])
                        assert all(v=='retained-1' for v in info['preservedUnknownAppState'].values()),('unknown appState fields lost',info['preservedUnknownAppState'])
                        return {'primaryUnchangedDuringOpeningSplit':True,'primaryUnchangedDuringSecondaryEdits':True,'leftFileRawDigestAndMtimeExact':True,'unknownSceneFieldPreserved':True}
                    d.cases('panes_isolated',isolate)
                    d.cases('native_multipoint_reopen',lambda:reopen(h,d,folder))
                    d.cases('cancel_inflight_selection',lambda:stale(h,d,folder,'selection'))
                    d.cases('cancel_inflight_board',lambda:stale(h,d,folder,'board'))
                else:upgrade(h,d,args,root,ext,folder)
            finally:ct.close()
        assert all(report.cases.get(k,{}).get('status')=='pass' for k in cases),report.cases
    except Exception as e:
        report.metadata['error']=str(e).split('Call log:')[0][:900];report.blocked(cases,'Missing prerequisite or earlier test failed; not measured');print(report.metadata['error'],file=sys.stderr);return 1
    report.flush();return 0
def candidate_selection(h,d,folder,name,key):
    # Tab selection and matching native IDs can precede the end of a
    # restore. The native API can set selection even while the editor is
    # inert, but a real keyboard user cannot focus it then.
    pg,ax=d.pg,d.ax
    proof=d.r.runtime.setdefault('upgradeInput',{}).setdefault(name,{})
    def ready(phase):
        bar=ax.find('Open whiteboards','tablist',1)
        busy=any(p.get('name')=='busy' and p['value'].get('value') for p in bar.get('properties',[]))
        selected=None
        if phase!='beforeOpen':
            tab=ax.find(name,'tab',1)
            selected=any(p.get('name')=='selected' and p['value'].get('value') is True for p in tab.get('properties',[]))
        status=pg.evaluate("""()=>{const el=document.querySelector('.excalidraw');
            return {focused:document.hasFocus(),canvas:!!el&&el===document.activeElement,
                    inert:!el||!!el.closest('[inert]')};}""")
        status.update(busy=busy,selectedTab=selected)
        if phase=='beforeKey':
            status['exactSelection']=active_ids(pg,h)=={key}
        proof[phase]=status
        return (status['focused'] and not busy and not status['inert'] and selected is not False
                and (phase!='beforeKey' or (status['canvas'] and status['exactSelection'])))
    try:
        h.eventually(lambda:ready('beforeOpen'),12)
        h.opened(pg,ax,folder,name)
        h.eventually(lambda:ready('afterOpen'),12)
        h.select_native(pg,[key])
        assert ready('beforeKey')
    except Exception as e:
        raise AssertionError(('Upgrade keyboard target not ready',name,proof)) from e
    finally:
        d.r.flush()

def upgrade(h,d,args,root,ext,folder):
    pg,ax=d.pg,d.ax;ctx=pg.context;state={}
    def group_hotkey(name):
        if name=='Group next':
            candidate_selection(h,d,folder,name,'shape')
        else:
            h.opened(pg,ax,folder,name);h.select_native(pg,['shape'])
        before=h.native_elements(pg);orig=get(before)
        pg.keyboard.press('Alt+Shift+U')
        after=h.eventually(lambda:(rows if get(rows:=h.native_elements(pg))['shape']['width']>orig['shape']['width'] else None),12);rebuilt=get(after)
        moved=[k for k in orig if any(abs(orig[k][dim]-rebuilt[k][dim])>.02 for dim in ('x','y','width','height'))]
        assert set(moved)=={'shape','label','plain','photo','line','free'},('legacy group lost members',name,moved)
        assert all(orig[k]==rebuilt[k] for k in ('locked','other')) and all(rebuilt[k]['fontSize']>orig[k]['fontSize'] for k in ('label','plain'))
        assert list(orig)==list(rebuilt)
        readback(h,pg,folder/(name+'.excalidraw'));d.capture(name.lower().replace(' ','-')+'-native');return before,after,moved
    def seed():
        ax.click('Keyboard shortcuts','button');ax.click('Find a command',['textbox','searchbox']);pg.keyboard.type('Enlarge the selection')
        ax.click('Remap Enlarge the selection','button');pg.keyboard.press('Alt+Shift+U');ax.click('Done','button')
        ax.click('Settings','button');ax.click('Animate navigation','checkbox');ax.click('Done','button')
        def confirmed():
            v=h.snapshot_legacy(h.get_keeper(pg))
            return v if v['keyboard']['overrides'].get('grow')=='Alt+Shift+U' and v['keyboard']['settings'].get('animations') is False else None
        state['old']=h.eventually(confirmed,12)
        state['groupBefore'],state['groupAfter'],moved=group_hotkey('Group old')
        h.opened(pg,ax,folder,'Alpha');pg.wait_for_timeout(1700);state['bytes']=h.files(folder)
        return {'oldShapeOnlyCustomBinding':'Alt+Shift+U','oldAnimationSetting':False,'ordinaryUI':True,'actualOldMixedGroupChanged':moved}
    d.cases('legacy_remap_and_setting',seed)
    def swap():
        mg=ctx.new_page();mg.goto('chrome://extensions');mg.bring_to_front();toggle=mg.locator('#devMode');toggle.wait_for(state='visible')
        if toggle.get_attribute('aria-pressed')!='true' and toggle.get_attribute('aria-checked')!='true' and not toggle.evaluate('x=>!!x.checked'):toggle.click()
        card=mg.locator('extensions-item#'+d.extid);version=card.locator('#version');assert version.inner_text().strip()==args.old_version
        assert card.locator('#name').inner_text().strip()=='Excalidraw Revamped' and ext.name=='unpacked' and root.name.startswith('exr-independent-') and not ext.is_symlink()
        fresh=root/'checked-next';h.unpack(args.zip,fresh,args.version);ext.rename(root/'legacy-code');fresh.rename(ext)
        card.locator('#dev-reload-button').click();h.eventually(lambda:version.inner_text().strip()==args.version and card.get_attribute('id')==d.extid,15)
        mg.close();pg.bring_to_front();pg.reload(wait_until='domcontentloaded');h.await_native(pg);pg.locator('#exr-shell').wait_for(state='attached',timeout=18000)
        return {'from':args.old_version,'to':args.version,'sameRunningProfile':True,'ChromeReportedID':d.extid,'usedVisibleChromeDeveloperReload':True}
    d.cases('same_id_real_chrome_upgrade',swap)
    def result():
        keeper=next((p for p in ctx.pages if urlsplit(p.url).hostname==d.extid and p.url.endswith('#companion')),None)
        created=keeper is None
        if created:
            keeper=ctx.new_page();keeper.goto('chrome-extension://'+d.extid+'/workspace-picker.html#companion')
        try:actual=h.snapshot_legacy(keeper)
        finally:
            if created:keeper.close()
        old=state['old'];assert old['active']==actual['active'] and old['workspace']==actual['workspace']
        for k,v in old['keyboard']['overrides'].items():assert actual['keyboard']['overrides'].get(k)==v
        for k,v in old['keyboard']['settings'].items():assert actual['keyboard']['settings'].get(k)==v
        assert h.files(folder)==state['bytes'],'pre-existing physical bytes changed at upgrade'
        pg.bring_to_front();h.await_native(pg)
        # If this browser requires renewed read/write consent for the *retained* handle,
        # use the same narrow synthetic-only, rendered GTK confirmation path as fit-upgrade.
        # Never choose a new directory or use a permission override.
        if 'Save status: Reconnect folder' in ax.names(['button']):
            ax.click('Workspace folders','button');ax.click('Reconnect folder',['menuitem','button'])
            def reconnect_tab():
                # context.pages is cached by sync Playwright; pump its event loop so
                # a new Chrome tab can be observed. No fake grant or picker substitution.
                pg.wait_for_timeout(60);return next((t for t in pg.context.pages if urlsplit(t.url).hostname==d.extid and 'workspace-picker.html' in t.url and not t.url.endswith('#companion')),None)
            try:q=h.eventually(reconnect_tab,15)
            except Exception as exc:raise AssertionError('Reconnect: no verified workspace picker tab observed after menu click') from exc
            q.bring_to_front()
            q.locator('#title').filter(has_text=re.compile(r'^Reconnect your workspace$')).wait_for(state='visible',timeout=14000)
            q.locator('#description').filter(has_text=re.compile(r'^Allow this extension to read and write boards in “boards”\.$')).wait_for(state='visible',timeout=14000)
            q.get_by_role('button',name='Reconnect folder',exact=True).click(timeout=14000);approved=[False]
            def permitted():
                pg.wait_for_timeout(90)
                if any('Alpha' in v for v in ax.names(['treeitem'])):return True
                if not approved[0]:
                    for script,options in [('native_file_consent.py',[folder.name,'--decision','Allow']),('fit-upgrade-restore-consent.py',[])]:
                        proc=subprocess.run(['/usr/bin/python3',str(args.support/script),*options],capture_output=True,text=True,timeout=10)
                        if proc.returncode==0:approved[0]=True;break
                return False
            h.eventually(permitted,40);pg.bring_to_front()
        k='shape-only-example';candidate_selection(h,d,folder,'Alpha',k)
        base=get(h.native_elements(pg));test_doc=folder/'Alpha.excalidraw';pg.keyboard.press('Alt+Shift+U')
        after=h.eventually(lambda:(b if b[k]['width']>base[k]['width'] else None) if (b:=get(h.native_elements(pg))) else None,12)
        assert eq(after[k+'-label']['fontSize'],base[k+'-label']['fontSize']),'old grow remap incorrectly resized text'
        h.select_native(pg,[k]);before=h.native_elements(pg);pg.keyboard.press('Alt+e');pg.wait_for_timeout(600)
        assert same_geom(before,h.native_elements(pg)),'old explicitly freed E silently reclaimed'
        readback(h,pg,test_doc)
        prior,aftergroup,moved=group_hotkey('Group next')
        before_eq=h.native_equivalence(state['groupBefore'],prior);after_eq=h.native_equivalence(state['groupAfter'],aftergroup)
        assert before_eq[0] and after_eq[0] and [e['id'] for e in state['groupBefore']]==[e['id'] for e in prior],('changed old mixed group behavior',before_eq,after_eq)
        check=h.files(folder);assert all(check[k]==v for k,v in state['bytes'].items() if k not in ('Alpha.excalidraw','Group next.excalidraw')),'unrelated file changed after hotkey'
        return {'mixedCommonCenterGeometryVsActualOldVersion':after_eq[1],'mixedGroupChanged':moved,'retainedFileDigests':len(state['bytes']),'oldShapeCommandRanWithoutFontChange':True,'explicitlyFreedEStillFree':True,'oldPreferenceAndMappingsPreserved':True}
    d.cases('settings_files_and_command',result)
if __name__=='__main__':sys.exit(main())

