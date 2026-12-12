// The exact same studio render, separated at moving joints. Percentages
// describe tightly cropped transparent exposures in the 21:20 frame.
const crops = {
  ring:[8.952,15.1,83.905,77.6],
  case:[5.833,22.375,76.786,56.5],
  board:[6.548,21.563,76.935,56.406],
  deck:[17.262,63.594,74.405,29.844],
  reverse:[16.476,19.4,73.524,60.9],
  stars:[7.619,8.25,73.571,80.375],
  saturn:[59.762,6.25,22.619,14.417],
  pen:[85.159,18.083,9.921,49]
};

// Each entry gives the crop in the keycap atlas and the cap's original
// position in a 1344 × 1280 exposure. Last is the knurled encoder.
const caps = [
  [2,2,108,97,286,949],
  [114,2,106,94,377,932],
  [224,2,106,93,465,915],
  [334,2,105,92,551,897],
  [443,2,104,91,634,881],
  [551,2,105,89,715,865],
  [660,2,103,87,795,850],
  [767,2,102,86,873,834],
  [2,103,155,110,316,1001],
  [161,103,110,98,453,982],
  [275,103,237,123,542,937],
  [516,103,107,93,754,920],
  [627,103,106,90,835,904],
  [737,103,105,90,915,887],
  [846,103,142,117,1017,812]
];

export async function openLayers(night,mac) {
  const wrapper=document.createElement("div");
  wrapper.className="orrery";
  const frame=document.createElement("canvas");
  wrapper.append(frame);
  const ctx=frame.getContext("2d",{alpha:true});
  const layers={};
  await Promise.all([...Object.keys(crops),"keys"].map(async name=>{
    const photo=new Image();
    const stem=name==="keys" && mac ? "keys-mac" : name;
    photo.src=new URL(stem+(night?"-night":"")+".webp",import.meta.url);
    layers[name]=photo;
    await photo.decode();
  }));

  // The small foreground props bob on the compositor. The terminal itself
  // is reprojected only while the visitor is manipulating it or scrolling.
  for (const name of ["saturn","pen"]) {
    const layer=layers[name];
    const [l,t,w,h]=crops[name];
    layer.className="instrument-"+name;
    layer.style.cssText="left:"+l+"%;top:"+t+"%;width:"+w+"%;height:"+h+"%";
    layer.alt="";
    layer.draggable=false;
    wrapper.append(layer);
  }

  // One high-resolution projection directly to display pixels avoids
  // re-filtering the small lettering through a stack of CSS 3D textures.
  function place(name,x=0,y=0,angle=0,scale=1) {
    const [l,t,w,h]=crops[name];
    const height=h/1.05;
    ctx.save();
    ctx.translate(l+w/2-50+x,(t+h/2-50)/1.05+y);
    ctx.rotate(angle);
    ctx.scale(scale,scale);
    ctx.drawImage(layers[name],-w/2,-height/2,w,height);
    ctx.restore();
  }
  function keybed(split,side,tilt) {
    ctx.save();
    ctx.translate(3.85*side+1.43*split,tilt*2.42);
    ctx.translate(3.7,24.1);
    ctx.rotate(.074*split);
    ctx.translate(-3.7,-24.1);
    const k=100/1344;
    caps.forEach(([sx,sy,w,h,x,y],i)=>{
      const phase=Math.sin(i*1.67);
      const stagger=split*(1+.20*phase*(1-split));
      const rise=i===14 ? .56 : i<8 ? .32+phase*1.61 : 2.49+phase*1.33;
      ctx.save();
      ctx.translate((x+w/2-672)*k+stagger*.34*phase,(y+h/2-640)*k+stagger*rise);
      ctx.rotate(stagger*(i===14?-.21:.16*phase));
      ctx.drawImage(layers.keys,sx,sy,w,h,-w*k/2,-h*k/2,w*k,h*k);
      ctx.restore();
    });
    ctx.restore();
  }
  function draw({t,open,turn,tilt,scroll,width}) {
    const ratio=Math.max(window.devicePixelRatio||1,width<570?2:1);
    const pixels=Math.max(180,Math.round(Math.min(width*ratio,1344)));
    if (frame.width!==pixels) {
      frame.width=pixels;
      frame.height=Math.round(pixels/1.05);
      ctx.imageSmoothingQuality="low";
    }
    ctx.resetTransform();
    ctx.clearRect(0,0,frame.width,frame.height);
    ctx.setTransform(pixels*.01,0,0,pixels*.01,frame.width*.5,frame.height*.5);
    const split=open+scroll*(.92-open*.56);
    const drift=Math.sin(.86*t)*.24, sway=Math.sin(.62*t)*.24;
    const angle=turn+.019*sway, side=Math.sin(angle), front=Math.cos(angle);
    const scale=1-.136*open-.244*scroll-.069*Math.abs(side);
    place("ring",-side*1.8,sway*.64,-.052*sway-.47*scroll-.17*side,1-.12*scroll);
    ctx.save();
    ctx.translate(0,-drift*.5);
    ctx.rotate(scroll*.34-.013*drift);
    ctx.scale(scale,scale);
    ctx.transform(Math.max(.073,Math.abs(front)),Math.sin(tilt)*side,-.075*side,Math.cos(tilt),0,0);
    if (front>=0) {
      place("case",-5.68*split-1.1*side,-6.6*split,-.19*split);
      place("board",-.7*split,-.95*split,-.012*split);
      place("deck",3.3*side+1.26*split,5.4*split+tilt*2,.095*split);
      keybed(split,side,tilt);
    } else place("reverse");
    ctx.restore();
    place("stars",1.22*side,-drift*1.06,.014*sway+.138*scroll);
    layers.saturn.style.transform="translateX("+(-side*8+7*split-26*scroll)+"%) rotate("+
      (-.54*scroll)+"rad) scale("+(1+.11*split)+")";
    layers.pen.style.transform="translateX("+(-22*split+11*side)+"%) rotate("+
      (.165*split)+"rad) scale("+(1-.11*open)+")";
    return true;
  }
  return {element:wrapper,draw,close() {},type:"layers",night,mac};
}
