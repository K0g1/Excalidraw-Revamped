/**
 * Field instrument No. 7 — a hinged sketch terminal.
 * All dimensions share the same coordinate system; +z points at the viewer.
 */
import { CatmullRomCurve3, CubicBezierCurve3, Vector3 } from "../vendor/three.module.min.js";
import { at, group } from "./studio.js";

const violet = 0x6029ed, iris = 0x9c92f6, pearl = 0xebe9fb, white = 0xfffefa;
const ink = 0x211d3e, edge = 0x454065, blue = 0x629af8;
const brass = 0xffbc58, gold = 0xffab28, coral = 0xff6346, lime = 0xd3ff54;
const silver = 0xdcdbea, steel = 0xb5b8d4, tau = 2*Math.PI;

function lettering(label,size,color,face="sans-serif") {
  return (ctx,w,h) => {
    ctx.fillStyle = color;
    ctx.font = "bold " + size + "px " + face;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(typeof label==="function"?label():label,w*.5,h*.54,w*.92);
  };
}

function screw(batch,x,y,z,roll) {
  batch.set(ink,.35,x,y,z).disc(.057,.008,12);
  batch.set(steel,1.75,x,y,z+.009).disc(.049,.007,12);
  batch.set(ink,.15,x,y,z+.017,0,0,roll).panel(.068,.016,.008,0,0,2);
}

// Turn the machine over to find a tiny brass planisphere on the back.
function planisphere(c,w,h) {
  const arc = (x,y,r,a=0,b=tau) => {
    c.beginPath(); c.arc(x,y,r,a,b); c.stroke();
  };
  const line = (x,y,x1,y1) => {
    c.beginPath(); c.moveTo(x,y); c.lineTo(x1,y1); c.stroke();
  };
  c.translate(w*.5,h*.5);
  c.fillStyle = "#2e1d70";
  c.fillRect(-w/2,-h/2,w,h);
  c.strokeStyle = "#5945ac";
  c.lineWidth=1;
  for (let x=-13;x<=13;x++) line(x*30,-240,x*30,240);
  for (let y=-7;y<=7;y++) line(-420,y*30,420,y*30);
  c.strokeStyle = "#bdb1f2";
  c.lineWidth=1.4;
  for (const r of [42,91,129,167,198,207]) arc(0,0,r);
  arc(0,0,185,-1.25,.57); arc(0,0,185,1.89,3.71);
  c.strokeStyle = "#ffc567";
  c.lineWidth=2;
  c.beginPath(); c.ellipse(0,0,326,76,-.56,0,tau); c.stroke();
  for (let i=0;i<120;i++) {
    const r = i%10===0?183:i%2===0?190:194;
    line(0,-r,0,-198);
    c.rotate(tau/120);
  }
  c.fillStyle = "#faf5ff";
  for (let i=0;i<103;i++) {
    const a = i*2.4, r = 53+Math.sqrt(i)*13;
    c.beginPath(); c.arc(Math.sin(a)*r,Math.cos(a)*r,1+(i%3)*.6,0,tau); c.fill();
  }
  c.fillStyle="#feefc4"; c.font="bold 27px monospace";
  c.fillText("R E V A M P E D",-395,-184);
  c.fillText("N° 07",310,205);
  c.font="15px monospace"; c.fillStyle="#cfc8f9";
  c.fillText("ORBITAL SKETCH UNIT",-395,-154);
  c.fillText("FIELD SERIES",279,167);
  c.fillStyle="#ffab41";
  c.beginPath();c.arc(151,-135,17,0,tau);c.fill();
}

