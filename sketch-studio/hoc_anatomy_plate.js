// Each plate uses paper and exactly three base pigments. The dark pencil
// supplies the outlines and the optional sketch overlay.
const PLATE_PAPER = [255, 255, 255];
const PLATE_HATCH = [
  { angle: -34 * Math.PI / 180, spacing: 5.8, threshold: .24, opacity: 1 },
  { angle: 43 * Math.PI / 180, spacing: 11.6, threshold: .69, opacity: .57 },
];

function pencilRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function platePencils(style) {
  return [style.plateLight, style.plateMid, style.plateDark].map(pencilRgb);
}

function plateField(layers, style, scale) {
  const width = Math.max(1, Math.round(layers[0].width * scale));
  const height = Math.max(1, Math.round(layers[0].height * scale));
  const unit = clamp(Math.min(width, height) / 425, .65, 3.2);
  const original = pixelsFor(layers[2], width, height, 'plate-source');
  const mask = pixelsFor(layers[0], width, height, 'plate-mask');
  const size = width * height;
  const distance = new Float32Array(size);
  const support = new Float32Array(size);
  const luminance = new Float32Array(size);
  const smoothing = style.smooth / 100;
  for (let i = 0; i < size; i++) {
    const offset = i * 4;
    const edge = lerp(mask[offset], mask[offset + 1], smoothing) * 24 / 255 - 12;
    distance[i] = edge;
    const alpha = clamp(.55 + edge / 1.5) * original[offset + 3] / 255;
    support[i] = alpha;
    luminance[i] = (original[offset] * .299 + original[offset + 1] * .587 + original[offset + 2] * .114) * alpha;
  }
  const maskedBlur = spread => {
    const radius = Math.max(1, Math.round(spread * unit));
    const density = boxBlur(support, width, height, radius);
    const result = boxBlur(luminance, width, height, radius);
    for (let i = 0; i < size; i++) result[i] = density[i] > .025 ? result[i] / density[i] : 250;
    return result;
  };
  const edges = maskedBlur(1.26 + smoothing * 1.38);
  const forms = maskedBlur(4.65 + smoothing * 2.35);
  const volumes = maskedBlur(9.80 + smoothing * 3.30);
  const histogram = new Uint32Array(256);
  let samples = 0;
  for (let i = 0; i < size; i++) {
    if (support[i] < .98 || distance[i] < 2) continue;
    histogram[Math.round(forms[i])]++;
    samples++;
  }
  const valueAt = fraction => {
    if (!samples) return 210;
    const target = samples * fraction;
    let total = 0;
    for (let level = 0; level < 256; level++) {
      total += histogram[level];
      if (total >= target) return level;
    }
    return 255;
  };
  return {
    width, height, unit, distance, support, edges, forms, volumes,
    bright: valueAt(.91), dark: valueAt(.07),
  };
}

function plateStructure(field, style) {
  const { width, height, unit, distance, edges, bright, dark } = field;
  const size = width * height;
  const magnitude = new Float32Array(size);
  const directions = new Uint8Array(size);
  const detail = style.detail / 100;
  const step = Math.max(1, Math.round(1.46 * unit));
  const search = Math.max(2, Math.round(3.15 * unit));
  const strong = lerp(9.6, 4.3, detail) * clamp((bright - dark) / 96, .72, 1.30);
  const weak = strong * .53;
  for (let y = step; y < height - step; y++) {
    for (let x = step; x < width - step; x++) {
      const i = y * width + x;
      if (distance[i] < 5 || distance[i - step] < 2 || distance[i + step] < 2
        || distance[i - step * width] < 2 || distance[i + step * width] < 2) continue;
      const dx = (edges[i + step] - edges[i - step]) / 2;
      const dy = (edges[i + step * width] - edges[i - step * width]) / 2;
      magnitude[i] = Math.hypot(dx, dy);
      if (Math.abs(dx) > Math.abs(dy) * 2.35) directions[i] = 0;
      else if (Math.abs(dy) > Math.abs(dx) * 2.35) directions[i] = 1;
      else directions[i] = dx * dy >= 0 ? 2 : 3;
    }
  }
  const path = new Float32Array(size);
  const offsets = [1, width, width + 1, width - 1];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const value = magnitude[i];
      if (value < weak) continue;
      const delta = offsets[directions[i]];
      if (value < magnitude[i - delta] || value <= magnitude[i + delta]) continue;
      const interior = x >= search && x < width - search && y >= search && y < height - search;
      const far = delta * search;
      if (interior && Math.max(magnitude[i - far], magnitude[i + far]) > value * 1.12) continue;
      path[i] = value;
    }
  }
  const structure = new Float32Array(size);
  const visited = new Uint8Array(size);
  const queue = new Int32Array(size);
  const minLength = Math.max(8, Math.round(unit * lerp(24, 9, detail)));
  const lineWeight = style.weight / 100;
  const spread = unit * (.49 + lineWeight * .62);
  const radius = Math.max(1, Math.ceil(spread * 1.55));
  const neighbors = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1];
  for (let origin = 0; origin < size; origin++) {
    if (!path[origin] || visited[origin]) continue;
    queue[0] = origin;
    visited[origin] = 1;
    let length = 1;
    let peak = 0;
    for (let front = 0; front < length; front++) {
      const point = queue[front];
      peak = Math.max(peak, path[point]);
      for (const delta of neighbors) {
        const other = point + delta;
        if (!path[other] || visited[other]) continue;
        visited[other] = 1;
        queue[length++] = other;
      }
    }
    if (peak < strong || length < minLength) continue;
    for (let item = 0; item < length; item++) {
      const point = queue[item];
      const x = point % width;
      const y = Math.floor(point / width);
      const strength = clamp((path[point] - weak) / (strong * 2.45));
      const deposit = (.34 + strength * .60) * (.41 + lineWeight * .70);
      for (let yy = Math.max(0, y - radius); yy <= Math.min(height - 1, y + radius); yy++) {
        for (let xx = Math.max(0, x - radius); xx <= Math.min(width - 1, x + radius); xx++) {
          const target = yy * width + xx;
          const fraction = ((xx - x) ** 2 + (yy - y) ** 2) / (spread * spread);
          structure[target] = Math.max(structure[target], deposit * Math.exp(-fraction));
        }
      }
    }
  }
  return structure;
}

