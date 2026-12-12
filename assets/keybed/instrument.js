// The plot and selector share a single cursor. The model lives in playground.js;
// this module presents its state on the physical controls and celestial map.
const section = document.getElementById('keys');
const $ = (selector, root = section) => root.querySelector(selector);
const motion = () => document.documentElement.dataset.motion === 'on';
const clamp = n => Math.max(-1, Math.min(1, n));

function sounds() {
  const button = $('#key-tone');
  const audio = window.AudioContext || window.webkitAudioContext;
  button.hidden = !audio;
  let synth;
  // Nothing plays or starts an audio context until the visitor explicitly enables it.
  function chime(index, chord = false) {
    if (!synth) return;
    const scale = [0, 4, 7, 9, 14, 12, 9, 7, 4, 2, 7, 12];
    const pitch = 294 * 2 ** (scale[index] / 12);
    function voice(frequency, delay, length, strength, click = false) {
      const when = synth.currentTime + delay;
      const osc = synth.createOscillator();
      const gain = synth.createGain();
      osc.type = click ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(frequency, when);
      if (click) osc.frequency.exponentialRampToValueAtTime(128, when + length);
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(strength, when + .004);
      gain.gain.exponentialRampToValueAtTime(.0001, when + length);
      osc.connect(gain).connect(synth.destination);
      osc.start(when);
      osc.stop(when + length);
    }
    voice(790, 0, .046, .082, true);
    voice(pitch, .009, .48, .054);
    voice(pitch * 2.004, .01, .27, .017);
    if (chord) {
      voice(pitch * 1.5, .066, .53, .035);
      voice(pitch * 2, .125, .56, .032);
    }
  }
  button.addEventListener('click', () => {
    if (synth) {
      synth.close();
      synth = null;
    } else {
      try {
        synth = new audio();
        chime(0, true);
      } catch {
        button.hidden = true;
        return;
      }
    }
    button.setAttribute('aria-pressed', String(!!synth));
    $('span', button).textContent = synth ? 'Sound on' : 'Sound off';
  });
  return chime;
}

// The knurled encoder responds to taps, keyboard steps and continuous circular
// drags. Count detents on the arc, not on the screen's horizontal axis.
function encoder(advance) {
  const dial = $('#star-dial');
  const wheel = $('.wheel');
  const label = $('.readout');
  let gesture, ignoreClick = false, bearing = 0;
  dial.addEventListener('pointerdown', e => {
    if (e.button !== 0 || gesture) return;
    ignoreClick = false;
    const box = wheel.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    gesture = {
      id:e.pointerId, x, y, startX:e.clientX, startY:e.clientY,
      center:Math.hypot(e.clientX - x, e.clientY - y) < box.width * .2,
      angle:Math.atan2(e.clientY - y, e.clientX - x), remainder:0
    };
    dial.setPointerCapture(e.pointerId);
  });
  dial.addEventListener('pointermove', e => {
    if (gesture?.id !== e.pointerId) return;
    const g = gesture;
    const angle = Math.atan2(e.clientY - g.y, e.clientX - g.x);
    const arc = angle - g.angle;
    // A drag originating right at the spindle has no meaningful angle.
    if (g.center) g.remainder += (e.clientX - g.startX - e.clientY + g.startY) / 28;
    else g.remainder += Math.atan2(Math.sin(arc), Math.cos(arc));
    g.angle = angle;
    g.startX = e.clientX;
    g.startY = e.clientY;
    if (Math.abs(g.remainder) > .75) {
      advance(Math.sign(g.remainder));
      g.remainder = 0;
      ignoreClick = true;
    }
  });
  dial.addEventListener('lostpointercapture', e => {
    if (gesture?.id === e.pointerId) gesture = null;
  });
  dial.addEventListener('click', e => {
    if (!ignoreClick || e.detail === 0) advance(1);
    ignoreClick = false;
  });
  dial.addEventListener('keydown', e => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    advance(['ArrowRight','ArrowUp'].includes(e.key) ? 1 : -1);
  });
  return (name, index, count) => {
    const to = index * 360 / count - 45;
    bearing += ((to - bearing) % 360 + 540) % 360 - 180;
    wheel.style.setProperty('--angle', bearing + 'deg');
    label.textContent = name;
    dial.setAttribute('aria-label', 'Select next star. ' + name + ' selected.');
  };
}

