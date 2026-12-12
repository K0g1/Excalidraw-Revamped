// A reflection under the keybed. Mirror the two actual relief plates so the
// mountains and their reflection stay registered during the parallax move.
export function lake(canvas, mountains, refresh) {
  const water = canvas.getContext("2d");
  if (!water) return () => {};
  const plate = document.createElement("canvas");
  const source = plate.getContext("2d");
  const noise = n => .5 + .5 * Math.sin(n * 139.394 + 3.8 * Math.sin(n * 5327.1));
  const steps = Array.from({length:90}, (_, k) => ({
    x: .65 + (noise(k) - .5) * Math.pow(k / 90, .65) * .65, y: k / 90,
    width: .0008 + .017 * noise(k * 2.3), brightness: noise(k * 8.4)
  }));
  mountains.forEach(img => img.addEventListener("load", refresh, {once:true}));
  let last = "";
  return (height, active) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.top > height || rect.bottom < 0 || !rect.width || !rect.height) return;
    const width = Math.min(1540, Math.round(rect.width * Math.min(devicePixelRatio, 1.5)));
    const rows = Math.round(Math.min(140, rect.height));
    const phase = active ? Math.round(85 * rect.top / height) * .13 : 0;
    const layers = mountains.filter(img => img.naturalWidth).map(img => {
      const r = img.getBoundingClientRect();
      return {img, left:r.left, y:r.bottom-rect.top, width:r.width, height:r.height};
    });
    const sig = [phase,width,rows,...layers.flatMap(l => [l.left, l.y, l.height].map(Math.round))].join(",");
    if (sig === last) return;
    last = sig;
    if (canvas.width !== width || canvas.height !== rows) {
      canvas.width = width;
      canvas.height = rows;
      plate.width = width + 68;
      plate.height = rows;
    }
    const scale = width / rect.width;
    const sy = rows / rect.height * 1.12;
    source.setTransform(1,0,0,1,0,0);
    source.clearRect(0,0,plate.width,rows);
    source.setTransform(scale,0,0,-sy,34,0);
    for (const layer of layers) {
      source.drawImage(layer.img, layer.left, layer.y - layer.height, layer.width, layer.height);
    }
    water.clearRect(0,0,width,rows);
    for (let y = 0; y < rows; y++) {
      const t = y / rows;
      const ripple = Math.sin(.35 * y + phase * 1.4) + Math.sin(1.7 * y - phase) + noise(y) - .5;
      const offset = Math.round((1 + t * 13) * ripple);
      const line = Math.max(0, Math.min(rows - 1, y + Math.round(ripple * 5 * t)));
      water.drawImage(plate,34 + offset,line,width,1,0,y,width,1);
    }
    water.fillStyle = "#ffebac";
    for (const p of steps) {
      water.globalAlpha = p.brightness * (.58 + .4 * Math.sin(phase * 2.7 + p.y * 129));
      water.fillRect((p.x + .012 * Math.cos(phase + p.y * 19)) * width,p.y * rows,p.width * width,1.3);
    }
    water.globalAlpha = 1;
  };
}