function graphiteStroke(context, x, y, dx, dy, start, end, thickness, bend, pigment, opacity) {
  const span = end - start;
  const firstX = x + dx * start;
  const firstY = y + dy * start;
  const nx = -dy;
  const ny = dx;
  const cx = dx * span;
  const cy = dy * span;
  context.fillStyle = `rgba(${pigment.join(',')}, ${opacity})`;
  context.beginPath();
  context.moveTo(firstX, firstY);
  context.bezierCurveTo(
    firstX + cx * .27 + nx * (bend * .79 + thickness * .74),
    firstY + cy * .27 + ny * (bend * .79 + thickness * .74),
    firstX + cx * .73 + nx * (bend + thickness * .61),
    firstY + cy * .73 + ny * (bend + thickness * .61),
    firstX + cx, firstY + cy,
  );
  context.bezierCurveTo(
    firstX + cx * .76 + nx * (bend - thickness * .56),
    firstY + cy * .76 + ny * (bend - thickness * .56),
    firstX + cx * .26 + nx * (bend * .79 - thickness * .48),
    firstY + cy * .26 + ny * (bend * .79 - thickness * .48),
    firstX, firstY,
  );
  context.closePath();
  context.fill();
}

function hatchPlate(context, field, tones, style, pencils, settings, pass) {
  const { width, height, unit, support, distance } = field;
  const dx = Math.cos(settings.angle);
  const dy = Math.sin(settings.angle);
  const nx = -dy;
  const ny = dx;
  const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
  const across = corners.map(([x, y]) => x * nx + y * ny);
  const along = corners.map(([x, y]) => x * dx + y * dy);
  const limit = Math.max(...across);
  const first = Math.min(...along);
  const last = Math.max(...along);
  const step = Math.max(.85, unit * 1.28);
  const weight = style.weight / 100;
  const detail = style.detail / 100;
  const seed = 169 + pass * 51;
  let acrossRow = Math.min(...across) + unit * 1.1;
  let row = 0;
  while (acrossRow < limit) {
    const originX = nx * acrossRow;
    const originY = ny * acrossRow;
    const rowPressure = grain(row, seed, 7);
    const threshold = settings.threshold + (rowPressure - .5) * .112 - detail * .035;
    let start = null;
    let toneSum = 0;
    let samples = 0;
    let segment = 0;
    let gapUntil = first;
    let lengthLimit = unit * lerp(12, 39, grain(row, segment, seed));
    for (let point = first; point <= last + step; point += step) {
      const x = Math.round(originX + dx * point);
      const y = Math.round(originY + dy * point);
      const inFrame = x >= 0 && x < width && y >= 0 && y < height;
      const index = y * width + x;
      const tone = inFrame && support[index] > .73 && distance[index] > 1.65 ? tones[index] : 0;
      const eligible = tone > threshold && point < last;
      if (eligible && start === null && point >= gapUntil) start = point;
      if (start === null) continue;
      const full = point - start >= lengthLimit;
      if (eligible && !full) {
        toneSum += tone;
        samples++;
        continue;
      }
      if (samples > 0 && point - start >= 4.7 * unit) {
        const average = toneSum / samples;
        const deposit = clamp((average - threshold) / (1 - threshold));
        const thickness = unit * (.49 + weight * .78 + rowPressure * .28) * (pass ? .71 : 1);
        const opacity = (.13 + deposit * .42) * (.58 + weight * .70) * settings.opacity;
        const center = (start + point) / 2;
        const mx = clamp(Math.round(originX + dx * center), 1, Math.max(1, width - 2));
        const my = clamp(Math.round(originY + dy * center), 1, Math.max(1, height - 2));
        const bendSeed = grain(row, segment, seed + 72) - .5;
        let curvature = bendSeed * 5.6 * unit;
        if (width > 3 && height > 3) {
          const middle = my * width + mx;
          const gx = field.forms[middle + 1] - field.forms[middle - 1];
          const gy = field.forms[middle + width] - field.forms[middle - width];
          curvature += clamp((gx * nx + gy * ny) / 16, -.9, .9) * unit;
        }
        curvature = clamp(curvature, -.20 * (point - start), .20 * (point - start));
        const pigment = pass ? pencils[2] : pencils[average > .53 ? 1 : 0];
        graphiteStroke(context, originX, originY, dx, dy, start, point - step * .20,
          thickness, curvature, pigment, opacity);
      }
      segment++;
      gapUntil = full ? point + unit * lerp(1.7, 7.3, grain(row, segment, seed + 9)) : point;
      lengthLimit = unit * lerp(12, 39, grain(row, segment, seed));
      start = null;
      toneSum = 0;
      samples = 0;
    }
    acrossRow += settings.spacing * unit * lerp(.69, 1.38, grain(row, seed, 29));
    row++;
  }
}

