#!/usr/bin/python3
"""Recognize only Chromium 141's Restore File Access bubble for our two CI fixtures.
This is a visible one-visit click, not a permission override. Never persisted, never user data.
"""
import argparse,io,os,re,sys
from pathlib import Path
from PIL import Image
from native_file_consent import command,norm,words


def bounds(row):
    return (min(a[1] for a in row),min(a[2] for a in row),max(a[1]+a[3] for a in row),max(a[2]+a[4] for a in row))


def locate(im):
    if im.width<640 or im.height<440:return None
    # Limit recognition to the browser chrome permission bubble. The page behind is
    # not allowed to contribute missing labels, target directories or approval wording.
    scale=2
    zone=im.crop((0,0,min(im.width,880),min(im.height,600))).resize((min(im.width,880)*scale,min(im.height,600)*scale))
    rows=words(zone)
    def clean(row):return norm(' '.join(v[0] for v in row))
    titles=[r for r in rows if clean(r)=='excalidrawrevampedwantsto']
    if len(titles)!=1:return None
    tx,ty,te,tb=bounds(titles[0])
    if not (32*scale<ty<205*scale):return None
    local=[r for r in rows if tb<bounds(r)[1] and tx-22*scale<=bounds(r)[0]<tx+386*scale and bounds(r)[2]<tx+400*scale]
    line=lambda exact:[r for r in local if clean(r)==exact]
    try:
        one,always,deny=(line(n)[0] for n in ('allowthistime','allowoneveryvisit','dontallow'))
        if any(len(line(n))!=1 for n in ('allowthistime','allowoneveryvisit','dontallow')):return None
    except IndexError:return None
    ox,oy,oe,ob=bounds(one);ax,ay,ae,ab=bounds(always);dx,dy,de,db=bounds(deny)
    if not (ty<oy<ay<dy<ty+500*scale and 10*scale<ay-oy<75*scale and 10*scale<dy-ay<75*scale and abs((ox+oe)-(ax+ae))<25*scale and abs((ax+ae)-(dx+de))<25*scale):return None
    data=sorted((r for r in local if tb<bounds(r)[1]<oy),key=lambda r:(bounds(r)[1],bounds(r)[0]))
    # Folder icons can be recognized as separate punctuation but never permit any
    # unknown letters or a third/different name. All Chrome text is observed afresh.
    body=''.join(clean(r) for r in data)
    expected='viewandeditfilesfromthelasttimeyouvisitedthissite'
    if not body.startswith(expected):return None
    dirs=body[len(expected):]
    if dirs not in ('boards','boardsotherboards','otherboardsboards'):return None
    return (int((ox+oe)/(2*scale)),int((oy+ob)/(2*scale)))


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--verify-image',type=Path);a=parser.parse_args()
    if a.verify_image:
        pos=locate(Image.open(a.verify_image));print(pos if pos else 'not matched');return 0 if pos else 1
    if os.environ.get('GITHUB_ACTIONS')!='true' or not os.environ.get('DISPLAY'):return 3
    wid=command(['xdotool','getactivewindow']).decode().strip()
    if not wid.isdigit():return 3
    title=command(['xdotool','getwindowname',wid]).decode().strip()
    if not re.fullmatch(r'Choose a workspace · Excalidraw Revamped - (?:Chromium|Google Chrome(?: for Testing)?)',title):return 2
    if not re.search(r'chromium|chrome',command(['xprop','-id',wid,'WM_CLASS']).decode(),re.I):return 2
    im=Image.open(io.BytesIO(command(['import','-window','root','png:-'])));pos=locate(im)
    if not pos:print('Restore title, exact folder list and three decisions did not all match.');return 2
    if command(['xdotool','getactivewindow']).decode().strip()!=wid:return 2
    command(['xdotool','mousemove',str(pos[0]),str(pos[1])])
    p=dict(x.split('=',1) for x in command(['xdotool','getmouselocation','--shell']).decode().splitlines() if '=' in x)
    if (int(p.get('X',-1)),int(p.get('Y',-1)))!=pos or command(['xdotool','getactivewindow']).decode().strip()!=wid:return 2
    command(['xdotool','click','1']);print('Visually verified restore prompt and known synthetic folders; selected Allow this time, never Allow on every visit.');return 0
if __name__=='__main__':
    try:sys.exit(main())
    except Exception as e:print('Restore test driver did not act:',type(e).__name__);sys.exit(3)
