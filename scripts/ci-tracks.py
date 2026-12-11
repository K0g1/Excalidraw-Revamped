#!/usr/bin/env python3
"""Produce a fixed, validated native-browser matrix. Only proof/* is intentionally partial."""
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'/'acceptance'))
from tracks import TRACKS,FIT_TRACKS,PDF_TRACKS,MAP_TRACKS,V04_TRACKS
PREFERRED=['fit-geometry','v04-workspace','v04-canvas','v04-presentation','v04-upgrade','map-interaction','map-upgrade-v01','map-upgrade-v02','pdf-capture','pdf-files','pdf-upgrade','fit-upgrade','fit-updates','conflict','organize','workspaces','components','split','rich','permission','lifecycle','basic','tabs','performance']
def select(branch):
    if set(PREFERRED)!=set(TRACKS)|set(FIT_TRACKS)|set(PDF_TRACKS)|set(MAP_TRACKS)|set(V04_TRACKS)|{'components'}:raise ValueError('track inventory differs from matrix')
    if branch == 'proof/native-v05':
        return ['basic']  # The matrix job is disabled for this single-suite proof.
    if branch.startswith('proof/'):
        names=branch.removeprefix('proof/').split('+')
        if len(names)!=len(set(names)) or not all(n in PREFERRED for n in names):raise ValueError('unknown proof track')
        return names
    return PREFERRED.copy()
if __name__=='__main__':
    print('tracks='+json.dumps(select(sys.argv[1]),separators=(',',':')))