function lid(studio,rig) {
  const back = studio.part(rig);
  // Rear cover sandwich, file dividers and soft-touch bumper.
  back.set(0x32167e,.81,0,0,-.51).panel(7.52,4.85,.38,.20,.086,8);
  back.set(violet,.65,0,0,-.395).panel(7.55,4.90,.38,.11,.05,8);
  back.set(0x5748bd,.87,0,0,-.32).panel(7.49,4.84,.36,.06,.026,8);
  for (const [i,color] of [coral,lime,blue].entries()) {
    back.set(color,.54,3.68,1.25-.78*i,-.44).panel(.50,.71,.112,.108,.05,5);
  }
  for (const x of [-2.35,2.35]) {
    back.set(ink,.6,x,-2.39,-.20,0,Math.PI/2).lathe([[0,-.54],[.169,-.54],[.169,.54],[0,.54]]);
    for (const d of [-.5,.18]) {
      back.set(silver,1.74,x+d,-2.39,-.20,0,Math.PI/2).lathe([[.17,0],[.19,.02],[.19,.30],[.17,.32]]);
    }
    back.set(violet,.42,x,-2.39,-.20,0,Math.PI/2).lathe([[.18,-.16],[.18,.16]]);
  }
  const imprint = studio.label(844,478,planisphere);
  back.set(steel,1.78,0,0,-.61,0,Math.PI).panel(6.95,4.12,.24,.066,.027,7);
  back.set(ink,.54,0,0,-.647,0,Math.PI).panel(6.85,4.02,.19,.017,.006,7);
  back.set(ink,.37,0,0,-.658,0,Math.PI).panel(6.79,3.86,.155,0,0,7,imprint);
  back.set(brass,1.58,0,0,-.66,0,Math.PI).lathe([[.29,0],[.31,.03],[.31,.12],[.27,.15],[0,.15]],32);
  back.set(0xae95ff,3,0,0,-.759).ball(.217,20);
  for (const x of [-3.42,3.42]) {
    for (const y of [-2.14,2.14]) {
      back.set(ink,.24,x,y,-.605,0,Math.PI).disc(.103,.023,14);
      back.set(silver,1.79,x,y,-.628,0,Math.PI).disc(.076,.011,14);
    }
  }
  // The rear cartridge has a plated socket, visible during disassembly.
  for (let i=0;i<12;i++) {
    back.set(brass,1.42,-3.35+i*.116,2.06,-.28)
      .panel(.083,.331,.022,.016,.007,2);
  }
  back.set(0x493193,.6,-3.21,.461,-.284).panel(.44,2.38,.15,.017,.008,3);
  for (let i=0;i<13;i++) {
    back.set(ink,.45,-3.21,1.37-i*.15,-.27).panel(.29,.064,.032,0,0,4);
  }
  back.finish();

  const bezel = group(rig);
  const glass = studio.part(bezel);
  glass.set(white,5,0,.065,.064).panel(6.89,6.89*880/1440,.118,0,0,9,{x:0,y:0,w:1,h:1}).finish();
  glass.children[0].renderOrder = -1;
  const frame = studio.part(bezel);
  // Polished chamfer and dark neoprene seal around the glass.
  frame.set(steel,1.79,0,0,-.18).panel(7.47,4.82,.343,.233,.07,9);
  frame.set(0xc1bcf5,1.32,0,0,-.06).panel(7.46,4.81,.34,.142,.069,9);
  frame.set(0xe2dffb,.58,0,0,.001).panel(7.35,4.70,.30,.07,.032,9);
  frame.set(0xa39ec4,.28,0,.065,.036).panel(7.034,4.36,.198,.018,.008,8);
  frame.set(ink,.8,0,.065,.048).panel(7,4.326,.18,.016,.007,8);
  frame.set(0x39345a,.5,0,.065,.057).panel(6.925,4.251,.134,.01,.004,7);


  // Inset camera, status lamp, registration marks and hinge screws.
  frame.set(ink,.45,0,2.287,.038).disc(.045,.009,16);
  frame.set(blue,1.55,0,2.287,.048).disc(.026,.006,12);
  frame.set(white,4,-.009,2.3,.055).disc(.009,.003,8);
  frame.set(0x806dbf,.48,-3.24,-2.22,.038).panel(.27,.082,.04,.012,.005,5);
  frame.set(lime,4,-3.24,-2.22,.046).panel(.219,.048,.024,.006,.002,4);
  for (let i=0;i<3;i++) {
    frame.set([violet,coral,gold][i],.37,-2.81+i*.128,-2.22,.041,0,0,-.3).panel(.092,.139,.011,0,0,2);
  }
  for (let j=0;j<14;j++) {
    frame.set(edge,.22,2.23+.084*j,-2.22,.04).panel(.041,.126,.021,0,0,3);
  }
  const stamp = studio.label(288,36,lettering("R E V A M P E D",31,"#4b3f78"));
  frame.set(0xe2dffb,.58,0,-2.22,.039).panel(1.12,.14,0,0,0,1,stamp);
  screw(frame,-3.54,-2.16,.038,-.65); screw(frame,3.54,-2.16,.038,.43);
  frame.finish();
  return {back,bezel};
}

