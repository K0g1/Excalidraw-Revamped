/**
 * Small-scale product photography for the orbital drawing instrument.
 * Geometry is batched by moving part, not by finish. A paint code travels
 * with each vertex, so a brass pin and its enamel can share a draw call.
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Euler,
  DepthTexture, Group, Matrix4, Mesh, MeshDepthMaterial, NearestFilter,
  OrthographicCamera, RawShaderMaterial, SphereGeometry, TubeGeometry,
  WebGLRenderTarget
} from "../vendor/three.module.min.js";

const vertexShader = /* glsl */`
  precision highp float;
  uniform mat4 modelViewMatrix;
  uniform mat4 modelMatrix;
  uniform mat4 sunMatrix;
  uniform mat4 projectionMatrix;
  uniform mat3 normalMatrix;
  attribute vec3 position;
  attribute vec3 normal;
  attribute vec4 enamel;
  attribute vec2 uv;
  varying vec3 penumbra;
  varying vec3 N;
  varying vec3 V;
  varying vec4 pigment;
  varying vec2 st;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.);
    V = -p.xyz;
    vec4 point = modelMatrix * vec4(position+normal*.012,1.);
    penumbra = .5 + .5*(sunMatrix*point).xyz;
    N = normalMatrix * normal;
    pigment = enamel;
    st = uv;
    gl_Position = projectionMatrix * p;
  }
`;

