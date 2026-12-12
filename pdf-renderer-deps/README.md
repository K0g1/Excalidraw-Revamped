# Bundled PDF renderer
Run `python3 pdf-renderer-deps/build.py` before testing or packaging. It fetches
Mozilla's exact `pdfjs-dist@6.5.438` tarball (or accepts `--archive FILE`),
checks the npm-published SHA-512 before extracting, and writes only the browser
renderer, worker, fonts, CMaps, ICC profile, JS image-decoder fallbacks and
their licenses to `extension/pdf-renderer-assets/`. Include that directory in
the release ZIP; do not commit the npm tarball. No runtime CDN or install,
WebAssembly, PDF scripting sandbox or QuickJS. See the bundled Apache 2.0
license and constituent third-party notices. The files are unmodified upstream.
Upstream: https://github.com/mozilla/pdf.js/releases/tag/v6.5.438

The viewer draws visible pages plus one neighbour on each side. It runs at
most two page renders at a time and releases offscreen bitmaps as you scroll.
A crop renders separately from one original page. The page and worker do
not open remote document URLs. Drawings, web annotations, links, actions,
forms, attachments and embedded multimedia are not interactive. On-screen
content and normal printable vector/bitmap marks become pixels only.

## Developer verification
- `node --test tests/pdf-pane.test.mjs` checks mixed-size layout, long-document
  scrolling, crop geometry and service-worker sender/token binding.
- `REV_CHROMIUM=/path/to/chrome python3 tests/pdf-pane-live.py` runs a real
  unpacked MV3 test in a disposable profile with synthetic PDFs and a local
  whiteboard receiver. Install Python Playwright, Pillow, and ReportLab first.
- `REV_PDF_MODE=component` is a distinct fallback for a cloud browser that
  cannot load unpacked extensions. The exact renderer, CSS, worker, PNG and
  cross-frame pointer paths run unmodified. Only extension runtime/identity is
  fixture-backed. It is not testing installation or native permissions.
- Optionally set `REV_PDF_EVIDENCE` to an empty QA directory to write the
  rendered viewer, crop image and check results. Never supply personal PDFs.
- Do not commit test browser binaries, profiles, npm archives, or generated
  renderer assets to Git. The release ZIP needs the built renderer assets.