function knob(studio,base,parent) {
  const hub = group(parent,2.78,0,.23);
  const part = studio.part(hub);
  // Recess and individually stamped scale marks.
  base.set(ink,.41,2.78,0,.178).disc(.548,.055,42);
  base.set(steel,1.72,2.78,0,.218).disc(.294,.026,28);
  base.set(brass,1.33,2.78,0,.231).disc(.197,.086,24);
  base.set(ink,.3,2.78,0,.312).disc(.126,.022,12);
  base.set(brass,1.34,2.78,0,.328).disc(.066,.083,8);
  for (let i=0;i<33;i++) {
    const a = tau*(i-16)/40;
    const long = i%4===0;
    base.set(long?violet:edge,.3,2.78+Math.sin(a)*.639,Math.cos(a)*.639,.183,0,0,-a)
      .panel(long?.038:.018,long?.15:.088,.006,0,0,1);
  }
  part.set(silver,1.93).lathe([[.43,.01],[.481,.033],[.494,.087],[.494,.33],[.457,.37],[0,.37]],48);
  for (let i=0;i<48;i++) {
    const a = tau*i/48;
    part.set(0x918eaa,1.94,.491*Math.cos(a),.491*Math.sin(a),.202,0,0,a)
      .panel(.028,.034,.012,.20,.007,1);
  }
  part.set(ink,.51,0,0,.366).disc(.427,.022,40);
  part.set(0xa7eb3f,.84,0,0,.38).lathe([[.378,0],[.37,.031],[.315,.047],[0,.047]],36);
  part.set(0xf0ff8b,.5,0,0,.424).disc(.238,.01,32);
  part.set(ink,.33,0,.29,.43).panel(.046,.207,.022,.01,.005,4);
  part.finish();
  return hub;
}