// A compact analytical light tent. The reflection map is evaluated in view
// space: a warm strip, two cool softboxes, the dark studio horizon and a
// flag at the right. Finishes are art-directed in display-referred sRGB.
const fragmentShader = /* glsl */`
  precision highp float;
  uniform sampler2D printSheet;
  uniform sampler2D board;
  uniform float twilight;
  uniform sampler2D sunDepth;
  varying vec3 penumbra;
  varying vec3 N;
  varying vec3 V;
  varying vec4 pigment;
  varying vec2 st;

  // Approximate a broad photographic key light. A depth probe picks
  // the penumbra width before a small ring of samples softens the edge.
  float visibility() {
    vec2 uv = penumbra.xy;
    float z = penumbra.z - .00024;
    float blocker = min(min(
      texture2D(sunDepth,uv+vec2(-.002,-.001)).r,
      texture2D(sunDepth,uv+vec2(.001,-.002)).r), min(
      texture2D(sunDepth,uv+vec2(.002,.001)).r,
      texture2D(sunDepth,uv+vec2(-.001,.002)).r));
    float size = clamp((z-blocker)*.27,.00125,.012);
    float v = .0;
    vec2 ray = vec2(.0,size);
    for (int i=0;i<TAPS;i++) {
      float tap = (float(i)+1.)/float(TAPS);
      float depth = texture2D(sunDepth,uv+ray*sqrt(tap)).r;
      v += smoothstep(z-.0018*tap*size*112.,z+.00001,depth);
      ray = mat2(-.73737,.67549,-.67549,-.73737)*ray;
    }
    return v/float(TAPS);
  }
  vec3 studio(vec3 r) {
    float h = r.y + r.x * .16;
    vec3 light = mix(vec3(.23,.20,.46), vec3(.87,.88,1.), smoothstep(-1., .8, h));
    light *= .26 + .74 * smoothstep(-.09,.0,abs(h+.28)-.19);
    light += vec3(.60,.56,.52) * smoothstep(.33,.38,h);
    light += vec3(.81,.75,.65) * (1.-smoothstep(.02,.06,abs(h-.14)));
    light += vec3(.96,.96,1.1) * (1.-smoothstep(.13,.17,abs(r.x + .51 + r.y * .18)));
    light += vec3(.65,.75,.96) * (1.-smoothstep(.07,.11,abs(r.x - .74 - r.y * .12)));
    light *= .18 + .82 * smoothstep(.015,.04,abs(r.x-.03+r.y*.38));
    return light;
  }
  void main() {
    vec3 n = normalize(N);
    vec3 v = normalize(V);
    vec3 r = reflect(-v,n);
    float nv = max(.0,dot(n,v));
    float f = 1. - nv;
    vec3 color = pigment.xyz;
    float finish = pigment.w;
    if (finish > 4.5) {
      // Anti-reflective glass, clear enough to read the original artwork.
      vec3 panel = texture2D(board, st).rgb;
      float stripe = smoothstep(.36,.54,r.x-r.y*.6) * .03;
      vec2 rim = smoothstep(vec2(.0), vec2(.004,.007),min(st,1.-st));
      panel *= .87+.13*rim.x*rim.y;
      panel *= .94+.06*visibility();
      panel += vec3(.029,.019,.060)*twilight*max(0.,r.x+.25);
      gl_FragColor = vec4(mix(panel,vec3(1.),stripe + .12*f*f),1.);
      return;
    }
    if (finish > 3.5) {
      gl_FragColor = vec4(color,1.);
      return;
    }
    if (st.x >= 0.) {
      vec4 ink = texture2D(printSheet, st);
      color = mix(color, ink.rgb, ink.a);
    }
    float spec = clamp(finish,0.,1.);
    float metal = clamp(finish-1.,0.,1.);
    vec3 key = normalize(vec3(-.49,.71,.76));
    vec3 fill = normalize(vec3(.9,.28,.32));
    float lambert = max(.0, dot(n,key));
    float bounce = max(.0, dot(n,fill));
    float light = smoothstep(-1.,1., n.y+.12*n.z);
    float lamplight = visibility();
    vec3 ambient = mix(vec3(.24,.20,.39),vec3(.71,.75,.91),light);
    ambient *= .67+.33*lamplight;
    vec3 base = color * (ambient + vec3(.50,.46,.34)*lambert*lamplight + vec3(.11,.12,.18)*bounce);
    base += vec3(.07,.04,.125) * max(.0,-n.y) * (1.-metal);
    vec3 softbox = studio(r)*(.80+.20*lamplight);
    float focus = max(0.,dot(key,r));
    vec3 shine = vec3(1.,.98,.85) * (pow(focus,20.)*.26 + pow(focus,94.)*.64);
    vec3 lacquer = base + (.044*softbox + shine*.38*lamplight) * spec +
      (softbox*.25+vec3(.10,.11,.17)) * (.23+spec) * f * f;
    vec3 alloy = color*(.11+.83*softbox) + shine*.78;
    // Thin-film reflection on the dichroic rings.
    if (finish > 2.5) {
      vec3 tint = .69+.26*cos(6.283*(vec3(.0,.68,.36)+nv*.78+r.y*.27+r.x*.32));
      alloy = tint*(.35+.73*softbox)+shine;
    }
    vec3 painted = mix(lacquer,alloy,metal);
    vec3 midnight = painted*vec3(.68,.64,.93) + vec3(.03,.0,.08);
    midnight += (vec3(.38,.48,.90)*max(.0,n.x)+vec3(.74,.27,.37)*max(.0,-n.x))*f;
    midnight += vec3(.10,.12,.26) * max(0.,r.y)*spec;
    vec3 finishColor = mix(painted,midnight,twilight);
    vec3 highlights = max(vec3(.0),finishColor-.82);
    gl_FragColor = vec4(min(finishColor,vec3(.82)) + .20*(1.-exp(-highlights*4.9)),1.);
  }
`;

