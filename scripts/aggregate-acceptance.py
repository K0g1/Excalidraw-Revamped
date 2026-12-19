#!/usr/bin/env python3
"""Check test reports from independent GitHub VMs. Never equate a missing test with success."""
import argparse, json, re, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'/'acceptance'))
from tracks import COMMON,TRACKS,FIT_TRACKS,BASELINE_SHA256,PDF_TRACKS,PDF_BASELINE_SHA256,MAP_TRACKS,MAP_BASELINES,V04_TRACKS,V03_BASELINE_SHA256
COMPONENTS={'save_named_component','search_and_stamp_component','rename_component','import_standard_library','persistence_across_keyboard_controller_reinit','remove_component_with_confirmation'}
def v08_workflow_problems(runtime,version,digest):
    """Check the six installed journeys separately from the original headed map cases."""
    if not isinstance(runtime,dict):
        yield f'v{version}: missing or invalid installed workflow runtime'
        return
    seen=set()
    for name,minimum in (('Map',13),('Snap',3),('Images',9),('Lasso',20),('Paper',14),('Folders',22)):
        key=f'installedSynthetic{name}Workflow'
        row=runtime.get(key)
        if not isinstance(row,dict):
            yield f'{key}: missing or invalid receipt'
            continue
        if row.get('complete') is not True:yield f'{key}: incomplete'
        if row.get('installedVersion')!=version:yield f'{key}: installed version differs'
        if name=='Folders':
            # This runner receives the already unpacked extension, not a ZIP.
            if row.get('scope')!='installed extension':yield f'{key}: wrong scope'
        else:
            if row.get('mode')!='installed extension, synthetic host and OPFS':yield f'{key}: wrong mode'
            if row.get('version')!=version:yield f'{key}: manifest version differs'
            if row.get('sha256')!=digest:yield f'{key}: ZIP digest differs'
        passed=row.get('passed')
        if not isinstance(passed,list) or not all(isinstance(s,str) and s.strip() for s in passed):
            yield f'{key}: invalid check list'
        else:
            checks=frozenset(s.strip() for s in passed)
            if len(checks)<minimum or len(checks)!=len(passed):
                yield f'{key}: expected at least {minimum} distinct checks'
            if checks in seen:yield f'{key}: reused checks from another workflow'
            seen.add(checks)
        if name=='Map':
            for field in ('organizeClearance','wideCaptionBeforeRedo','wideCaptionAfterRedo','optimizeClearance'):
                gap=row.get(field)
                if type(gap) not in (int,float) or not 15<=gap<float('inf'):
                    yield f'{key}: {field} must be finite and at least 15'

