import { build } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.dirname(fileURLToPath(import.meta.url)),output=path.resolve(root,"../extension/editor-vendor"),vendor=await fs.mkdtemp(path.join(root,".editor-build-")),dist=path.join(root,"node_modules/@excalidraw/excalidraw/dist/prod");
await fs.mkdir(vendor,{recursive:true});
// The upstream font loader always adds a remote esm.sh URL even if local fonts
// are configured. Keep only the configured, packaged URLs in this offline pane.
// Pin the source pattern and fail the build rather than silently regressing.
const offlineFonts={name:"offline-fonts",setup(b){b.onLoad({filter:/[/\\]@excalidraw[/\\]excalidraw[/\\]dist[/\\]prod[/\\]index\.js$/},async({path:file})=>{
  const js=await fs.readFile(file,"utf8"),remote="return r.push(new URL(o,rs.ASSETS_FALLBACK_URL)),r";
  if(js.split(remote).length!==2)throw Error("Upstream font loader changed; review local font routing.");
  return {contents:js.replace(remote,"return r"),loader:"js",resolveDir:path.dirname(file)};
});}};
const out=await build({plugins:[offlineFonts],absWorkingDir:root,entryPoints:{pane:"pane.mjs"},bundle:true,platform:"browser",conditions:["production","browser","module"],format:"esm",splitting:true,target:["chrome119"],outdir:vendor,minify:true,treeShaking:true,metafile:true,
  legalComments:"eof",chunkNames:"chunks/[name]-[hash]",assetNames:"assets/[name]-[hash]",loader:{".woff2":"file",".woff":"file",".ttf":"file",".svg":"dataurl",".png":"dataurl"},define:{"process.env.NODE_ENV":'"production"'}});
// The primary and split editors must measure labels the same way as native Undo/Redo.
// Bundle only pinned text metrics as a self-contained local script (no dynamic imports).
const metrics=await build({plugins:[offlineFonts],absWorkingDir:root,entryPoints:["fit-metrics.mjs"],
  outfile:path.join(vendor,"fit-metrics.js"),bundle:true,platform:"browser",conditions:["production","browser","module"],
  format:"iife",target:["chrome119"],minify:true,treeShaking:true,metafile:true,legalComments:"eof",
  define:{"process.env.NODE_ENV":'"production"'}});
const outputs=Object.entries(metrics.metafile.outputs);
if(outputs.length!==1 || !outputs[0][0].endsWith("/fit-metrics.js") || outputs[0][1].imports.length ||
   outputs[0][1].bytes>256*1024)throw Error("Expected one local metrics helper <= 256 KiB with no runtime imports.");
await fs.cp(path.join(dist,"fonts"),path.join(vendor,"fonts"),{recursive:true});
// Use the OFL-licensed Liberation Sans 2.1.5 fallback, not the legacy 1.05 binary.
// This is the unmodified typeface in a lossless WOFF2 webfont container.
await fs.copyFile(path.join(root,"assets/LiberationSans-Regular.woff2"),path.join(vendor,"fonts/Liberation/LiberationSans-Regular.woff2"));
const dirs=new Set;
for(const k of new Set([...Object.keys(out.metafile.inputs),...Object.keys(metrics.metafile.inputs)])){const seg=k.split("/node_modules/").at(-1).replace(/^node_modules\//,"").split("/");if(k.includes("node_modules/")){const name=seg[0].startsWith("@")?seg.slice(0,2).join("/"):seg[0];dirs.add(name);}}
let notices="Bundled upstream software and fonts\n\n";
for(const name of [...dirs].sort()){
  const dir=path.join(root,"node_modules",name);
  try{const pkg=JSON.parse(await fs.readFile(path.join(dir,"package.json"),"utf8"));notices+=`\n--- ${name} ${pkg.version} (${pkg.license||"see package"}) ---\n`;
    for(const f of (await fs.readdir(dir,{withFileTypes:true})).filter(f=>f.isFile()&&/^(licen[cs]e|copying|notice)([._-].*)?$/i.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name))){notices+=await fs.readFile(path.join(dir,f.name),"utf8")+"\n";}
  }catch{}
}
await fs.cp(path.join(root,"notices"),path.join(vendor,"notices"),{recursive:true});
await fs.writeFile(path.join(vendor,"THIRD-PARTY-NOTICES.txt"),notices);
// Replace only our generated vendor output, never the extension's source tree.
await fs.mkdir(path.dirname(output),{recursive:true});
let prior;
try{await fs.access(output);prior=await fs.mkdtemp(path.join(root,".editor-previous-"));await fs.rename(output,path.join(prior,"vendor"));}catch(e){if(e.code!=="ENOENT")throw e;}
try{await fs.rename(vendor,output);}catch(e){if(prior)await fs.rename(path.join(prior,"vendor"),output);throw e;}
if(prior)await fs.rm(prior,{recursive:true,force:true});
console.log("Built the local official Excalidraw pane. No CDN or runtime dependency install.");
