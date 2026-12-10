#!/usr/bin/env python3
"""Package the exact upstream PDF.js browser renderer; no npm lifecycle scripts run."""
import argparse, base64, hashlib, os, pathlib, shutil, tarfile, tempfile, urllib.request

VERSION = "6.5.438"
ARCHIVE = f"pdfjs-dist-{VERSION}.tgz"
URL = "https://registry.npmjs.org/pdfjs-dist/-/" + ARCHIVE
SHA512 = "vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA=="
ROOT = pathlib.Path(__file__).resolve().parent
EXACT = {"LICENSE":"LICENSE", "legacy/build/pdf.min.mjs":"pdf.min.mjs",
         "legacy/build/pdf.worker.min.mjs":"pdf.worker.min.mjs"}
# Canvas only. No viewer, scripting sandbox, QuickJS, remote code or WebAssembly.
for n in ("jbig2_nowasm_fallback.js", "openjpeg_nowasm_fallback.js", "LICENSE_JBIG2",
          "LICENSE_OPENJPEG","LICENSE_PDFJS_JBIG2","LICENSE_PDFJS_OPENJPEG"):
    EXACT["wasm/"+n] = "wasm/"+n
def build(archive, out):
    if base64.b64encode(hashlib.sha512(archive.read_bytes()).digest()).decode() != SHA512:
        raise ValueError("Unexpected PDF.js tarball SHA-512; nothing was installed")
    files = {}
    with tarfile.open(archive, "r:gz") as tf:
        for e in tf:
            if not e.isfile() or not e.name.startswith("package/"): continue
            p = pathlib.PurePosixPath(e.name.removeprefix("package/"))
            if p.is_absolute() or ".." in p.parts or len(p.parts)>3: continue
            rel = str(p)
            name = EXACT.get(rel)
            if len(p.parts)==2 and p.parts[0] in ("cmaps","standard_fonts","iccs"):
                name=rel
            if name:
                b=tf.extractfile(e).read()
                files[name]=hashlib.sha256(b).hexdigest()
                dest=out/name; dest.parent.mkdir(exist_ok=True,parents=True); dest.write_bytes(b)
    if not set(EXACT.values()).issubset(files) or len(files)<180: raise ValueError("Incomplete archive")
    (out/"CONTENTS.sha256").write_text("".join(v+"  "+k+"\n" for k,v in sorted(files.items())))
    print(f"Verified and staged {len(files)} PDF.js {VERSION} assets.")
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--archive",type=pathlib.Path,default=ROOT/ARCHIVE)
    parser.add_argument("--output",type=pathlib.Path,default=ROOT.parent/"extension/pdf-renderer-assets")
    a=parser.parse_args()
    if a.archive.is_file(): build(a.archive,a.output)
    else:
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/ARCHIVE
            with urllib.request.urlopen(URL, timeout=60) as response, p.open("wb") as out:
                shutil.copyfileobj(response, out)
            build(p,a.output)