// Etch one graticule, then move its layers on the compositor. No continuously
// redrawn canvas or WebGL context is needed for this part of the page.
function graticule() {
  const globe = $('.meridians');
  const svg = (tag, attrs, parent = globe) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const key in attrs) el.setAttribute(key, attrs[key]);
    parent.append(el);
    return el;
  };
  function xy(i, r) {
    const t = i * Math.PI / 180;
    return [(Math.sin(t) * r).toFixed(2), (-Math.cos(t) * r).toFixed(2)];
  }
  const plate = svg('g', {stroke:'#ccbfff', 'stroke-width':1});
  [82,158,230,296,342,364].forEach((r, i) =>
    svg('circle', {r, opacity:i > 3 ? .32 : .18, 'stroke-dasharray':i % 2 ? 'none' : '2 6'}, plate));
  let code = '', radial = '';
  for (let a = 0; a < 360; a += 2) {
    const depth = a % 30 === 0 ? 20 : a % 10 === 0 ? 12 : 5;
    code += 'M' + xy(a,363) + 'L' + xy(a,363-depth);
    if (a % 30 === 0) radial += 'M' + xy(a,17) + 'L' + xy(a,342);
  }
  svg('path',{d:code, stroke:'#e2cfb0', opacity:.65, 'stroke-width':1.25});
  svg('path',{d:radial, stroke:'#cabfff', opacity:.145, 'stroke-dasharray':'3 4'});
  const equator = svg('g',{transform:'rotate(-24)'});
  svg('ellipse',{rx:364, ry:142, stroke:'#f7ca9a', opacity:.45},equator);
  svg('ellipse',{rx:364, ry:161, stroke:'#e8bfa0', opacity:.3, 'stroke-dasharray':'2 8'},equator);
  svg('ellipse',{rx:128, ry:364, stroke:'#cec9f6', opacity:.25},equator);
  svg('circle',{r:4.5,cx:0,cy:-142,fill:'#ffe0ac'},equator);
  [0, 90, 180, 270].forEach((a, i) => {
    const [x, y] = xy(a,382);
    svg('text',{x, y, fill:'#decdbb', 'text-anchor':'middle', 'dominant-baseline':'central'}).textContent = ['N','E','S','W'][i];
  });
}