function keybed(studio,rig,options) {
  const hinge = group(rig,0,-2.435,-.20,-.77);
  const deck = group(hinge,0,-.934,0);
  const shell = studio.part(deck);
  shell.set(0x39249a,.66,0,0,-.072).panel(7.37,1.85,.32,.34,.111,8);
  shell.set(iris,.7,0,0,.026).panel(7.38,1.85,.32,.193,.061,8);
  shell.set(steel,1.86,0,0,.124).panel(7.33,1.80,.29,.052,.023,7);
  shell.set(0xb9b4f3,.45,0,0,.147).panel(7.27,1.746,.249,.065,.03,8);
  shell.set(edge,.63,-.73,0,.172).panel(5.45,1.523,.164,.044,.019,6);
  shell.set(0x241d43,.36,-.73,0,.195).panel(5.338,1.446,.122,.019,.008,6);
  for (const x of [-3.54,3.53]) {
    for (const y of [-.56,.56]) screw(shell,x,y,.182,x+y);
  }
  // Inlaid indicator strip on the lower edge of the keyboard.
  shell.set(0x4f42ad,.46,1.70,-.925,-.036,Math.PI/2).panel(2.01,.082,.04,.021,.01,4);
  for (let i=0;i<9;i++) {
    shell.set(i<5?lime:0x8e84dd,i<5?4:.6,.87+.204*i,-.939,-.035,Math.PI/2).panel(.166,.041,.009,0,0,2);
  }
  for (const x of [-3.12,3.12]) {
    shell.set(0x241d42,.39,x,0,-.253).panel(.281,1.04,.13,.055,.024,4);
  }
  shell.set(0x271359,.68,0,0,-.244).panel(3.83,.868,.09,.023,.01,3);
  for (let i=0;i<22;i++) {
    shell.set(0x110c28,.1,-1.54+i*.148,0,-.264,0,0,.21)
      .panel(.068,.554,.034,.025,.008,2);
  }
  const dial = knob(studio,shell,deck);
  shell.finish();

  const keys = [];
  const sockets = studio.part(deck);
  const legends = [];
  function row(y,list) {
    let x = -3.351;
    for (const [unit,legend,color,print=ink,kind="normal"] of list) {
      const w=unit*.655-.055;
      const cx=x+unit*.655/2;
      const cap = at(studio.part(deck),cx,y,.397);
      sockets.set(0x595289,.43,cx,y,.201).panel(.448,.445,.068,.049,.02,2);
      sockets.set(0x958fcb,.61,cx,y,.232).panel(.318,.318,.055,.047,.021,2);
      sockets.set(brass,1.11,cx,y,.26).panel(.225,.071,.017,.084,.01,1);
      sockets.set(brass,1.11,cx,y,.26).panel(.071,.225,.017,.084,.01,1);
      const label = studio.label(Math.floor(102*unit),102,(ctx,w,h)=>{
        const fill = "#"+print.toString(16).padStart(6,"0");
        if (kind==="direction") {
          ctx.translate(w/2,h/2);
          ctx.rotate(legend*Math.PI/2);
          ctx.lineCap = ctx.lineJoin = "round";
          ctx.lineWidth = 8;
          ctx.strokeStyle = fill;
          ctx.beginPath();
          ctx.moveTo(-26,0);ctx.lineTo(26,0);
          ctx.moveTo(3,-23);ctx.lineTo(26,0);ctx.lineTo(3,23);
          ctx.stroke();
        } else {
          lettering(legend,typeof legend==="string" && legend.length===1?55:40,fill)(ctx,w,h);
        }
      });
      if (kind==="modifier") legends.push(label);
      cap.set(0x272145,.24,0,0,-.08).panel(w-.06,.52,.101,.192,.026,3);
      cap.set(color,.56).panel(w,.606,.106,.307,.045,4,label,.047);
      cap.finish();
      keys.push(cap);
      x+=unit*.655;
    }
  }
  row(.343,[
    [1,"tab",iris],[1,"Q",pearl],[1,"W",white],[1,"E",gold],
    [1,"R",white],[1,"T",pearl],[1,-1,violet,white,"direction"],[1,"+",coral,white]
  ]);
  row(-.343,[
    [1.5,()=>options.mac?"cmd":"ctrl",violet,white,"modifier"],
    [1,()=>options.mac?"opt":"alt",iris,ink,"modifier"],[2.5,"space",white],
    [1,2,iris,ink,"direction"],[1,1,iris,ink,"direction"],[1,0,violet,white,"direction"]
  ]);
  sockets.finish();
  return {hinge,deck,dial,keys,legends,sockets};
}

function pencil(studio,root) {
  // The stylus is turned along +z, including the eight-sided anodized barrel.
  const handle = group(root);
  const p = studio.part(handle);
  p.set(ink,.72).lathe([[.004,-2.39],[.029,-2.37],[.046,-2.16],[.045,-2.13]],12);
  p.set(silver,1.92).lathe([[.041,-2.18],[.081,-2.10],[.131,-1.85],[.151,-1.81]],24);
  p.set(coral,.84).lathe([[.146,-1.82],[.155,-1.81],[.16,-1.67],[.15,-1.65]],24);
  p.set(brass,1.51).lathe([[.139,-1.70],[.169,-1.64],[.169,-.91],[.155,-.88]],28);
  for (let i=0;i<11;i++) {
    p.set(0xfaaf42,1.79,0,0,-1.63+.067*i).lathe([[.168,0],[.179,.014],[.179,.036],[.168,.047]],20);
  }
  p.set(ink,.61,0,0,-.94).disc(.161,.09);
  p.set(gold,.66).lathe([[.156,-.85],[.18,-.821],[.18,1.56],[.158,1.59]],8);
  for (let j=0;j<3;j++) {
    p.set(ink,.24,0,0,-.65+j*.081).lathe([[.18,0],[.181,.041]],8);
  }
  p.set(silver,1.95,0,0,1.53).lathe([[.15,0],[.173,.032],[.173,.32],[.147,.36],[0,.36]]);
  p.set(0xfd6045,.64,0,0,1.86).lathe([[.146,0],[.151,.04],[.151,.283],[.124,.321],[.03,.333],[0,.333]]);
  p.set(silver,1.89).wire(new CubicBezierCurve3(
    new Vector3(.228,.04,.46),new Vector3(.274,.043,1.87),new Vector3(.29,.04,1.87),new Vector3(.11,.04,1.73)),.033,18,8);
  p.set(silver,1.9,.21,.04,.46).ball(.066,12);
  p.finish();
  return handle;
}

