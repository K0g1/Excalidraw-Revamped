// Offline first pass. The Playwright test separately exercises the real browser UI.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {Marked} from "../../assets/vendor/marked.js";
import {articles} from "../../assets/handbook.js";
import {exhibits} from "../../assets/exhibits.js";
import {bindings,branchArrows} from "../../assets/bindings.js";
const root=fileURLToPath(new URL("../..",import.meta.url));
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
const m=new Marked({gfm:true});
const strip=t=>t.replace(/<[^>]+>/g,"").replace(/&amp;/g,"&");
const slug=t=>strip(t).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
const pages=Object.fromEntries(Object.entries(articles).map(([k,v])=>[k,m.parse(v)]));
const headings=new Map(Object.entries(pages).map(([k,v])=>[k,new Set([...v.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map(z=>slug(z[1])))]));
const allowPreview=process.argv.includes("--draft-awaiting-captures");
let pending=[],links=0,assets=0;
function route(a){if(!a.startsWith("#/"))return;let pieces=a.slice(2).split("/");if(pieces[0]==="docs"&&pieces[1]){
 const [page,anchor]=pieces.slice(1);assert(page==="shortcuts"||headings.has(page),"Unknown handbook article: "+a);
 if(anchor&&page!=="shortcuts")assert(headings.get(page).has(anchor),"Unknown handbook heading: "+a);
} else if(pieces[0]==="s")assert(ids.has(pieces[1]),"Unknown landing section: "+a);links++;}
function resource(raw){if(!raw.startsWith("./assets/"))return;const f=path.resolve(root,raw);assert(f.startsWith(path.join(root,"assets/")),"Invalid external asset");
 if(!fs.existsSync(f)&&allowPreview&&/^\.\/assets\/images\/studio-(?:appearance|default|lens)\.png$/.test(raw)){pending.push(raw);return;}
 assert(fs.statSync(f).isFile()&&fs.statSync(f).size>0,"Missing asset "+raw);assets++;}
for(const [_,s] of [...Object.entries(pages),["front",html]])for(const [,a] of s.matchAll(/\b(?:src|href)="([^"]+)"/g)){route(a);resource(a);}
assert.equal(new Set(exhibits.map(z=>z.id)).size,exhibits.length);
for(const z of exhibits){assert(ids.has("exhibit-"+z.id),"Missing icon: "+z.id);route("#/docs/"+z.article);
 for(const [name,file,alt] of z.views){assert(name.length&&alt.length>8);resource("./assets/images/"+file+".png");}
 if(z.clip)resource("./assets/images/"+z.clip[0]+".gif");}
const chords=new Map(bindings.map(b=>[b.action,b]));
assert.equal(chords.get("Follow the outgoing connection").mac,"Tab");
assert.equal(chords.get("Follow the incoming connection").win,"Shift + Tab");
assert.equal(chords.get("Open or cycle the shape/connector type switcher").mac,"Backtick");
assert.equal(bindings.filter(b=>b.action.endsWith("and select its arrow")).length,4);
const directions={up:"↑",right:"→",down:"↓",left:"←"};
assert.equal(branchArrows.length,4);
assert.equal(new Set(branchArrows.map(row=>row.id)).size,4);
for(const row of branchArrows) {
  const arrow=directions[row.id.split(".")[1]];
  assert(arrow,row.id);
  assert.equal(row.mac,"Command + Control + "+arrow,row.id);
  assert.equal(row.win,"Ctrl + Alt + "+arrow,row.id);
  assert.equal(row.nat,false,row.id);
  assert.equal(bindings.filter(b=>b.mac===row.mac).length,1,row.id);
  assert.equal(bindings.filter(b=>b.win===row.win).length,1,row.id);
}
assert.equal([...pages.keyboard.matchAll(/data-branch-arrows/g)].length,1);
assert(pages.keyboard.includes("Command + Option + ←/→")&&pages.keyboard.includes("switch browser tabs"));
assert(pages.releases.includes("Command + Control + arrow")&&pages.releases.includes("Ctrl + Alt + arrow"));
const previewRoute="#/docs/keyboard/preview-branches-on-mac";
assert(headings.get("keyboard").has("preview-branches-on-mac"));
assert(pages.appearance.includes('href="'+previewRoute+'">preview branches before adding them</a>'));
assert(pages.releases.includes('href="'+previewRoute+'">Preview branches on Mac</a>'));
for(const expected of [
  "→ → ↑","one above the same starting shape","Holding down an arrow key does not add repeats.",
  "select the last new shape","One Undo removes the whole batch.","Even a single branch waits for you to release Command.",
  "before releasing Command","nothing from the batch is saved.","up to 32 branches per hold",
  "still adds one branch immediately and selects its connecting arrow.","still adds a branch immediately.",
  "still add a separate shape."
]) assert(pages.keyboard.includes(expected),expected);
for(const [side,arrow] of [["above","↑"],["on the right","→"],["below","↓"],["on the left","←"]]){
  const row=chords.get("Add a connected shape "+side);
  assert.equal(row.mac,"Command + "+arrow);
  assert.equal(row.win,"Ctrl + "+arrow);
}
assert.equal(chords.get("Add a separate shape on the right").mac,"Command + Return");
assert.equal(chords.get("Add a separate shape on the right").win,"Ctrl + Enter");
assert(pages.fit.includes("<strong>Fit shapes manually</strong> is the default"));
assert(pages.fit.includes("With after-edit selected instead of live fitting, the box fits automatically when you finish changing its label."));
assert(pages.fit.includes("the arrow tip and existing caption move with the box. No Fit shortcut or nudge is needed."));
assert(pages.fit.includes("A locked arrow or caption")&&pages.fit.includes("unsafe route can leave the box unchanged"));
assert(pages.appearance.includes('href="#/docs/fit/fit-after-editing-a-label">Fit shapes after editing their labels</a>'));
assert(pages.releases.includes("tip and existing caption follow")&&pages.releases.includes("Manual Fit remains the default."));
for (const article of [pages.fit, pages.releases]) {
  assert(article.includes("the tip and its existing caption follow the changing box before you finish editing."));
  assert(!article.includes("does not reflow connector captions"));
}
for(const [os,mod] of [["win","Alt"],["mac","Option"]]){
  assert.equal(chords.get("Insert shape into arrow")[os],mod+" + Shift + J");
  assert.equal(chords.get("Cycle fill colour (10 colours)")[os],mod+" + Shift + I");
  assert.equal(chords.get("Canvas paper")[os],null);
}
assert(pages.keyboard.includes("Press <code>Alt + Shift + J</code>"));
assert(!pages.keyboard.includes("Insert shape into arrow</td>\n<td><code>Alt + Shift + I</code>"));
assert(pages.organize.includes("1,536 nodes")&&pages.organize.includes("4,608 related arrows")&&pages.organize.includes("6,000 other obstacles"));
assert.equal(exhibits.find(exhibit=>exhibit.id==="fit").views[0][0],"Earlier settings");
assert(html.includes('aria-describedby="compare-description"')&&ids.has("compare-description"));
assert(html.includes("releases/download/v0.8.1/excalidraw-revamped-v0.8.1.zip"));
console.log(JSON.stringify({pages:Object.keys(pages).length,links,exhibits:exhibits.length,assets,bindings:bindings.length,awaiting:[...new Set(pending)]}));
