// Orthographic rays through a unit globe and a tilted annulus. The upper
// two-thirds of the atlas are painted in longitude / latitude; the lower
// third holds individual polished ring bands in radius / azimuth.
const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv*2.0-1.0,0,1);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D chart;
uniform vec4 pose;
uniform float lod;

const float PI = 3.141592654;
float sat(float x) { return clamp(x,0.,1.); }

vec3 surface(vec3 p,vec3 axis,vec3 light,float spin) {
  float latitude = dot(p,axis);
  float longitude = atan(p.x, p.z*axis.y-p.y*axis.z);
  vec2 ink = vec2(fract(.5+longitude/(2.*PI)+spin),
    clamp((.5+asin(clamp(latitude,-1.,1.))/PI)*.6666667,.006,.660));
  vec3 albedo = textureLod(chart,ink,lod-.4).rgb;
  float d = dot(p,light);
  float sky = .25+.7*sat(p.y+.3);
  vec3 c = albedo * (.245+.755*sat(.3+.85*d));
  c = mix(c,vec3(.329,.149,.318)+vec3(.188,.125,.408)*sat((p.y+.35)*1.7),
          .55*(1.-smoothstep(-.60,.20,d)));
  // Trace the sunlight back through the rings, softening their shadow.
  float k = -latitude / dot(light,axis);
  float r = length(p+k*light);
  float shadow = k>0. ?
      .52*smoothstep(1.17,1.34,r)*(1.-smoothstep(1.51,1.63,r))+
      .49*smoothstep(1.51,1.71,r)*(1.-smoothstep(1.89,2.,r)) : 0.;
  c *= 1.-.70*shadow;
  c += vec3(.53,.4,.92)*shadow*.11;
  c += vec3(.87,.53,.53)*(.10*sat(1.-d*d)*sky);
  float dusk = sat(.5+.75*p.x+.3*p.y);
  float rim = sat(1.-p.z);
  c = mix(c,vec3(.81,.60,1.),.69*dusk*dusk*pow(rim,1.8));
  c += vec3(1.,.98,.86)*(.34*pow(rim,4.)+.05*pow(rim,.8));
  c += vec3(1.,.36,.07)*(.4*pow(rim,1.8)*sat(-p.x-.56*p.y-.15));
  float spec = sat(dot(p,normalize(light+vec3(0,0,1))));
  c += vec3(1.,.96,.83)*(.16*pow(spec,16.)+.14*pow(spec,52.)+.11*pow(spec,144.));
  c += vec3(1.,.85,1.)*(.12*pow(sat(-.82*p.x+.53*p.z),22.));
  c += vec3(1.,1.,.56)*(.26*pow(sat(dot(p,vec3(-.61,.7,.36))),11.));
  c += vec3(.59,.39,.94)*(.21*pow(sat(dot(p,vec3(.5,-.58,.61))),10.));
  return min(c,vec3(1.));
}

void main() {
  vec2 s = (uv-.5)*vec2(4.1,2.05);
  float pole = .308 + pose.x;
  vec3 axis = vec3(0,sqrt(1.-pole*pole),pole);
  vec3 light = normalize(vec3(-.56+pose.z,.74+pose.w*.52,.37+pose.w));
  vec3 ring = vec3(s,-s.y*axis.y/pole);
  float r = length(ring);
  float d = length(s);
  float aa = fwidth(d)*.65;
  vec4 bands = vec4(0);
  if (r>1.10 && r<2.04) {
    float angle = atan(s.y/pole,s.x)/(2.*PI);
    vec2 w = vec2((r-1.1)/.94,544./768.+.25*fract(.5+angle+pose.z*.2));
    // The foreshortened foreground crosses more texels per fragment.
    float footprint = length(vec2(s.x,s.y/(pole*pole))) / r;
    bands = textureLod(chart,w,lod+1.4+log2(footprint));
    vec2 plane = vec2(s.x,s.y/pole)/r;
    float gleam = sat(dot(plane,normalize(vec2(.27+pose.z,-1.))));
    bands.rgb += vec3(1.,.91,.82)*(.31*bands.a*pow(gleam,42.));
    float shadow = length(ring-min(0.,dot(ring,light))*light);
    bands.rgb = mix(bands.rgb,vec3(.376,.165,.537)*bands.a+.24*bands.rgb,
                    .67*(1.-smoothstep(.83,1.,shadow)));
  }
  float a = 1.-smoothstep(1.-aa,1.+aa,d);
  if (a>0.) {
    vec3 p = vec3(s,sqrt(max(0.,1.-d*d)));
    vec4 planet = vec4(surface(p,axis,light,pose.y)*a,a);
    result = ring.z>p.z ? bands+planet*(1.-bands.a) : planet+bands*(1.-a);
  } else result = bands;
}`;

// No independent animation loop. The page compositor calls draw only when
// scroll progress or the pointer has changed. A lost context reveals the print.
export async function lightSaturn(world) {
  const image = new Image();
  image.src = new URL("./surface.webp",import.meta.url).href;
  await image.decode();
  const canvas = document.createElement("canvas");
  const width = Math.min(1360,Math.max(600,2*Math.round(world.clientWidth*Math.min(2,devicePixelRatio)/2)));
  canvas.width = width;
  canvas.height = width/2;
  canvas.className = "sp-planet";
  const gl = canvas.getContext("webgl2",{
    alpha:true,antialias:false,depth:false,stencil:false,powerPreference:"low-power"
  });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [kind,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const part = gl.createShader(kind);
    gl.shaderSource(part,code);
    gl.compileShader(part);
    gl.attachShader(program,part);
    gl.deleteShader(part);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1f(gl.getUniformLocation(program,"lod"),Math.log2(1190/width));
  const pose = gl.getUniformLocation(program,"pose");
  let retired = false;
  let lastTime, lastX, lastY;
  canvas.hidden = true;
  world.append(canvas);
  canvas.addEventListener("webglcontextlost",() => {
    retired = true;
    canvas.remove();
    world.classList.remove("sp-lit");
  },{once:true});
  return (enabled,t,x,y,lift) => {
    if (retired) return;
    if (enabled) {
      // The card itself still moves before lift-off and after touchdown,
      // but its printed illustration has the same lighting for those frames.
      if (!canvas.hidden && lastTime === t && (!lift || (x === lastX && y === lastY))) return;
      lastTime = t;
      lastX = x;
      lastY = y;
      const bank = Math.sin(t*Math.PI*2);
      gl.uniform4f(pose, .065*bank-.078*y*lift,
        -.085*bank+.09*x*lift, .17*bank+.24*x*lift, -.1*bank+.13*y*lift);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    canvas.hidden = !enabled;
    world.classList.toggle("sp-lit",enabled);
  };
}