def aggregate(root,commit,digest,version,selected=None):
    if not re.fullmatch(r'[0-9a-f]{40}',commit) or not re.fullmatch(r'[0-9a-f]{64}',digest):raise ValueError('invalid Git or ZIP identifier')
    if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',version):raise ValueError('invalid candidate version')
    all_tracks=[*TRACKS,'components',*FIT_TRACKS,*PDF_TRACKS,*MAP_TRACKS,*V04_TRACKS]
    chosen=all_tracks if selected is None else selected
    if not isinstance(chosen,list) or not chosen or len(set(chosen))!=len(chosen) or not all(t in all_tracks for t in chosen):
        raise ValueError('invalid selected track list')
    full=set(chosen)==set(all_tracks)
    results={};success=True
    for track in chosen:
        run=root/('acceptance-'+track+'-'+commit);problems=[]
        want=COMPONENTS if track=='components' else MAP_TRACKS[track] if track in MAP_TRACKS else PDF_TRACKS[track] if track in PDF_TRACKS else FIT_TRACKS[track] if track in FIT_TRACKS else V04_TRACKS[track] if track in V04_TRACKS else COMMON|TRACKS[track]
        cases={};data={}
        try:
            side=(run/'SHA256SUMS.txt').read_text().strip()
            if side!=f'{digest}  excalidraw-revamped-v{version}.zip':problems.append('VM checksum record missing or mismatched (version/digest)')
            data=json.loads((run/'observations.json').read_text());cases=data['cases']
            if (track in MAP_TRACKS or track in FIT_TRACKS or track in PDF_TRACKS or track in V04_TRACKS) and data.get('metadata',{}).get('version')!=version:
                problems.append('driver-reported candidate version differs')
            if not isinstance(cases,dict):raise ValueError('invalid check list')
            if track!='components' and data.get('metadata',{}).get('artifact_sha256')!=digest:problems.append('tested archive digest missing or mismatched')
            if track=='fit-upgrade' and data.get('metadata',{}).get('baseline_sha256')!=BASELINE_SHA256:problems.append('upgrade baseline differs from the published v0.1.0 archive')
            if track in PDF_TRACKS and data.get('metadata',{}).get('isolated_track')!=track:problems.append('PDF track identity differs from dedicated VM')
            if track=='pdf-upgrade' and data.get('metadata',{}).get('baseline_sha256')!=PDF_BASELINE_SHA256:problems.append('upgrade baseline differs from the internal v0.2.0 C7 archive')
            if track in V04_TRACKS and data.get("metadata",{}).get("isolated_track")!=track:problems.append("v0.4 track identity differs from dedicated VM")
            if track=="v04-upgrade" and data.get("metadata",{}).get("baseline_sha256")!=V03_BASELINE_SHA256:problems.append("upgrade baseline differs from the published v0.3.0 archive")
            if track in MAP_TRACKS:
                meta=data.get('metadata',{})
                if meta.get('track')!=('interaction' if track=='map-interaction' else 'upgrade'):problems.append('Map track identity differs from dedicated VM')
                if track=='map-interaction' and tuple(map(int,version.split('.'))) >= (0,8,0):
                    problems.extend(v08_workflow_problems(data.get('runtime'),version,digest))
                if track in MAP_BASELINES:
                    old_v,old_h=MAP_BASELINES[track]
                    if (meta.get('baseline'),meta.get('baseline_sha256'))!=(old_v,old_h):
                        problems.append(f'Map upgrade baseline differs from the pinned {old_v} archive')
            for n in sorted(want-set(cases)):problems.append('missing: '+n)
            for n,c in cases.items():
                if c.get('status')!='pass':problems.append(str(c.get('status','unknown'))+': '+n+' '+str(c.get('error',c.get('reason','')))[:200])
        except (OSError,KeyError,ValueError,TypeError,AttributeError) as e:
            problems.append('Incomplete or invalid VM receipt: '+type(e).__name__)
        results[track]={'expected':sorted(want),'observed':{k:v.get('status','missing') for k,v in cases.items() if isinstance(v,dict)} if isinstance(cases,dict) else {},'problems':problems}
        success=success and not problems
    return {'commit':commit,'archive_sha256':digest,'version':version,'scope':'Ten original installed Chromium tracks, one component track, three fit/upgrade/update tracks, three PDF capture/files/upgrade tracks, three original Organize/scale tracks, and four v0.4 workspace/canvas/presentation/upgrade tracks' if full else 'Focused proof only; unselected tracks were NOT run on this commit','full_matrix':full,'selected_tracks':chosen,'passed':success,'tracks':results}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('root',type=Path);p.add_argument('commit');p.add_argument('digest');p.add_argument('output',type=Path);p.add_argument('--version',required=True);p.add_argument('--selected',help='JSON list of intentionally selected tracks');a=p.parse_args()
    out=aggregate(a.root,a.commit,a.digest,a.version,json.loads(a.selected) if a.selected else None);a.output.write_text(json.dumps(out,indent=2)+'\n')
    for track,r in out['tracks'].items():print(track, 'pass' if not r['problems'] else '; '.join(r['problems']))
    sys.exit(0 if out['passed'] else 1)
