"""Deterministic, public-test artwork and analytic oracle. No real documents or PDF scripts."""
from __future__ import annotations
import base64, struct, zlib
W,H=320,240
GRID=[
 [(217,38,55),(33,94,194),(180,75,197),(234,159,24)],
 [(19,142,110),(238,109,35),(55,91,121),(135,156,26)],
 [(30,55,100),(156,51,107),(28,155,175),(205,191,130)]
]
SENTINEL='pdf-offline-probe.invalid'

def page_stream():
    rows=[]
    for j,line in enumerate(GRID):
        for i,col in enumerate(line):
            rows.append(' '.join(f'{c/255:.7f}' for c in col)+f' rg {i*80} {H-(j+1)*80} 80 80 re f')
    return ('\n'.join(rows)+'\n').encode()

def pdf():
    """2 chart pages; second has an intrinsic /Rotate. First has an inert link annotation."""
    stream=page_stream()
    payload=b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'endstream'
    page=b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources <<>> /Contents 5 0 R'
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
             page+b' /Annots [6 0 R] >>',page+b' /Rotate 90 >>',payload,
             b'<< /Type /Annot /Subtype /Link /Rect [0 0 12 12] /Border [0 0 0] /A << /S /URI /URI (https://'+SENTINEL.encode()+b'/unopened) >> >>']
    data=bytearray(b'%PDF-1.4\n% Public deterministic chart\n');offsets=[0]
    for i,o in enumerate(objects,1):
        offsets.append(len(data));data.extend(str(i).encode()+b' 0 obj\n'+o+b'\nendobj\n')
    start=len(data);data.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode())
    for o in offsets[1:]:data.extend(f'{o:010d} 00000 n \n'.encode())
    data.extend(f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode())
    return bytes(data)

def pixel_reader(data):
    """Decode an ordinary browser-created PNG independently of the browser or PDF.js."""
    assert data.startswith(b'\x89PNG\r\n\x1a\n')
    parts=[];p=8;palette=None
    while p<len(data):
        n=struct.unpack('>I',data[p:p+4])[0];tag=data[p+4:p+8];v=data[p+8:p+8+n];p+=12+n
        assert n==len(v) and zlib.crc32(tag+v)&0xffffffff==struct.unpack('>I',data[p-4:p])[0]
        if tag==b'IHDR':
            w,h,bit,kind,comp,flt,inter=struct.unpack('>IIBBBBB',v)
            assert bit==8 and not(comp or flt or inter) and kind in (0,2,3,4,6) and 0<w<=3072 and 0<h<=3072 and w*h<=4_000_000
            bpp={0:1,2:3,3:1,4:2,6:4}[kind]
        elif tag==b'IDAT':parts.append(v)
        elif tag==b'PLTE':palette=[tuple(v[i:i+3]) for i in range(0,len(v),3)]
        elif tag==b'IEND':break
    stride=w*bpp; raw=zlib.decompress(b''.join(parts));assert len(raw)==h*(stride+1)
    rows=[];prev=bytearray(stride)
    for y in range(h):
        o=y*(stride+1);f=raw[o];row=bytearray(raw[o+1:o+1+stride]);assert 0<=f<=4
        if f:
            for x,a in enumerate(row):
                l=row[x-bpp] if x>=bpp else 0;t=prev[x];u=prev[x-bpp] if x>=bpp else 0
                if f==1:v=l
                elif f==2:v=t
                elif f==3:v=(l+t)//2
                else:
                    z=l+t-u;al,at,au=abs(z-l),abs(z-t),abs(z-u);v=l if al<=at and al<=au else t if at<=au else u
                row[x]=(a+v)&255
        rows.append(row);prev=row
    def rgb(x,y):
        row=rows[y];i=x*bpp
        if kind==3:return palette[row[i]]
        if kind in (0,4):return (row[i],)*3
        return tuple(row[i:i+3])
    return w,h,rgb

def verify_image(uri,box,turns):
    assert uri.startswith('data:image/png;base64,')
    data=base64.b64decode(uri.split(',',1)[1],validate=True);iw,ih,get=pixel_reader(data)
    x,y,bw,bh=box;uw,uh=(H,W) if turns%2 else (W,H)
    # Geometry is observed from CSS coordinates, not the extension's raster math.
    assert abs(iw-bw*uw*8/3)<=2 and abs(ih-bh*uh*8/3)<=2,((iw,ih),(bw*uw*8/3,bh*uh*8/3))
    matches=checked=0;colors=set();max_delta=0
    for py in range(2,ih-1,4):
        for px in range(2,iw-1,4):
            u=x+(px+.5)/(8/3)/uw;v=y+(py+.5)/(8/3)/uh
            for unused in range(turns%4):u,v=v,1-u
            # The reference is drawn directly in 80pt squares. Exclude a <=1pt
            # margin around shape edges to avoid counting legal anti-aliasing.
            gx=u*W;gy=v*H
            if not 0<gx<W or not 0<gy<H or min(gx%80,80-gx%80,gy%80,80-gy%80)<1:continue
            want=GRID[int(gy//80)][int(gx//80)];got=get(px,py)
            delta=max(abs(a-b) for a,b in zip(want,got));max_delta=max(max_delta,delta);matches+=delta<=2;checked+=1;colors.add(want)
    assert checked>=150 and len(colors)>=3 and matches==checked,{'matches':matches,'samples':checked,'colors':len(colors),'max_delta':max_delta}
    return {'widthPx':iw,'heightPx':ih,'matchedInteriorSamplePixels':matches,'distinctTiles':len(colors),'maxRGBError':max_delta}
