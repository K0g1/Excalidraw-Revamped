#!/usr/bin/python3
"""Click only Chrome's visible File System Access decision for our synthetic folder.

There is no OS/Chrome permission override. Text and button bounds must match
the *current screenshot*, or nothing is clicked. Not part of the extension.
"""
import argparse,csv,io,os,re,subprocess,sys
from pathlib import Path
from PIL import Image,ImageOps

def command(args,data=None,timeout=4):
    return subprocess.run(args,input=data,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=timeout,check=True).stdout

def words(im):
    b=io.BytesIO();im.save(b,format='PNG');text=command(['tesseract','stdin','stdout','--psm','11','tsv'],b.getvalue()).decode()
    lines={}
    for row in csv.DictReader(io.StringIO(text),delimiter='\t'):
        if row['level']!='5' or not row['text'].strip() or float(row['conf'])<48:continue
        k=row['block_num'],row['par_num'],row['line_num'];lines.setdefault(k,[]).append((row['text'].strip(),*(int(row[t]) for t in ('left','top','width','height'))))
    return list(lines.values())

def norm(s):return re.sub('[^a-z]','',s.casefold())
def read_control(im):
    img=im.convert('L').point(lambda p:0 if p>120 else 255).resize((im.width*4,im.height*4))
    # Add white padding; keep the button glyphs, not its colored surround.
    img=ImageOps.expand(img,border=14,fill=255);b=io.BytesIO();img.save(b,format='PNG')
    return norm(command(['tesseract','stdin','stdout','--psm','7'],b.getvalue()).decode())

def locate(im,folder,which):
    assert folder in ('boards','other-boards') and which in ('Allow','Deny')
    im=im.convert('RGB');w,h=im.size
    if w<640 or h<400:return None
    rows=[r for r in words(im) if r and min(v[2] for v in r)<min(h//2,410)]
    text=lambda l:norm(' '.join(x[0] for x in l))
    title=next((l for l in rows if text(l)=='allowthissitetoeditfiles'),None)
    subtitle=next((l for l in rows if text(l)==norm('Excalidraw Revamped will be able to edit files in '+folder)),None)
    deny=next((l for l in rows if text(l)=='dontallow'),None)
    if not(title and deny):return None
    ty,dy=(min(v[2] for v in l) for l in (title,deny));title_left=min(x[1] for x in title);title_bottom=max(x[2]+x[4] for x in title)
    if not(35<ty<title_bottom<dy<min(h//2,350) and dy-ty<146):return None
    if not subtitle:
        # Chromium wraps a literal hyphenated folder name (e.g. other-boards)
        # onto two lines. Read the full body bounded between the two separately
        # recognized native controls, then require the SAME exact sentence.
        zone=im.crop((max(0,title_left-9),title_bottom+3,min(w,title_left+428),dy-18))
        if zone.width<70 or zone.height<12:return None
        zone=zone.resize((zone.width*2,zone.height*2));out=io.BytesIO();zone.save(out,format='PNG')
        body=norm(command(['tesseract','stdin','stdout','--psm','6'],out.getvalue()).decode())
        if body!=norm('Excalidraw Revamped will be able to edit files in '+folder):return None
    else:
        if not(ty<min(v[2] for v in subtitle)<dy):return None
    dl=min(v[1] for v in deny);dr=max(v[1]+v[3] for v in deny);db=max(v[2]+v[4] for v in deny);middle=(dy+db)//2
    if not(15<dr-dl<150):return None
    # Find a solid blue affirmative control to the right of Don't Allow at
    # the same height. No hard-coded absolute button coordinates.
    yy=min(db+4,h-1);runs=[];start=None
    for x in range(dr+5,min(w-1,dr+250)):
        rr,g,b=im.getpixel((x,yy));blue=b>145 and b-rr>80 and b-g>58 and g<165
        if blue and start is None:start=x
        elif not blue and start is not None:
            if 43<=x-start<=178:runs.append((start,x-1))
            start=None
    matches=[]
    for left,right in runs:
        mid=(left+right)//2;radius=min(39,(right-left)//2-4)
        if radius<10:continue
        crop=im.crop((mid-radius, max(0,middle-10),mid+radius+1,min(h,middle+12)))
        if read_control(crop)=='allow':matches.append((mid,middle))
    if len(matches)!=1:return None
    return (matches[0] if which=='Allow' else ((dl+dr)//2,middle))

def main():
    p=argparse.ArgumentParser();p.add_argument('folder',choices=['boards','other-boards']);p.add_argument('--decision',choices=['Allow','Deny'],default='Allow');p.add_argument('--verify-image',type=Path,help='Print recognized bounds only; never click in this mode.');a=p.parse_args()
    if a.verify_image:
        point=locate(Image.open(a.verify_image),a.folder,a.decision);print(point if point else 'not matched');return 0 if point else 1
    if os.environ.get('GITHUB_ACTIONS')!='true' or not os.environ.get('DISPLAY'):return 3
    wid=command(['xdotool','getactivewindow']).decode().strip()
    if not wid.isdigit():print('No focused native window.');return 3
    title=command(['xdotool','getwindowname',wid]).decode().strip()
    if not re.fullmatch(r'Choose a workspace · Excalidraw Revamped - (?:Chromium|Google Chrome(?: for Testing)?)',title):print('The actual active window is not the expected extension picker.');return 2
    prop=command(['xprop','-id',wid,'WM_CLASS']).decode()
    if not re.search(r'chromium|chrome',prop,re.I):return 2
    im=Image.open(io.BytesIO(command(['import','-window','root','png:-'])))
    point=locate(im,a.folder,a.decision)
    if not point:print('Native heading, folder and button bounds did not all match.');return 2
    # Don't click if window focus changed between taking the screenshot and OCR.
    if command(['xdotool','getactivewindow']).decode().strip()!=wid:return 2
    # --sync waits for movement, so it can wait forever when the cursor
    # already sits on the correct button from a previous permission prompt.
    command(['xdotool','mousemove',str(point[0]),str(point[1])])
    coords=dict(x.split('=',1) for x in command(['xdotool','getmouselocation','--shell']).decode().splitlines() if '=' in x)
    if (int(coords.get('X',-1)),int(coords.get('Y',-1)))!=point:print('System pointer did not reach the verified control.');return 2
    if command(['xdotool','getactivewindow']).decode().strip()!=wid:print('Window changed before input.');return 2
    command(['xdotool','click','1'])
    print('Read exact native Chrome folder permission for '+a.folder+'; clicked '+a.decision+' at the visually identified control.');return 0
if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,subprocess.SubprocessError) as err:print('Visual test driver did not act: '+type(err).__name__);sys.exit(3)
