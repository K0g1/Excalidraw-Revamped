# Export a drawing

Focus the canvas you want, then click the download icon labeled **Export drawing** in the workspace toolbar. You can also find **Export drawing** in the workspace menu or command palette. In a two-canvas split, the active canvas supplies the drawing. In a PDF split, the drawing comes from the whiteboard, not the reference PDF.

| Format | What you get | Settings |
| --- | --- | --- |
| PNG | A raster image of the full drawing. Its proportions stay unchanged. | Set the longer side to 64–8,192 pixels. Choose a transparent or board-color background. |
| SVG | Native vector shapes, paths and text with embedded image data. Built-in drawing fonts are embedded from the extension when available. | Choose a transparent or board-color background. There is no pixel resolution to choose. |
| PDF | A single image-based page cropped to the drawing. Its longer side measures 11 inches. | Choose 150, 300 or 600 dpi. The background matches the board. Transparent areas print white. |

**Padding** adds space around the drawing in drawing units before it is scaled. Click **Download** to save a separate file. Chrome uses its normal download folder or save prompt. The extension remembers your last successful format and settings on this device. Cancel closes the dialog without downloading or changing the drawing.

Use SVG when you want vector shapes or selectable text, PNG when the image must fit a particular pixel size, and PDF for printing. The PDF uses lossless compression. System emoji and other system-only glyphs in an SVG depend on the viewer's available fonts.

To share an **editable Excalidraw scene**, choose **Export a copy** instead. Its existing Cmd+Shift+E or Ctrl+Shift+E shortcut is unchanged. Neither export command renames, replaces or modifies the workspace board.

## Sharing cropped images

**Deleting an image from the canvas doesn’t guarantee its data is gone.** If you reopen a board and delete an image, the editable `.excalidraw` file and **Export a copy** can still include the original image bytes. SVG can include pixels outside a crop and the original file’s metadata.

To share only the visible drawing, choose **Export drawing → PNG** or **PDF**. Open the exported file and check it for anything private before sending. [What an export includes](PRIVACY.md#what-a-drawing-export-includes)

## Limits

Exports run locally with the bundled Excalidraw renderer. Links are not active in exported drawings. Embedded images must be readable. Live web embeds, custom online fonts and SVGs that need external resources or active content are refused instead of producing a partial drawing.

Raster exports are limited to 32 megapixels and 8,192 pixels per side. For a nearly square drawing, 600 dpi may exceed the limit. Choose 300 dpi or a smaller PNG. The renderer also caps input size (20,000 elements, 500,000 stroke points and 32 megapixels of embedded source images) and output file size (96 MiB). For larger drawings, use **Export a copy** to retain the full original.
