/* CPU rasterization of the same scanned mesh used by the WebGL viewer. */
function smooth(low, high, value) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function region(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return Math.exp(-dx * dx - dy * dy);
}

function prepareRig(vertices) {
  const smile = new Float32Array(vertices.length);
  const concern = new Float32Array(vertices.length);
  const surprise = new Float32Array(vertices.length);
  const speech = new Float32Array(vertices.length);
  const split = new Float32Array(vertices.length / 3);
  for (let i = 0; i < vertices.length; i += 3) {
    const side = Math.sign(vertices[i]);
    const x = Math.abs(vertices[i]);
    const y = vertices[i + 1];
    const front = smooth(.45, 1.6, vertices[i + 2]);
    const mouth = front * region(x, y, .46, .35, .38, .44);
    const brow = front * region(x, y, .72, 2.06, .53, .43);
    const cheek = front * region(x, y, 1.04, 1.10, .47, .67);
    const chin = front * region(x, y, 0, -.18, .99, .61);
    const jaw = front * (1 - smooth(.12, .68, y)) * region(x, y, 0, .02, 1.12, 1.09);
    smile[i] = side * (.105 * mouth + .048 * cheek);
    smile[i + 1] = .168 * mouth + .085 * cheek + .028 * brow;
    smile[i + 2] = .055 * cheek - .055 * mouth;
    concern[i] = -side * .069 * brow;
    concern[i + 1] = brow * (.19 - .18 * x) - .12 * mouth + .034 * chin;
    concern[i + 2] = .06 * brow + .03 * chin;
    surprise[i] = -side * .10 * mouth;
    surprise[i + 1] = .158 * brow - .105 * jaw;
    surprise[i + 2] = .035 * mouth;
    speech[i + 1] = -.205 * jaw - .028 * mouth;
    speech[i + 2] = -.06 * jaw + .028 * mouth;
    split[i / 3] = smooth(-.15, .50, vertices[i]);
  }
  return { smile, concern, surprise, speech, split };
}

function readTexture(image) {
  const surface = document.createElement('canvas');
  surface.width = Math.min(768, image.naturalWidth);
  surface.height = Math.max(1, Math.round(surface.width * image.naturalHeight / image.naturalWidth));
  const context = surface.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, surface.width, surface.height);
  return context.getImageData(0, 0, surface.width, surface.height);
}

