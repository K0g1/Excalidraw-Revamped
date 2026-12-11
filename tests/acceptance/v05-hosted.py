#!/usr/bin/env python3
"""Independent, exact-ZIP v0.5 browser acceptance. Runs only disposable local fixtures.

EXR_ZIP, EXR_BROWSER, EXR_VERSION, EXR_DIGEST and RUNNER_TEMP are required.
If DISPLAY is set, runs headed; otherwise uses the full Chromium binary headless.
Writes standardized receipts even if a prerequisite or browser assertion fails.
"""
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE=Path(__file__).resolve().parent
ALI={'beta returns to its own native pan and zoom':'camera_beta_restore','alpha returns to its own native pan and zoom':'camera_alpha_restore','first-visit board does not borrow previously viewed board camera':'camera_fresh_board','rapid tab clicks leave last chosen drawing and its viewport attached':'camera_rapid_last_intent','ordinary reload restores last pan and zoom':'camera_reload','rename of active board keeps the current canvas view':'camera_rename_in_place','returning to renamed board restores its pre-rename camera':'camera_rename_restore','view-only gestures do not rewrite drawing files':'camera_file_bytes','camera scenario setup':'camera_full_scenario','row highlight light':'simple_highlight_light','row highlight dark':'simple_highlight_dark','row highlight narrow':'simple_highlight_narrow','row highlight reduced':'simple_highlight_reduced','tab switch timing sample':'cloud_frame_observation','split view secondary remembers its own camera':'camera_split_secondary_isolation','locked item cannot be nudged':'locked_nudge_invariant','keyboard focus follows native edits and clears on deletion':'keyboard_focus_geometry_and_delete'}
EXPECTED=set(json.loads((HERE/'v05-contract.json').read_text())['v05-browser'])
if EXPECTED!={'installed_manifest_identity',*ALI.values()} or len(ALI)!=len(set(ALI.values())):
    raise RuntimeError('Scenario labels and v05-contract.json disagree')

def compact(message):
    # Traces and temporary machine paths are not needed for public test receipts.
    return re.sub(r'/(?:home|Users|workspace|tmp|__w)/[^\s\'\"]+','[runner-path]',str(message).split('Call log:')[0])[:520]

def write(out, metadata, cases):
    (out/'observations.json').write_text(json.dumps({'metadata':metadata,'cases':cases},indent=2,sort_keys=True)+'\n')

def merge(data, version):
    cases={};attrs=data.get('actualInstall',{})
    if re.fullmatch('[a-p]{32}',attrs.get('id','')) and attrs.get('version')==version==data['version'] and data.get('scope','').startswith('installed manifest, worker and RPC'):
        cases['installed_manifest_identity']={'status':'pass','evidence':{'chromeRuntimeId':attrs['id'],'manifestVersion':version,'runnerScope':'Actual manifest/worker/private RPC; a disposable origin-private workspace. No native picker in this specific track.'}}
    else:cases['installed_manifest_identity']={'status':'fail','error':'Installed Chrome runtime identity or candidate manifest version did not match.'}
    for row in data.get('cases',[]):
        label=row.get('case','')
        if label not in ALI:raise ValueError('Unexpected scenario label: '+compact(label))
        key=ALI[label]
        if key in cases:raise ValueError('Duplicate scenario: '+key)
        if row.get('status')=='pass' and 'evidence' in row:cases[key]={'status':'pass','evidence':row['evidence']}
        else:cases[key]={'status':'fail','error':compact(row.get('error','Scenario did not pass'))}
    return cases

def main():
    out=Path(os.environ['RUNNER_TEMP']).resolve()/'revamped-evidence';out.mkdir(parents=True,exist_ok=True)
    meta={'isolated_track':'v05-browser'};cases={};rc=None
    try:
        if not __debug__:raise RuntimeError('Do not disable test assertions')
        p=Path(os.environ['EXR_ZIP']).resolve();v=os.environ['EXR_VERSION'];d=os.environ['EXR_DIGEST'];b=os.environ['EXR_BROWSER']
        if not re.fullmatch(r'\d+\.\d+\.\d+',v) or p.name!=f'excalidraw-revamped-v{v}.zip' or not re.fullmatch(r'[0-9a-f]{64}',d):raise ValueError('Bad archive identity')
        with p.open('rb') as f:actual=hashlib.file_digest(f,'sha256').hexdigest()
        if actual!=d:raise ValueError('Downloaded archive differs from the independently built checksum')
        meta.update(version=v,artifact_sha256=actual);(out/'SHA256SUMS.txt').write_text(f'{actual}  {p.name}\n')
        if not Path(b).is_file():raise ValueError('Full Chromium executable missing')
        sys.path.insert(0,str(HERE));spec=importlib.util.spec_from_file_location('v05_immutable_archive',HERE/'fit-upgrade.py');fit=importlib.util.module_from_spec(spec);spec.loader.exec_module(fit)
        with tempfile.TemporaryDirectory(prefix='v05-immutable-',dir=out.parent) as temp:
            td=Path(temp);ext=td/'candidate';fit.unpack(p,ext,v);art=td/'session';art.mkdir()
            cmd=[sys.executable,str(HERE/'v05-independent.py'),'--repo',str(HERE.parents[1]),'--extension',str(ext),'--browser',b,'--out',str(art),'--installed','--build-kind','candidate']
            if os.environ.get('DISPLAY'):cmd.append('--headed')
            proc=subprocess.run(cmd,timeout=275);rc=proc.returncode
            proof=json.loads((art/'proof.json').read_text());cases=merge(proof,v)
            meta.update(browser=proof.get('browser'),scope=proof.get('scope'),trusted_rapid_clicks=proof.get('rapidTrustedTargets',[]),reported_page_errors=[compact(s) for s in proof.get('errors',[])])
            for filename in ('explorer-light.png','explorer-dark.png','explorer-narrow.png','explorer-reduced.png'):
                if (art/filename).is_file():shutil.copyfile(art/filename,out/filename)
            if rc:meta['error']='One or more browser assertions or prerequisites failed.'
    except Exception as e:meta['error']=compact(e)
    for missing in sorted(EXPECTED-cases.keys()):cases[missing]={'status':'blocked','reason':'No independent installed-browser observation for this case.'}
    write(out,meta,cases);passed=not meta.get('error') and rc==0 and set(cases)==EXPECTED and all(c.get('status')=='pass' for c in cases.values())
    print('Independent installed browser: '+str(sum(c.get('status')=='pass' for c in cases.values()))+'/'+str(len(EXPECTED)),flush=True);return 0 if passed else 1

if __name__=='__main__':sys.exit(main())
