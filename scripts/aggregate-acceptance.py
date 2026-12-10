#!/usr/bin/env python3
"""Check test reports from independent GitHub VMs. Never equate a missing test with success."""
import argparse, json, re, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'/'acceptance'))
from tracks import COMMON,TRACKS
COMPONENTS={'save_named_component','search_and_stamp_component','rename_component','import_standard_library','persistence_across_keyboard_controller_reinit','remove_component_with_confirmation'}
def aggregate(root,commit,digest):
    if not re.fullmatch(r'[0-9a-f]{40}',commit) or not re.fullmatch(r'[0-9a-f]{64}',digest):raise ValueError('invalid Git or ZIP identifier')
    results={};success=True
    for track in [*TRACKS,'components']:
        run=root/('acceptance-'+track+'-'+commit);problems=[]
        want=COMPONENTS if track=='components' else COMMON|TRACKS[track]
        cases={};data={}
        try:
            side=(run/'SHA256SUMS.txt').read_text().strip()
            if not re.fullmatch(digest+r'  excalidraw-revamped-v[0-9]+\.[0-9]+\.[0-9]+\.zip',side):problems.append('VM checksum record missing or mismatched')
            data=json.loads((run/'observations.json').read_text());cases=data['cases']
            if not isinstance(cases,dict):raise ValueError('invalid check list')
            if track!='components' and data.get('metadata',{}).get('artifact_sha256')!=digest:problems.append('tested archive digest missing or mismatched')
            for n in sorted(want-set(cases)):problems.append('missing: '+n)
            for n,c in cases.items():
                if c.get('status')!='pass':problems.append(str(c.get('status','unknown'))+': '+n+' '+str(c.get('error',c.get('reason','')))[:200])
        except (OSError,KeyError,ValueError,TypeError,AttributeError) as e:
            problems.append('Incomplete or invalid VM receipt: '+type(e).__name__)
        results[track]={'expected':sorted(want),'observed':{k:v.get('status','missing') for k,v in cases.items() if isinstance(v,dict)} if isinstance(cases,dict) else {},'problems':problems}
        success=success and not problems
    return {'commit':commit,'archive_sha256':digest,'scope':'Ten isolated installed Chrome VMs plus one separate focused component VM','passed':success,'tracks':results}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('root',type=Path);p.add_argument('commit');p.add_argument('digest');p.add_argument('output',type=Path);a=p.parse_args()
    out=aggregate(a.root,a.commit,a.digest);a.output.write_text(json.dumps(out,indent=2)+'\n')
    for track,r in out['tracks'].items():print(track, 'pass' if not r['problems'] else '; '.join(r['problems']))
    sys.exit(0 if out['passed'] else 1)
