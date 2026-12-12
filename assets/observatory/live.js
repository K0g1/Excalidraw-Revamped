// Lazy module. The static artwork and the layered path do not depend on
// WebGL, the scene's shaders, or the Three.js module graph.
import { PerspectiveCamera, Scene, Texture, WebGLRenderer } from "../vendor/three.module.min.js";
import { build, pose } from "./instrument.js";
import { createStudio } from "./studio.js";

async function screen(night) {
  const image = new Image();
  image.src = new URL(night ? "../images/sky-dark.png" : "../images/sky-light.png", import.meta.url);
  await image.decode();
  const tex = new Texture(image);
  tex.needsUpdate = true;
  tex.anisotropy = 4;
  return tex;
}

export async function openLive(canvas,context,options) {
  const first = await screen(options.night);
  // A previously closed renderer may have uploaded a flipped canvas map.
  // Unpack transforms are invalid for the new renderer's 3D placeholder textures.
  context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL,false);
  context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  context.pixelStorei(context.UNPACK_ALIGNMENT,4);
  const renderer = new WebGLRenderer({canvas,context,alpha:true,antialias:true});
  const scene = new Scene();
  const camera = new PerspectiveCamera(27.3,1.05,.1,60);
  camera.position.z = 20.4;
  const studio = createStudio(first,options.software);
  const variants = new Map([[options.night,first]]);
  const parts = build(studio,scene,options);
  const gl = context;
  let closed = false, failed = false, loading = false;
  let fence = null, start = 0, sample = 0, slow = 0, frames = 0;
  let scale = 1;
  renderer.debug.onShaderError = () => { failed = true; };

  function resetSamples() {
    sample = slow = 0;
  }
  // rAF can tick at display rate while a software GPU quietly builds a long
  // render queue. Only submit once the previous frame has actually finished.
  function ready(now) {
    if (gl.isContextLost() || failed) throw new Error("3D renderer unavailable");
    if (!fence) return true;
    const status = gl.clientWaitSync(fence,0,0);
    if (status === gl.TIMEOUT_EXPIRED) {
      if (now-start>2400 && !options.forced) return false;
      return null;
    }
    gl.deleteSync(fence);
    fence = null;
    if (status === gl.WAIT_FAILED) throw new Error("Unable to measure GPU completion");
    if (frames>2 && !options.forced) {
      if (now-start>46) slow++;
      if (++sample>=8) {
        const expensive = slow>=5;
        resetSamples();
        if (expensive) {
          if (scale<1) return false;
          scale = .63;
        }
      }
    }
    return true;
  }

  async function loadVariant(night) {
    loading = true;
    try {
      const tex = await screen(night);
      if (closed) tex.dispose();
      else variants.set(night,tex);
    } catch { failed = true; }
    finally { loading = false; }
  }

  function draw(frame) {
    const {night,mac,width,now} = frame;
    const available = ready(now);
    if (!available) return available;
    if (!variants.has(night)) {
      if (!loading) loadVariant(night);
    } else studio.uniforms.board.value = variants.get(night);
    if (mac!==options.mac) { options.mac=mac; parts.legends.forEach(mark=>mark.print()); }
    const twilight = studio.uniforms.twilight;
    twilight.value = frames ? twilight.value + (Number(night)-twilight.value)*.21 : Number(night);
    const ratio = Math.max(1.45,Math.min(window.devicePixelRatio || 1,2.3));
    const pixels = Math.max(252,Math.round(scale*Math.min(options.software?630:1470,width*ratio)));
    if (canvas.width!==pixels) {
      renderer.setSize(pixels,Math.round(pixels/1.05),false);
      resetSamples();
    }
    pose(parts,frame);
    studio.expose(renderer,scene,camera);
    start = now;
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.flush();
    frames++;
    return !failed;
  }
  function close() {
    closed = true;
    if (fence && !gl.isContextLost()) gl.deleteSync(fence);
    scene.traverse(obj => obj.geometry?.dispose());
    for (const image of variants.values()) image.dispose();
    studio.dispose();
    if (!gl.isContextLost()) renderer.resetState();
    renderer.dispose();
  }
  return {element:canvas,draw,close,type:"webgl"};
}