export function createStudio(board,economy=false) {
  // One texture atlas for all engraved legends and surface prints.
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 1024;
  const ink = sheet.getContext("2d");
  const printSheet = new CanvasTexture(sheet);
  printSheet.anisotropy = 4;
  const shadowSize = economy ? 512 : 1024;
  const depth = new DepthTexture(shadowSize,shadowSize);
  const shadow = new WebGLRenderTarget(shadowSize,shadowSize,{
    minFilter:NearestFilter, magFilter:NearestFilter, depthTexture:depth
  });
  const sun = new OrthographicCamera(-5.85,5.85,5.85,-5.85,.1,32);
  sun.position.set(-6.1,9.3,12.9);
  sun.lookAt(0,0,0);
  sun.updateMatrixWorld();
  const sunMatrix = new Matrix4().multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse);
  const depthPass = new MeshDepthMaterial({ side:DoubleSide });
  function expose(renderer,scene,camera) {
    scene.overrideMaterial = depthPass;
    renderer.setRenderTarget(shadow);
    renderer.render(scene,sun);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
    renderer.render(scene,camera);
  }
  const mat = new RawShaderMaterial({
    vertexShader, fragmentShader, defines:{TAPS:economy?5:12},
    uniforms:{
      printSheet:{value: printSheet}, board:{value: board}, twilight:{value:0},
      sunMatrix:{value:sunMatrix}, sunDepth:{value:depth}
    }
  });
  let sx = 4, sy = 4, row = 0;
  function label(w,h,draw) {
    if (sx + w + 4 > sheet.width) { sy += row + 8; row = 0; sx = 4; }
    if (sy + h + 4 > sheet.height) throw new Error("Print area exceeded");
    const x = sx, y = sy;
    sx += w + 8;
    row = Math.max(row,h);
    function print() {
      ink.save();
      ink.translate(x,y);
      ink.clearRect(0,0,w,h);
      ink.beginPath();
      ink.rect(0,0,w,h);
      ink.clip();
      draw(ink,w,h);
      ink.restore();
      printSheet.needsUpdate = true;
    }
    print();
    return {x:x/1024,y:1-(y+h)/1024,w:w/1024,h:h/1024,print};
  }
  function part(parent) {
    const part = new Batch(mat);
    parent.add(part);
    return part;
  }
  return {
    label,part,expose,uniforms:mat.uniforms,
    dispose() { mat.dispose(); printSheet.dispose(); depthPass.dispose(); shadow.dispose(); }
  };
}

export function at(node,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
  node.position.set(x,y,z);
  node.rotation.set(rx,ry,rz,"ZYX");
  return node;
}

export function group(parent,...pose) {
  const node = new Group();
  parent.add(node);
  return at(node,...pose);
}