// Deterministic, local stars. Repaint only on entry after a size change.
function paintSky(sky) {
  const width = sky.clientWidth, height = sky.clientHeight;
  if (!width || !height) return;
  const density = Math.min(1.5, window.devicePixelRatio || 1, 2380 / Math.max(width, height));
  const pixels = Math.ceil(width * density), rows = Math.ceil(height * density);
  if (sky.width === pixels && sky.height === rows) return;
  const ctx = sky.getContext('2d');
  if (!ctx) return;
  sky.width = pixels;
  sky.height = rows;
  ctx.setTransform(density,0,0,density,0,0);
  let seed = 1307;
  const rand = () => ((seed = Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
  const colors = ['#e2d4ff','#fff7d6','#fff','#a8c7fe'];
  // A dust lane around the meridian. Only small, bounded textures are drawn.
  for (let i = 0; i < 55; i++) {
    const y = rand() * height;
    const x = width * (.95 - .62 * y / height + .12 * (rand() - .5));
    const r = (rand() * .1 + .01) * Math.min(height, width);
    const haze = ctx.createRadialGradient(x,y,0,x,y,r);
    haze.addColorStop(0, i % 2 ? '#ac7eff12' : '#ffdbe30e');
    haze.addColorStop(1,'#b994fc00');
    ctx.fillStyle = haze;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  ctx.fillStyle = '#e7daff';
  for (let i = 0; i < Math.min(width,1390); i++) {
    const y = rand() * height;
    const x = width * (.95 - .62 * y / height + .075 * (rand()+rand()+rand()+rand()-2));
    ctx.globalAlpha = .15 + rand() * .58;
    ctx.fillRect(x,y,.83,.83);
  }
  const count = Math.min(3600, width * height / 630);
  for (let i = 0; i < count; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const size = rand() ** 5 * 1.55 + .52;
    ctx.globalAlpha = Math.min(.92, (.25 + rand() * .6) * size);
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    if (size > 1.87 && rand() > .75) {
      const halo = ctx.createRadialGradient(x,y,.1,x,y,15);
      halo.addColorStop(0, '#fffbea');
      halo.addColorStop(.18, '#dabaff65');
      halo.addColorStop(1, '#af90ff00');
      ctx.fillStyle = halo;
      ctx.fillRect(x-15,y-15,30,30);
      ctx.fillStyle = '#fff4cd';
      ctx.fillRect(x-.39,y-5,.78,10);
      ctx.fillRect(x-3.5,y-.39,7,.78);
    }
  }
}

function stage() {
  const dust = $('.stardust');
  const orbit = $('.meridians');
  const far = $('.peaks');
  const near = $('.ridge');
  const keyboard = $('.macro');
  // The printed legends and CSS base remain usable without the render passes.
  // Catch failures on both the static plates and dynamically replaced caps.
  const missing = img => img.classList.add('render-missing');
  section.addEventListener('error', e => {
    if (e.target instanceof HTMLImageElement) missing(e.target);
  }, true);
  section.querySelectorAll('img').forEach(img => {
    if (img.complete && !img.naturalWidth) missing(img);
  });
  let visible = false, ready = false, frame = 0, tx = 0, ty = 0, x = 0, y = 0;
  function request() {
    if (visible && !document.hidden && !frame && motion()) frame = requestAnimationFrame(place);
  }
  function place() {
    frame = 0;
    if (!visible || document.hidden || !motion()) return;
    const rect = section.getBoundingClientRect();
    const progress = clamp((2 * rect.top + rect.height - innerHeight) / (rect.height + innerHeight));
    const arrival = (keyboard.getBoundingClientRect().top / innerHeight - .8) * 4;
    const lift = Math.max(0, Math.min(1, arrival));
    x += (tx - x) * .12;
    y += (ty - y) * .12;
    const shift = (el, dx, dy) => {
      el.style.translate = dx.toFixed(2) + 'px ' + dy.toFixed(2) + 'px';
    };
    shift(dust, x * 6, y * 5 - progress * 33);
    shift(far, -x * 9, -progress * 54 - 2 + y * 4);
    shift(near, -x * 19, -progress * 13 - 3 + y * 6);
    shift(orbit, -x * 5, -y * 6 + 16 * progress);
    orbit.style.rotate = (-8 + progress * 34 + x * 2).toFixed(2) + 'deg';
    const turn = Math.sign(progress) * Math.max(0, Math.abs(progress) - .19);
    keyboard.style.setProperty('--lift', lift.toFixed(3));
    // Track the light on the switches without shifting their pointer targets.
    keyboard.style.setProperty('--key-light', (50 + x * 64 - turn * 100).toFixed(2) + '%');
    keyboard.style.transform = turn
      ? 'perspective(900px) rotateX(' + (turn * 32).toFixed(2) + 'deg) rotateZ(' + (turn * -9).toFixed(2) + 'deg)'
      : 'none';
    if (Math.abs(tx - x) + Math.abs(ty - y) > .004) request();
  }
  function refresh() {
    const active = visible && !document.hidden;
    section.classList.toggle('awake', active && motion());
    if (active && !ready) {
      graticule();
      ready = true;
    }
    if (active) paintSky(dust);
    if (!motion()) {
      [dust, orbit, far, near, keyboard].forEach(el => el.removeAttribute('style'));
      x = y = tx = ty = 0;
    }
    request();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    }).observe(section);
  } else {
    visible = true;
    refresh();
  }
  section.addEventListener('pointermove', e => {
    if (!motion() || e.pointerType === 'touch') return;
    tx = clamp(e.clientX * 2 / innerWidth - 1);
    ty = clamp(e.clientY * 2 / innerHeight - 1);
    request();
  });
  section.addEventListener('pointerleave', () => { tx = ty = 0; request(); });
  window.addEventListener('scroll', request, {passive:true});
  window.addEventListener('resize', refresh, {passive:true});
  document.addEventListener('visibilitychange', refresh);
  new MutationObserver(refresh).observe(document.documentElement, {attributes:true,attributeFilter:['data-motion']});
}

export function installInstrument(advance) {
  stage();
  return { chime:sounds(), display:encoder(advance) };
}