function saturn(studio,root) {
  const axis = group(root);
  const planet = studio.part(axis);
  const weather = studio.label(432,224,(c,w,h) => {
    const bands = [
      [0,"#c75b2b"],[.12,"#ec8445"],[.27,"#ffd265"],[.31,"#ffb252"],
      [.32,"#fff1ad"],[.35,"#ffcd6f"],[.48,"#fc9742"],[.49,"#ffe185"],
      [.57,"#faac52"],[.63,"#f68439"],[.71,"#fbb053"],[.85,"#eb612a"],[1,"#e34d37"]
    ];
    for (let x=0;x<w;x++) {
      const sway=3*Math.cos(x/w*tau)+1.8*Math.cos(x/w*tau*4);
      const sky=c.createLinearGradient(0,sway,0,h+sway);
      for (const band of bands) sky.addColorStop(...band);
      c.fillStyle=sky; c.fillRect(x,0,1,h);
    }
  });
  // Keep the longitude seam inside the painted band at lower mip levels.
  const margin=4/1024;
  const wrap={
    x:weather.x+margin,y:weather.y+margin,
    w:weather.w-2*margin,h:weather.h-2*margin
  };
  planet.set(white,.24).ball(.657,40,wrap).finish();
  const orbit = studio.part(axis);
  orbit.set(brass,1.75,0,0,0,-Math.PI/2).lathe([[.75,.0],[.78,.022],[.92,.022],[.93,.0],[.92,-.022],[.78,-.022],[.75,.0]],72);
  orbit.set(0xffdc79,.41,0,0,0,-Math.PI/2).lathe([[.95,0],[.957,.026],[1.117,.026],[1.13,0],[1.117,-.026],[.957,-.026],[.95,0]],72);
  orbit.set(brass,2,0,0,0,-Math.PI/2).lathe([[1.16,0],[1.193,.008],[1.193,-.008],[1.16,0]],72);
  orbit.finish();
  return {axis,planet};
}

function sparkle(studio,parent,size,color) {
  // A convex, four-pointed pin with a raised centre.
  const part = studio.part(parent);
  part.set(color,1.27);
  const n = 40;
  const centre = part.put(0,0,size*.49,0,0,1);
  for (let i=0;i<n;i++) {
    const a=tau*i/n;
    const x=Math.cos(a), y=Math.sin(a);
    part.put(x*x*x*size,y*y*y*size*1.2,0,x,y,.1);
  }
  for (let i=0;i<n;i++) part.faces.push(centre,i+1,(i+1)%n+1);
  return part.finish();
}

function orbitBand(studio,root) {
  const ring = studio.part(root);
  const shape = new CatmullRomCurve3(Array.from({length:49},(_,i)=>{
    const t = tau*i/48;
    return new Vector3(5.27*Math.cos(t),4.57*Math.sin(t),0);
  }));
  ring.set(0xd2b45f,1.61).wire(shape,.031,148,6);
  ring.set(white,3,0,0,-.057).wire(shape,.021,148,5);
  ring.finish();
  return ring;
}

