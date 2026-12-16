// Imported files are decoded and processed locally. Only working rasters are
// scaled down for very large files. The export retains the source dimensions.
const localCache = new Map();
const localLimit = 3;
const externalCutouts = new WeakMap();
const hocSources = new Map();

async function openLocalImage(file) {
  const url = URL.createObjectURL(file);
  try {
    return await decode(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readLocalAsset(file, id, label) {
  const image = await openLocalImage(file);
  return { id, label, file, w: image.naturalWidth, h: image.naturalHeight };
}

function originalSource(asset) {
  if (asset.file) return openLocalImage(asset.file);
  if (!hocSources.has(asset.id)) {
    const pending = decode(asset.source).then(image => {
      asset.w = image.naturalWidth;
      asset.h = image.naturalHeight;
      return image;
    }).catch(error => {
      hocSources.delete(asset.id);
      throw error;
    });
    hocSources.set(asset.id, pending);
  }
  return hocSources.get(asset.id);
}

function boxBlur(values, width, height, radius) {
  if (!radius) return values;
  const horizontal = new Float32Array(values.length);
  const vertical = new Float32Array(values.length);
  const divisor = 1 / (2 * radius + 1);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += values[row + clamp(k, 0, width - 1)];
    for (let x = 0; x < width; x++) {
      horizontal[row + x] = sum * divisor;
      sum += values[row + Math.min(width - 1, x + radius + 1)] - values[row + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += horizontal[clamp(k, 0, height - 1) * width + x];
    for (let y = 0; y < height; y++) {
      vertical[y * width + x] = sum * divisor;
      sum += horizontal[Math.min(height - 1, y + radius + 1) * width + x] -
        horizontal[Math.max(0, y - radius) * width + x];
    }
  }
  return vertical;
}

function localMarks(pixels, width, height, unit) {
  const size = width * height;
  const gray = new Float32Array(size);
  const histogram = new Uint32Array(256);
  let visiblePixels = 0;
  for (let i = 0; i < size; i++) {
    const offset = 4 * i;
    const alpha = pixels[offset + 3] / 255;
    const value = (pixels[offset] * .299 + pixels[offset + 1] * .587 + pixels[offset + 2] * .114) / 255;
    gray[i] = lerp(1, value, alpha);
    if (alpha >= .5) {
      histogram[Math.round(gray[i] * 255)]++;
      visiblePixels++;
    }
  }
  const percentile = fraction => {
    let count = 0;
    for (let i = 0; i < histogram.length; i++) {
      count += histogram[i];
      if (count >= visiblePixels * fraction) return i / 255;
    }
    return 1;
  };
  const low = percentile(.09);
  const high = percentile(.88);
  const range = Math.max(.15, high - low);
  const fine = boxBlur(gray, width, height, Math.max(1, Math.round(unit)));
  const local = boxBlur(fine, width, height, Math.max(2, Math.round(3 * unit)));
  const broad = boxBlur(local, width, height, Math.max(3, Math.round(7 * unit)));
  const fineInk = new Float32Array(size);
  const fold = new Uint8Array(size);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      fineInk[i] = clamp((1 - (fine[i] + .07) / (local[i] + .07) - .009) * 6.4, 0, .84);
      const dx = (local[row + Math.min(width - 1, x + 1)] - local[row + Math.max(0, x - 1)]) / 2;
      const dy = (local[Math.min(height - 1, y + 1) * width + x] - local[Math.max(0, y - 1) * width + x]) / 2;
      const line = Math.max(0, 1 - (local[i] + .075) / (broad[i] + .075) - .018) * 3.1;
      fold[i] = Math.round(255 * clamp(line + Math.max(0, Math.hypot(dx, dy) - .012) * 1.65, 0, .72));
    }
  }
  const gentle = boxBlur(fineInk, width, height, Math.max(1, Math.round(1.6 * unit)));
  const marks = canvas(width, height);
  const context = marks.getContext('2d');
  const colors = context.createImageData(width, height);
  for (let i = 0; i < size; i++) {
    const offset = 4 * i;
    colors.data[offset] = Math.round(255 * fineInk[i]);
    colors.data[offset + 1] = Math.round(255 * gentle[i]);
    const tone = clamp((clamp((high - broad[i]) / range) - .18) / .82);
    colors.data[offset + 2] = Math.round(255 * tone ** 1.4);
    colors.data[offset + 3] = 255;
  }
  context.putImageData(colors, 0, 0);
  return { marks, fold };
}

function getBorderSamples(pixels, width, height) {
  const samples = [];
  const edgeSample = (x, y) => {
    const offset = (y * width + x) * 4;
    if (pixels[offset + 3] < 225) return;
    samples.push([pixels[offset], pixels[offset + 1], pixels[offset + 2]]);
  };
  for (let step = 0; step < 48; step++) {
    const x = Math.round(step * (width - 1) / 47);
    const y = Math.round(step * (height - 1) / 47);
    edgeSample(x, 0);
    edgeSample(x, height - 1);
    edgeSample(0, y);
    edgeSample(width - 1, y);
  }
  return samples;
}

function autoCutout(pixels, width, height, initial) {
  const samples = getBorderSamples(pixels, width, height);
  if (samples.length < 20) return initial;
  const colorDelta = (r, g, b, sample) =>
    (r - sample[0]) ** 2 + (g - sample[1]) ** 2 + (b - sample[2]) ** 2;
  const coreDistance = 32 ** 2;
  const anchors = samples.map(sample => ({
    sample,
    count: samples.reduce((sum, [r, g, b]) =>
      sum + (colorDelta(r, g, b, sample) <= coreDistance ? 1 : 0), 0),
  })).sort((a, b) => b.count - a.count);
  if (anchors[0].count < samples.length * .22) return initial;
  const dominant = anchors[0].sample;
  const tolerance = 54 ** 2;
  const mask = initial.slice();
  const visited = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  let end = 0;
  const enter = i => {
    if (visited[i]) return;
    visited[i] = 1;
    const offset = 4 * i;
    if (!initial[i] || colorDelta(pixels[offset], pixels[offset + 1], pixels[offset + 2], dominant) <= tolerance) {
      queue[end++] = i;
      mask[i] = 0;
    }
  };
  for (let x = 0; x < width; x++) {
    enter(x);
    enter((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enter(y * width);
    enter(y * width + width - 1);
  }
  for (let start = 0; start < end; start++) {
    const index = queue[start];
    const x = index % width;
    if (x > 0) enter(index - 1);
    if (x < width - 1) enter(index + 1);
    if (index >= width) enter(index - width);
    if (index < mask.length - width) enter(index + width);
  }
  const visible = mask.reduce((sum, pixel) => sum + pixel, 0);
  return visible >= mask.length * .025 ? mask : initial;
}

function maskDistances(mask, width, height, unit) {
  const distanceTo = value => {
    const distance = Float32Array.from(mask, item => item === value ? 0 : 18 * unit);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (x) distance[i] = Math.min(distance[i], distance[i - 1] + 1);
        if (y) {
          distance[i] = Math.min(distance[i], distance[i - width] + 1);
          if (x) distance[i] = Math.min(distance[i], distance[i - width - 1] + Math.SQRT2);
          if (x + 1 < width) distance[i] = Math.min(distance[i], distance[i - width + 1] + Math.SQRT2);
        }
      }
    }
    for (let y = height - 1; y >= 0; y--) {
      for (let x = width - 1; x >= 0; x--) {
        const i = y * width + x;
        if (x + 1 < width) distance[i] = Math.min(distance[i], distance[i + 1] + 1);
        if (y + 1 < height) {
          distance[i] = Math.min(distance[i], distance[i + width] + 1);
          if (x) distance[i] = Math.min(distance[i], distance[i + width - 1] + Math.SQRT2);
          if (x + 1 < width) distance[i] = Math.min(distance[i], distance[i + width + 1] + Math.SQRT2);
        }
      }
    }
    return distance;
  };
  const inward = distanceTo(0);
  const outward = distanceTo(1);
  for (let i = 0; i < mask.length; i++) inward[i] -= outward[i];
  return inward;
}

function shapeLayer(mask, fold, width, height, unit) {
  const layer = canvas(width, height);
  const context = layer.getContext('2d');
  const colors = context.createImageData(width, height);
  const opaque = !mask.includes(0);
  const distances = opaque ? null : maskDistances(mask, width, height, unit);
  const precise = opaque ? null : boxBlur(distances, width, height, Math.floor(.8 * unit));
  const smooth = opaque ? null : boxBlur(distances, width, height, Math.max(1, Math.round(3 * unit)));
  for (let i = 0; i < mask.length; i++) {
    const offset = i * 4;
    colors.data[offset] = opaque ? 255 : Math.round(255 * clamp(.5 + precise[i] / (24 * unit)));
    colors.data[offset + 1] = opaque ? 255 : Math.round(255 * clamp(.5 + smooth[i] / (24 * unit)));
    colors.data[offset + 2] = fold?.[i] ?? 0;
    colors.data[offset + 3] = 255;
  }
  context.putImageData(colors, 0, 0);
  return layer;
}

async function prepareSource(asset) {
  const source = await originalSource(asset);
  const ratio = Math.min(1, 2600 / Math.max(asset.w, asset.h), Math.sqrt(3200000 / (asset.w * asset.h)));
  const width = Math.max(1, Math.round(asset.w * ratio));
  const height = Math.max(1, Math.round(asset.h * ratio));
  const surface = canvas(width, height);
  const context = surface.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[4 * i + 3] >= 100 ? 1 : 0;
  if (asset.mask) {
    const savedMask = await decode(asset.mask);
    const maskSurface = canvas(width, height);
    const maskContext = maskSurface.getContext('2d');
    maskContext.drawImage(savedMask, 0, 0, width, height);
    const encoded = maskContext.getImageData(0, 0, width, height).data;
    for (let i = 0; i < alpha.length; i++) alpha[i] &= Number(encoded[4 * i] >= 128);
  }
  const unit = clamp(Math.min(width, height) / 370, .6, 2.4);
  return { width, height, surface, pixels, alpha, unit, ink: null, outlines: new Map(), cutout: null };
}

async function sourceLayers(asset, auto, includeInk) {
  let prepared = localCache.get(asset.id);
  if (prepared) localCache.delete(asset.id);
  else prepared = prepareSource(asset);
  localCache.set(asset.id, prepared);
  if (localCache.size > localLimit) localCache.delete(localCache.keys().next().value);
  try {
    const data = await prepared;
    if (includeInk && !data.ink) data.ink = localMarks(data.pixels, data.width, data.height, data.unit);
    const fold = includeInk ? data.ink.fold : null;
    const key = `${auto}:${includeInk}`;
    if (!data.outlines.has(key)) {
      if (auto && !data.cutout) data.cutout = autoCutout(data.pixels, data.width, data.height, data.alpha);
      data.outlines.set(key, shapeLayer(auto ? data.cutout : data.alpha, fold, data.width, data.height, data.unit));
    }
    return [data.outlines.get(key), includeInk ? data.ink.marks : null, data.surface];
  } catch (error) {
    if (localCache.get(asset.id) === prepared) localCache.delete(asset.id);
    throw error;
  }
}

async function withExternalCutout(layers, config) {
  if (!externalCutouts.has(config)) externalCutouts.set(config, new WeakMap());
  const variants = externalCutouts.get(config);
  const geometry = layers[0];
  if (!variants.has(geometry)) {
    const pending = (async () => {
      const { width, height } = layers[0];
      const maskImage = await openLocalImage(config.file);
      const layer = canvas(width, height);
      const context = layer.getContext('2d', { willReadFrequently: true });
      context.imageSmoothingQuality = 'high';
      context.drawImage(maskImage, 0, 0, width, height);
      const values = context.getImageData(0, 0, width, height).data;
      const size = width * height;
      let transparency = 0;
      for (let i = 3; i < values.length; i += 4) {
        if (values[i] < 235) transparency++;
      }
      const useAlpha = transparency > size * .01;
      const mask = new Uint8Array(size);
      context.drawImage(layers[0], 0, 0);
      const previous = context.getImageData(0, 0, width, height);
      const fold = new Uint8Array(size);
      for (let i = 0; i < size; i++) {
        const offset = i * 4;
        const luma = values[offset] * .299 + values[offset + 1] * .587 + values[offset + 2] * .114;
        const keep = (useAlpha ? values[offset + 3] : luma) >= 128;
        mask[i] = Number(config.invert ? !keep : keep);
        fold[i] = previous.data[offset + 2];
      }
      const unit = clamp(Math.min(width, height) / 370, .6, 2.4);
      const outline = shapeLayer(mask, fold, width, height, unit);
      const next = outline.getContext('2d').getImageData(0, 0, width, height);
      for (let offset = 0; offset < next.data.length; offset += 4) {
        next.data[offset] = Math.min(next.data[offset], previous.data[offset]);
        next.data[offset + 1] = Math.min(next.data[offset + 1], previous.data[offset + 1]);
      }
      context.putImageData(next, 0, 0);
      return layer;
    })();
    variants.set(geometry, pending);
    pending.catch(() => variants.delete(geometry));
  }
  return [await variants.get(geometry), layers[1], layers[2]];
}

function connectedInkRegion(source, point) {
  const scale = Math.min(1, 420 / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const surface = canvas(width, height);
  const context = surface.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height).data;
  const index = Math.min(height - 1, Math.floor(point.y * height)) * width
    + Math.min(width - 1, Math.floor(point.x * width));
  const lightness = i => {
    const offset = i * 4;
    const luminance = data[offset] * .299 + data[offset + 1] * .587 + data[offset + 2] * .114;
    return lerp(255, luminance, data[offset + 3] / 255);
  };
  const initial = lightness(index);
  const visible = new Uint8Array(width * height);
  const visited = new Uint8Array(visible.length);
  const queue = new Int32Array(visible.length);
  let end = 0;
  const enter = (i, from) => {
    if (visited[i]) return;
    const gray = lightness(i);
    if (Math.abs(gray - initial) > 47 || Math.abs(gray - from) > 31) return;
    visited[i] = 1;
    visible[i] = 1;
    queue[end++] = i;
  };
  enter(index, initial);
  for (let start = 0; start < end; start++) {
    const i = queue[start];
    const from = lightness(i);
    const x = i % width;
    if (x > 0) enter(i - 1, from);
    if (x < width - 1) enter(i + 1, from);
    if (i >= width) enter(i - width, from);
    if (i < visible.length - width) enter(i + width, from);
  }
  const runs = [];
  for (let row = 0; row < visible.length; row += width) {
    let start = row;
    while (start < row + width) {
      if (!visible[start]) { start++; continue; }
      let endRun = start + 1;
      while (endRun < row + width && visible[endRun]) endRun++;
      runs.push([start, endRun - start]);
      start = endRun;
    }
  }
  return { mode: 'region', width, height, runs };
}
