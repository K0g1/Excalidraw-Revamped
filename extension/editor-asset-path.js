// Excalidraw registers fonts while its module is evaluated. Set this in a
// separate, earlier script so font-face sources point to packaged local files.
window.EXCALIDRAW_ASSET_PATH = new URL("editor-vendor/",document.baseURI).href;
