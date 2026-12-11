#!/usr/bin/env python3
"""Exclude the unused Microsoft package feed on disposable Ubuntu CI hosts."""
import os
from pathlib import Path
import re
from urllib.parse import urlsplit

if os.environ.get("GITHUB_ACTIONS") != "true" or os.geteuid() != 0:
    raise SystemExit("This setup is only for the root-owned, disposable CI machine.")
for p in sorted(Path("/etc/apt/sources.list.d").iterdir()):
    if p.suffix not in {".list", ".sources"} or p.is_symlink() or not p.is_file():
        continue
    urls = re.findall(r"https?://[^\s]+", p.read_text())
    if urls and all(urlsplit(u).hostname == "packages.microsoft.com" for u in urls):
        # No browser package comes from this feed; leave the signed Ubuntu feeds
        # and any mixed source file untouched.
        p.rename(p.with_name(p.name + ".exr-disabled"))
        print(f"Excluded unused runner source: {p.name}")