function anatomyPlateRaster(layers, style, scale) {
  const field = plateField(layers, style, scale);
  const { width, height, distance, support, forms, volumes, bright, dark } = field;
  const structure = plateStructure(field, style);
  const surface = canvas(width, height);
  const context = surface.getContext('2d');
  const pixels = context.createImageData(width, height);
  const outline = canvas(width, height);
  const outlineContext = outline.getContext('2d');
  const lines = outlineContext.createImageData(width, height);
  const hatching = canvas(width, height);
  const hatchContext = hatching.getContext('2d');
  const matte = canvas(width, height);
  const matteContext = matte.getContext('2d');
  const silhouette = matteContext.createImageData(width, height);
  const hatchTones = new Float32Array(support.length);
  const pencils = platePencils(style);
  const washes = [PLATE_PAPER, ...pencils.map((pigment, index) =>
    pigment.map((value, channel) => lerp(PLATE_PAPER[channel], value, [.27, .39, .38][index])))];
  const lineWeight = style.weight / 100;
  const formShading = style.shade / 100;
  const detail = style.detail / 100;
  const span = Math.max(48, bright - dark);
  const widthInk = .61 + lineWeight * .96;
  for (let i = 0; i < support.length; i++) {
    const index = i * 4;
    const edge = distance[i];
    const coverage = support[i];
    const tone = Math.max(0, (bright - lerp(volumes[i], forms[i], .63 - detail * .27)) / span);
    hatchTones[i] = clamp(tone);
    const group = clamp(tone * 2.92, 0, washes.length - 1);
    const level = Math.min(washes.length - 2, Math.floor(group));
    const transition = clamp((group - level - .19) / .64);
    const fade = transition * transition * (3 - 2 * transition);
    const dryWidth = widthInk * (.73 + clamp(tone) * .38);
    const contour = Math.exp(-(((edge - .21) / dryWidth) ** 2)) *
      clamp((lineWeight * .84 + .36) * (.72 + clamp(tone) * .36));
    const fold = clamp((volumes[i] - forms[i] - 3.7) / 44, 0, .13) * (.62 + detail * .61);
    const body = Math.max(structure[i] * clamp((edge - 3.5) / 4.2), fold * clamp(edge / 3.2)) * .81;
    const line = Math.max(contour, body);
    for (let channel = 0; channel < 3; channel++) {
      const fill = lerp(washes[level][channel], washes[level + 1][channel], fade);
      const page = lerp(255, fill, coverage * (1 - (1 - formShading) ** 2));
      pixels.data[index + channel] = Math.round(page);
      lines.data[index + channel] = pencils[2][channel];
    }
    pixels.data[index + 3] = 255;
    lines.data[index + 3] = Math.round(255 * line);
    silhouette.data[index + 3] = Math.round(255 * coverage);
  }
  context.putImageData(pixels, 0, 0);
  for (const [pass, settings] of PLATE_HATCH.entries()) {
    hatchPlate(hatchContext, field, hatchTones, style, pencils, settings, pass);
  }
  matteContext.putImageData(silhouette, 0, 0);
  hatchContext.globalCompositeOperation = 'destination-in';
  hatchContext.drawImage(matte, 0, 0);
  context.drawImage(hatching, 0, 0);
  outlineContext.putImageData(lines, 0, 0);
  context.drawImage(outline, 0, 0);
  return surface;
}

function tintPlateSketch(sketch, pencil) {
  const tinted = canvas(sketch.width, sketch.height);
  const context = tinted.getContext('2d');
  context.drawImage(sketch, 0, 0);
  const pixels = context.getImageData(0, 0, tinted.width, tinted.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i + 3] = 255 - pixels.data[i];
    pixels.data[i] = pencil[0];
    pixels.data[i + 1] = pencil[1];
    pixels.data[i + 2] = pencil[2];
  }
  context.putImageData(pixels, 0, 0);
  return tinted;
}

function combinePlateAndSketch(plate, sketch, opacity) {
  if (!sketch || opacity === 0) return plate;
  const combined = canvas(plate.width, plate.height);
  const context = combined.getContext('2d');
  context.drawImage(plate, 0, 0);
  context.globalAlpha = opacity / 100;
  context.drawImage(sketch, 0, 0);
  return combined;
}