const tau = Math.PI*2;
const rgb = hex => [(hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255];

/**
 * Width, height, corner radius, thickness, edge bevel. Each profile ring
 * carries its analytic normal for a continuous highlight around the corners.
 */
class Batch extends Group {
  constructor(material) {
    super();
    this.material = material;
    this.p = []; this.n = []; this.uv = []; this.enamel = []; this.faces = [];
    this.transform = new Matrix4();
  }
  finish() {
    const g = new BufferGeometry();
    for (const [name, data, size] of [
      ["position",this.p,3],["normal",this.n,3],["uv",this.uv,2],["enamel",this.enamel,4]
    ]) g.setAttribute(name,new BufferAttribute(new Float32Array(data),size));
    g.setIndex(this.faces);
    this.add(new Mesh(g,this.material));
    this.p = this.n = this.uv = this.enamel = this.faces = null;
    return this;
  }
  set(color,finish=0,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
    this.paint = [...rgb(color),finish];
    this.transform.makeRotationFromEuler(new Euler(rx,ry,rz,"ZYX"));
    this.transform.setPosition(x,y,z);
    return this;
  }
  put(x,y,z,nx,ny,nz,u=-1,v=-1,shade=1) {
    const m = this.transform.elements;
    this.p.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]);
    this.n.push(m[0]*nx+m[4]*ny+m[8]*nz,m[1]*nx+m[5]*ny+m[9]*nz,m[2]*nx+m[6]*ny+m[10]*nz);
    this.uv.push(u,v);
    const [r,g,b,kind] = this.paint;
    this.enamel.push(r*shade,g*shade,b*shade,kind);
    return this.p.length/3-1;
  }
  bridge(start,segments) {
    for (let i=0;i<segments;i++) {
      const a = start + i, b = start + (i+1)%segments;
      this.faces.push(a,b,b+segments, a,b+segments,a+segments);
    }
  }
  panel(w,h,r,d,b,tiles=5,decal=null,taper=0) {
    const ringSize = (tiles+1)*4;
    const path = [];
    for (let q=0;q<4;q++) {
      const x = (w/2-r)*(q===0||q===3?1:-1);
      const y = (h/2-r)*(q<2?1:-1);
      for (let k=0;k<=tiles;k++) {
        const t = tau*(q+k/tiles)/4;
        path.push([x,y,Math.cos(t),Math.sin(t)]);
      }
    }
    const start = this.p.length/3;
    const ring = (z,inset,side,up,shade) => {
      const prev = this.p.length/3;
      for (const [x0,y0,nx,ny] of path) {
        const x = x0 + nx*(r-inset), y = y0 + ny*(r-inset);
        this.put(x,y,z,nx*side,ny*side,up,-1,-1,shade);
      }
      if (prev!==start) this.bridge(prev-ringSize,ringSize);
    };
    if (d>0) {
      const beveled = b>.012?3:1;
      for (let i=0;i<=beveled;i++) {
        const t=(1-i/beveled)*tau/4;
        ring(-d/2 + b*(1-Math.sin(t)),b*(1-Math.cos(t)),Math.cos(t),-Math.sin(t),taper?.71:.94);
      }
      for (let i=1;i<ringSize-1;i++) this.faces.push(start,start+i+1,start+i);
      for (let i=0;i<=beveled;i++) {
        const t=i/beveled*tau/4;
        ring(d/2-b*(1-Math.sin(t)),taper+b*(1-Math.cos(t)),Math.cos(t),Math.sin(t),1);
      }
    }
    const face = this.p.length/3;
    const inset = b+taper;
    for (const [x0,y0,nx,ny] of path) {
      const x=x0+nx*(r-inset),y=y0+ny*(r-inset);
      const u=decal?decal.x+decal.w*(.5+x/(w-2*inset)):-1;
      const v=decal?decal.y+decal.h*(.5+y/(h-2*inset)):-1;
      this.put(x,y,d/2,0,0,1,u,v);
    }
    for (let i=1;i<ringSize-1;i++) this.faces.push(face,face+i,face+i+1);
    return this;
  }
  // Turn a profile of [radius, height, optional occlusion] around the z axis.
  lathe(profile,count=24) {
    for (let j=0;j<profile.length-1;j++) {
      const [r0,z0,g0=1] = profile[j], [r1,z1,g1=1] = profile[j+1];
      const norm = Math.hypot(r1-r0,z1-z0);
      if (!norm) continue;
      const s = (z1-z0)/norm, u = (r0-r1)/norm;
      const start = this.p.length/3;
      for (const [r,z,shade] of [[r0,z0,g0],[r1,z1,g1]]) {
        for (let i=0;i<count;i++) {
          const c = Math.cos(i/count*tau), a = Math.sin(i/count*tau);
          this.put(c*r,a*r,z,c*s,a*s,u,-1,-1,shade);
        }
      }
      this.bridge(start,count);
    }
    return this;
  }
  disc(r,d,segments=24) {
    return this.lathe([[r,0],[r,d],[0,d]],segments);
  }
  shape(geometry, decal=null) {
    const {position:p,normal:n,uv} = geometry.attributes;
    const start = this.p.length/3;
    for (let i=0;i<p.count;i++) {
      const u=decal?decal.x+decal.w*uv.getX(i):-1;
      const v=decal?decal.y+decal.h*uv.getY(i):-1;
      this.put(p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),u,v);
    }
    for (const i of geometry.index.array) this.faces.push(start+i);
    geometry.dispose();
    return this;
  }
  ball(radius,detail=16,decal=null) {
    return this.shape(new SphereGeometry(radius,detail,Math.max(6,Math.round(detail*.65))),decal);
  }
  wire(curve,radius,segments=64,sides=7) {
    return this.shape(new TubeGeometry(curve,segments,radius,sides,false));
  }
}