export function createSoftwareRenderer(canvas, scan, skin) {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new Error('2D canvas unavailable.');
  const tex = readTexture(skin);
  const { position, normal, texcoord, faces } = scan;
  const rig = prepareRig(position);
  const count = position.length / 3;
  const sx = new Float32Array(count), sy = new Float32Array(count), sz = new Float32Array(count);
  const diffuse = new Float32Array(count), fill = new Float32Array(count), highlight = new Float32Array(count);
  const u = new Float32Array(count), v = new Float32Array(count);
  const texStride = tex.width * 4;
  for (let n = 0; n < count; n++) {
    u[n] = Math.max(0, Math.min(1, texcoord[n * 2])) * (tex.width - 1.001);
    v[n] = Math.max(0, Math.min(1, 1 - texcoord[n * 2 + 1])) * (tex.height - 1.001);
  }
  let buffer, depth;
  return function render(state) {
    const cssWidth = canvas.clientWidth, cssHeight = canvas.clientHeight;
    if (!cssWidth || !cssHeight) return;
    const ratio = Math.min(1.5, Math.sqrt(195000 / (cssWidth * cssHeight)), 490 / cssHeight);
    const w = Math.max(1, Math.round(cssWidth * ratio));
    const h = Math.max(1, Math.round(cssHeight * ratio));
    if (!buffer || buffer.width !== w || buffer.height !== h) {
      canvas.width = w;
      canvas.height = h;
      buffer = context.createImageData(w, h);
      depth = new Float32Array(w * h);
    }
    depth.fill(-Infinity);
    const pixels = buffer.data;
    pixels.fill(0);
    const accent = Math.sin(Math.PI * state.phase);
    const yaw = (state.yaw + accent * .7) * Math.PI / 180;
    const pitch = (state.pitch + accent * state.strength * 2.1) * Math.PI / 180;
    const cy = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = Math.min(w, h) / 8.75;
    const expression = rig[state.expression] || rig.smile;
    for (let n = 0, i = 0; n < count; n++, i += 3) {
      const x = position[i] + expression[i] * state.strength;
      const y = position[i + 1] + expression[i + 1] * state.strength + rig.speech[i + 1] * state.speech;
      const z = position[i + 2] + expression[i + 2] * state.strength + rig.speech[i + 2] * state.speech;
      const rz = -sn * x + cy * z;
      sx[n] = w / 2 + scale * (cy * x + sn * z);
      sy[n] = h / 2 - scale * (cp * y - sp * rz + .02);
      sz[n] = sp * y + cp * rz;

      const nx = cy * normal[i] + sn * normal[i + 2];
      const nz0 = -sn * normal[i] + cy * normal[i + 2];
      const ny = cp * normal[i + 1] - sp * nz0;
      const nz = sp * normal[i + 1] + cp * nz0;
      diffuse[n] = Math.max(0, -.426 * nx + .577 * ny + .695 * nz);
      fill[n] = Math.max(0, .635 * nx + .244 * ny + .732 * nz);
      highlight[n] = Math.pow(Math.max(0, -.232 * nx + .314 * ny + .920 * nz), 29) * 20 +
        Math.pow(1 - Math.max(0, nz), 3) * 13;
    }

    const wire = state.mode === 'mesh', hybrid = state.mode === 'hybrid';
    const texels = tex.data;
    for (let t = 0; t < faces.length; t += 3) {
      const a = faces[t], b = faces[t + 1], c = faces[t + 2];
      const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], yy = sy[c];
      const dxA = by - yy, dyA = cx - bx, dxB = yy - ay, dyB = ax - cx;
      const area = dxA * (ax - cx) + dyA * (ay - yy);
      if (area >= -.0001) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5));
      const x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - .5));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, yy) - .5));
      const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, yy) - .5));
      if (x0 > x1 || y0 > y1) continue;
      const inv = 1 / area;
      const stepA = dxA * inv, stepB = dxB * inv;
      const edgeA = Math.hypot(dxA, dyA) * -inv;
      const edgeB = Math.hypot(dxB, dyB) * -inv;
      const edgeC = Math.hypot(dxA + dxB, dyA + dyB) * -inv;
      for (let py = y0; py <= y1; py++) {
        let wa = ((x0 + .5 - cx) * dxA + (py + .5 - yy) * dyA) * inv;
        let wb = ((x0 + .5 - cx) * dxB + (py + .5 - yy) * dyB) * inv;
        let index = py * w + x0;
        for (let px = x0; px <= x1; px++, index++, wa += stepA, wb += stepB) {
          const wc = 1 - wa - wb;
          if (wa < -.00001 || wb < -.00001 || wc < -.00001) continue;
          const z = wa * sz[a] + wb * sz[b] + wc * sz[c];
          if (z <= depth[index]) continue;
          depth[index] = z;
          const key = wa * diffuse[a] + wb * diffuse[b] + wc * diffuse[c];
          const surface = wire ? 1 : hybrid ? wa * rig.split[a] + wb * rig.split[b] + wc * rig.split[c] : 0;
          let red = 0, green = 0, blue = 0;
          if (surface < .999) {
            const tx = wa * u[a] + wb * u[b] + wc * u[c], ty = wa * v[a] + wb * v[b] + wc * v[c];
            const ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy;
            const off = iy * texStride + ix * 4, next = off + texStride;
            const p = (1 - fx) * (1 - fy), q = fx * (1 - fy), r = (1 - fx) * fy, s = fx * fy;
            const soft = wa * fill[a] + wb * fill[b] + wc * fill[c];
            const gloss = wa * highlight[a] + wb * highlight[b] + wc * highlight[c];
            red = (p * texels[off] + q * texels[off+4] + r * texels[next] + s * texels[next+4]) * (.43 + .58*key + .13*soft) + gloss;
            green = (p * texels[off+1] + q * texels[off+5] + r * texels[next+1] + s * texels[next+5]) * (.43 + .54*key + .16*soft) + gloss;
            blue = (p * texels[off+2] + q * texels[off+6] + r * texels[next+2] + s * texels[next+6]) * (.46 + .50*key + .20*soft) + gloss;
          }
          if (surface > 0) {
            const edgeDistance = Math.min(wa / edgeA, wb / edgeB, wc / edgeC);
            const edge = .48 * Math.max(0, 1 - edgeDistance / .64);
            red += surface * ((20 + 33 * key) * (1-edge) + 156 * edge - red);
            green += surface * ((46 + 51 * key) * (1-edge) + 214 * edge - green);
            blue += surface * ((46 + 48 * key) * (1-edge) + 202 * edge - blue);
          }
          const dest = index * 4;
          pixels[dest] = red; pixels[dest+1] = green; pixels[dest+2] = blue; pixels[dest+3] = 255;
        }
      }
    }
    context.putImageData(buffer, 0, 0);
  };
}
