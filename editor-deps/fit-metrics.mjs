/* Both realms use the same pinned native metrics as the bundled editor. The
 * release builds this as a local IIFE; an installed extension makes no fetch. */
import {getFontString,getVerticalOffset,isRTL} from "@excalidraw/common";
import {wrapText,measureText} from "@excalidraw/element";
const font = element => getFontString(element);
const baseline=(element,lineHeight)=>getVerticalOffset(element.fontFamily,element.fontSize,lineHeight);
function wrap(element, width) {
  const css=font(element), text=wrapText(element.originalText,css,width);
  const size=measureText(text,css,element.lineHeight);
  return {text,width:size.width,height:size.height};
}
Object.defineProperty(globalThis,"RevFitMetrics",{value:Object.freeze({font,wrap,baseline,isRTL}),configurable:true});