export function build(studio,scene,options) {
  const stage=group(scene);
  const rig=group(stage);
  const {back,bezel}=lid(studio,rig);
  const {hinge,dial,keys,legends,sockets}=keybed(studio,rig,options);
  const pen=pencil(studio,scene);
  const {axis,planet}=saturn(studio,scene);
  const ring=orbitBand(studio,scene);
  const marble=studio.part(scene);
  marble.set(0xe9e4fe,3).ball(.313,24).finish();
  const pearls = [coral,lime,white].map((color,i) => {
    const p=studio.part(ring);
    return p.set(color,i===2?3:.74).ball([.154,.21,.144][i],16).finish();
  });
  const glints=[.268,.163,.213,.3].map((s,i)=>sparkle(studio,scene,s,[lime,brass,pearl,brass][i]));
  return {
    stage, rig, back, bezel, hinge, dial, keys, legends, sockets, pen, axis, planet, ring, marble, pearls, glints
  };
}

export function pose(parts,{t,turn,tilt,open,scroll}) {
  const {stage,rig,back,bezel,hinge,dial,keys,pen,axis,planet,ring,marble,pearls,glints} = parts;
  const swell = Math.sin(.86*t);
  const unbind = open + scroll*(.87-open*.53);
  const side = Math.sin(turn);
  const sweep = Math.min(1,Math.abs(turn*1.4));
  parts.sockets.visible = unbind>.035;
  const sway = Math.sin(.62*t);
  at(stage,-.10*side,.07*sweep,0,tilt,turn,-scroll*.36);
  stage.scale.setScalar(1-.27*scroll-.17*open-.09*sweep-.22*Math.abs(tilt));
  at(rig,-.33,.31+.055*swell,0,-.27+.016*sway+unbind*.06,.38+.023*sway+scroll*.37,.16+.014*swell);
  at(back,-.71*unbind,.89*unbind,-1.22*unbind,0,-.15*unbind,.145*unbind);
  at(bezel,-.091*unbind,.10*unbind,.23*unbind,.03*unbind,-.01*unbind,.02*unbind);
  at(hinge,.19*unbind,-2.435-.78*unbind,-.20+.3*unbind,-.69+.25*unbind,.142*unbind,-.095*unbind);
  dial.rotation.z = -.73+sway*.83+scroll*5.6+open*2.7;
  dial.position.z = .23+unbind*.61;
  keys.forEach((key,i)=>{
    key.position.z = .397 + unbind*(.54+.39*Math.cos(i*1.27+t*1.33));
    key.rotation.x = unbind*.22*Math.cos(i+.56*t);
    key.rotation.z = unbind*.17*Math.sin(i+.43*t);
  });
  at(pen,3.90-.33*unbind+.087*side,.73+.090*Math.sin(t+.52)-.21*unbind,1.10+.20*sway+unbind*.67,
    -1.51+.07*sway,.04+unbind*.31,-.13-.035*swell-.115*unbind);
  pen.scale.setScalar(1-.13*open-.07*sweep);
  at(axis,2.11+.23*unbind-.23*side-scroll*.61,3.41+.114*Math.sin(.91*t+.58)-.09*unbind,.8+.16*sway+unbind*.37,
    .33+.061*Math.cos(.77*t),.0,-.39+.044*swell+scroll*.62);
  planet.rotation.y = .55*t;
  at(ring,0,-.06,-3.16,-.50-.07*sway-.16*unbind,.14+.04*side,.63+.059*sway+scroll*.64+.17*side);
  ring.scale.setScalar(1-.085*scroll-.047*sweep);
  at(marble,-3.75-.21*side,-2.70+.121*Math.sin(.72*t)-.34*scroll,1.43+sway*.13+unbind*.76);
  pearls.forEach((p,i)=>{
    const a = [3.19,5.04,1.69][i]+.132*t*(1+i*.4)+scroll*2.37+open*1.17;
    p.position.set(5.27*Math.cos(a),4.57*Math.sin(a),0);
  });
  for (const [i,star] of glints.entries()) {
    const [x,y,z]=[[-3.63,2.61,.63],[-3.08,2.97,1.31],[.19,3.92,-1.11],[2.89,-3.43,.12]][i];
    at(star,x+.11*side,y+.114*Math.sin(.88*t+i),z+.23*Math.sin(t+i),.11*swell,.33*Math.cos(.9*t+i),.13*Math.cos(i+t)+.56*unbind);
  }
}
