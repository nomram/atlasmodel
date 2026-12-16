// The same physical pencil box is available for every image. Reducing the
// count takes pencils from the end of the box; paper remains the base color.
const PENCIL_BOX = [
  ['Charcoal', 37, 34, 39], ['Burnt sienna', 157, 83, 58], ['Yellow ochre', 197, 149, 75],
  ['Sepia', 88, 59, 49], ['Carmine', 169, 50, 67], ['Indigo', 54, 75, 120],
  ['Sap green', 83, 114, 66], ['Slate', 111, 121, 132], ['Peach', 224, 153, 114],
  ['Umber', 121, 87, 67], ['Ultramarine', 68, 96, 168], ['Crimson lake', 193, 72, 98],
  ['Olive', 126, 128, 69], ['Turquoise', 58, 135, 148], ['Violet', 114, 80, 137],
  ['Golden yellow', 236, 186, 57], ['Soft pink', 222, 141, 156], ['Terracotta', 198, 104, 78],
  ['Raw sienna', 178, 123, 80], ['Pine green', 46, 99, 85], ['Sky blue', 117, 170, 212],
  ['Orange', 228, 129, 58], ['Warm gray', 156, 142, 131], ['Cerise', 174, 76, 134],
];
const PENCIL_PAPER = [254, 252, 247];
const COLOR_WEIGHT = [0.96, 1.16, 0.87];
const BRUSH_PRESETS = {
  natural: { label: 'Natural Brush', sizes: [15, 8.8, 4.65], marks: [.36, .51, .38], bristle: 1, tooth: 1 },
  dry: { label: 'Dry Brush', sizes: [18, 9.0, 4.8], marks: [.51, .63, .42], bristle: 1.68, tooth: .48 },
  watercolor: { label: 'Watercolor', sizes: [23, 12.5, 6.8], marks: [.27, .33, .24], bristle: .28, tooth: .40 },
  ink: { label: 'Ink Wash', sizes: [24, 11.5, 6.3], marks: [.30, .45, .26], bristle: .21, tooth: .16 },
  gouache: { label: 'Gouache', sizes: [25, 13.5, 6.6], marks: [.60, .65, .49], bristle: .54, tooth: .29 },
  oilGlaze: { label: 'Glazed Oil', group: 'Oil paint', sizes: [25, 13, 5.2],
    marks: [.30, .42, .38], bristle: .55, tooth: .22, oil: .36, width: 1.06, ridge: .13 },
  oilAllaPrima: { label: 'Alla Prima Oil', group: 'Oil paint', sizes: [27, 14, 6.6],
    marks: [.59, .66, .52], bristle: .87, tooth: .32, oil: .67, width: 1.23, ridge: .39 },
  oilImpasto: { label: 'Impasto Oil', group: 'Oil paint', sizes: [33, 17.5, 8.3],
    marks: [.73, .72, .62], bristle: 1.09, tooth: .23, oil: 1, width: 1.54, ridge: .91 },
  manga: { label: 'Manga', group: 'Manga and comics' },
  mangaLine: { label: 'Manga Line Art', group: 'Manga and comics', graphic: {
    ink: [24, 25, 28], tones: [[255, 255, 255]], width: .80, outline: .98, interior: 1.0, detail: 10,
  } },
  mangaInk: { label: 'Manga Brush Ink', group: 'Manga and comics', graphic: {
    ink: [16, 16, 19], tones: [[255, 255, 255], [246, 246, 245], [29, 29, 32], [16, 16, 19]],
    width: 1.54, outline: 1, interior: 1.24, contrast: 1.14, warmup: .83,
  } },
  mangaHatch: { label: 'Manga Hatching', group: 'Manga and comics', graphic: {
    ink: [28, 27, 30], tones: [[255, 255, 255], [253, 253, 251], [244, 244, 242]],
    width: 1.06, outline: .96, interior: 1.0, hatch: true,
  } },
  mangaColor: { label: 'Manga Limited Color', group: 'Manga and comics', graphic: {
    ink: [48, 34, 55], tones: [[255, 247, 224], [244, 211, 171], [213, 147, 132], [148, 101, 125], [69, 54, 80]],
    width: 1.07, outline: .96, interior: .98, contrast: .97,
  } },
  cel: { label: 'Cel Shading', group: 'Manga and comics' },
  duotone: { label: 'Duotone Print', group: 'Print', graphic: {
    ink: [27, 54, 60], tones: [[253, 248, 229], [232, 161, 130], [211, 106, 84], [54, 91, 94], [27, 54, 60]],
    width: 1.19, outline: .90, interior: .62, contrast: 1.06, warmup: .81,
  } },
};
const PENCIL_PRESETS = {
  three: { label: 'Three-Pencil Study' },
  fine: { label: 'Fine Colored Pencil', sharpness: 1.24, texture: .57, marks: .93, spacing: .71, length: .62, tip: .64, contour: .21 },
  burnished: { label: 'Burnished Color', mass: 1.14, sharpness: .66, texture: .22, marks: .19, spacing: 1.2 },
  dryGrain: { label: 'Dry Grain', mass: .83, texture: 1.84, marks: 1.34, spacing: .89, length: .73, tip: 1.23 },
  hatching: { label: 'Layered Hatching', mass: .58, texture: .44, marks: 1.69, spacing: .75, length: 1.87, tip: .87, cross: true, contour: .22 },
  loose: { label: 'Loose Color Study', mass: .59, sharpness: .72, texture: .62, marks: 1.47, spacing: 1.72, length: 1.65, tip: 1.14, contour: .26 },
  contour: { label: 'Contour Pencil', mass: .15, sharpness: .93, texture: .18, marks: .49, spacing: 1.41, length: 1.18, tip: .82, contour: .91 },
  pastel: { label: 'Pastel Pencil', group: 'Chalk and pastel', palette: 'pastel', mass: .78, sharpness: .64, texture: 1.23, marks: .83, spacing: 1.18, tip: 1.48 },
  conte: { label: 'Conté Crayon', group: 'Chalk and pastel', tint: [105, 61, 43], mass: .89, sharpness: .82, texture: 1.39, marks: 1.42, spacing: 1.26, length: 1.49, tip: 1.45, contour: .54 },
  graphite: { label: 'Graphite', group: 'Graphite and charcoal', tint: [40, 42, 43], mass: .91, texture: .80, marks: 1.04, spacing: .91, tip: .80, contour: .30 },
  softGraphite: { label: 'Soft Graphite', group: 'Graphite and charcoal', tint: [47, 49, 54], mass: .72, sharpness: .56, texture: .46, marks: .65, spacing: 1.03, tip: 1.17 },
  charcoal: { label: 'Charcoal', group: 'Graphite and charcoal', tint: [24, 23, 24], mass: 1.19, sharpness: .68, texture: 2.12, marks: 1.69, spacing: 1.23, length: 1.47, tip: 1.73, contour: .40 },
  sepia: { label: 'Sepia Study', group: 'Single-hue studies', tint: [96, 53, 29], mass: .85, texture: .87, marks: 1.20, spacing: .97, length: 1.28, contour: .38 },
  sanguine: { label: 'Sanguine', group: 'Single-hue studies', tint: [156, 63, 48], mass: .94, texture: 1.22, marks: 1.39, spacing: .94, length: 1.38, tip: 1.24, contour: .27 },
  blue: { label: 'Blue Pencil', group: 'Single-hue studies', tint: [38, 77, 137], mass: .76, texture: .72, marks: 1.16, spacing: .91, tip: .84, contour: .62 },
};
const PENCIL_GRADES = [1, .61, .28, .84, .45, .16, .95, .73, .54, .34, .21, .11,
  .90, .78, .67, .59, .50, .41, .31, .26, .19, .14, .09, .06];

function grain(x, y, seed = 0) {
  let value = Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca77) ^ Math.imul(seed | 0, 0x27d4eb2d);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function colorMediaInput(layers, style, scale) {
  const width = Math.max(1, Math.round(layers[0].width * scale));
  const height = Math.max(1, Math.round(layers[0].height * scale));
  const unit = clamp(Math.min(width, height) / 405, .6, 3.4);
  const source = pixelsFor(layers[2], width, height, 'art-source');
  const geometry = pixelsFor(layers[0], width, height, 'art-geometry');
  const count = width * height;
  const alpha = new Float32Array(count);
  const distance = new Float32Array(count);
  const vectors = Array.from({ length: 3 }, () => new Float32Array(count));
  const soft = style.smooth / 100;
  for (let i = 0; i < count; i++) {
    const offset = i * 4;
    const edge = (lerp(geometry[offset], geometry[offset + 1], soft) - 127.5) * (24 / 255);
    distance[i] = edge;
    const coverage = clamp(.53 + edge / (1.3 + soft * .85)) * source[offset + 3] / 255;
    alpha[i] = coverage;
    for (let channel = 0; channel < 3; channel++) vectors[channel][i] = source[offset + channel] * coverage;
  }
  const filtered = radiusValue => {
    const radius = Math.max(1, Math.round(radiusValue * unit));
    const density = boxBlur(alpha, width, height, radius);
    return vectors.map(channel => {
      const smooth = boxBlur(channel, width, height, radius);
      for (let i = 0; i < count; i++) {
        smooth[i] = density[i] > .025 ? smooth[i] / density[i] : 250;
      }
      return smooth;
    });
  };
  const fine = filtered(.83);
  const medium = filtered(2.6);
  const base = filtered(6.6);
  const detail = style.detail / 100;
  for (let i = 0; i < count; i++) {
    const offset = i * 4;
    const retain = clamp(detail * .62 + .18);
    for (let channel = 0; channel < 3; channel++) {
      fine[channel][i] = lerp(fine[channel][i], source[offset + channel], retain);
    }
  }
  const luminance = new Float32Array(count);
  for (let i = 0; i < count; i++) luminance[i] = medium[0][i] * .299 + medium[1][i] * .587 + medium[2][i] * .114;
  return { width, height, unit, alpha, distance, fine, medium, base, luminance };
}

function strokeDirection(field, x, y, spacing, pass) {
  const { width, height, luminance } = field;
  const delta = Math.max(1, Math.round(spacing * .38));
  const top = Math.max(0, y - delta);
  const bottom = Math.min(height - 1, y + delta);
  const row = y * width;
  const left = Math.max(0, x - delta);
  const right = Math.min(width - 1, x + delta);
  const dx = luminance[row + right] - luminance[row + left];
  const dy = luminance[bottom * width + x] - luminance[top * width + x];
  const contrast = Math.hypot(dx, dy);
  if (contrast > 7 + pass * 2) return [Math.atan2(dy, dx) + Math.PI * .5, contrast];
  return [-.49 + Math.sin(x / width * 5 + y / height * 3) * .68
    + (grain(x, y, 95 + pass) - .5) * .50, contrast];
}

function paintStroke(context, x, y, angle, length, width, curl) {
  const dx = Math.cos(angle) * length / 2;
  const dy = Math.sin(angle) * length / 2;
  const nx = -Math.sin(angle) * width / 2;
  const ny = Math.cos(angle) * width / 2;
  context.beginPath();
  context.moveTo(x - dx + nx * .15, y - dy + ny * .15);
  context.bezierCurveTo(x - dx + nx * (1.05 + curl), y - dy + ny * (1.05 + curl),
    x + dx * .8 + nx * (1.11 + curl), y + dy * .8 + ny * (1.11 + curl),
    x + dx - nx * .12, y + dy - ny * .12);
  context.bezierCurveTo(x + dx - nx * .88, y + dy - ny * .88,
    x - dx * .62 - nx * (.86 - curl), y - dy * .62 - ny * (.86 - curl),
    x - dx + nx * .15, y - dy + ny * .15);
  context.fill();
}

function brushPigment(color, preset, shade, edge) {
  const [red, green, blue] = color;
  const value = red * .299 + green * .587 + blue * .114;
  if (preset === 'ink') {
    const darkness = clamp((245 - value) / 201);
    const band = darkness * 4;
    const level = Math.floor(band);
    const mixed = (level + clamp((band - level - .18) / .64)) / 4;
    const density = clamp(mixed * (.78 + shade * .24) + edge * .044);
    color[0] = lerp(253, 48, density);
    color[1] = lerp(251, 43, density);
    color[2] = lerp(245, 40, density);
  } else if (preset === 'watercolor') {
    const tint = .46 + .25 * clamp((225 - value) / 175) + shade * .19 + edge * .13;
    color[0] = lerp(255, red, tint);
    color[1] = lerp(253, green, tint);
    color[2] = lerp(248, blue, tint);
  } else if (preset === 'dry') {
    for (let channel = 0; channel < 3; channel++) {
      color[channel] = lerp(color[channel], Math.round(color[channel] / 16) * 16, .45);
    }
  } else if (preset === 'gouache') {
    const body = Math.round(value / 24) * 24;
    for (let channel = 0; channel < 3; channel++) {
      color[channel] = clamp(lerp(value, body, .60) + (color[channel] - value) * .78 + 5, 0, 255);
    }
  } else if (BRUSH_PRESETS[preset]?.oil) {
    const body = BRUSH_PRESETS[preset].oil;
    const depth = clamp((194 - value) / 160);
    const light = clamp((value - 130) / 113);
    const mixed = (value - 133) * (1.025 + shade * .12) + 133 - depth * (5.8 - body * 1.8);
    const grade = lerp(mixed, Math.round(mixed / 13) * 13, body * .20);
    const saturation = 1.04 + body * .12;
    color[0] = clamp(grade + (red - value) * saturation + 7 * light, 0, 255);
    color[1] = clamp(grade + (green - value) * saturation + 2.5 * light, 0, 255);
    color[2] = clamp(grade + (blue - value) * saturation - 2.0 * light - 4.1 * depth, 0, 255);
  }
  return color;
}

function brushPass(context, field, style, pass, name, preset) {
  const { width, height, unit, alpha, fine, medium, base } = field;
  const source = [base, medium, fine][pass];
  const step = Math.max(2, Math.round(unit * preset.sizes[pass]));
  const strength = style.weight / 100;
  const detail = style.detail / 100;
  const shade = style.shade / 100;
  for (let row = 0; row < height; row += step) {
    for (let column = 0; column < width; column += step) {
      const x = Math.min(width - 1, column + Math.floor(step * grain(column, row, pass * 2 + 11)));
      const y = Math.min(height - 1, row + Math.floor(step * grain(column, row, pass * 2 + 12)));
      const i = y * width + x;
      if (alpha[i] < .51) continue;
      const [flow, contrast] = strokeDirection(field, x, y, step, pass);
      const variation = grain(column, row, pass + 30);
      if (pass === 2 && contrast < 10 && variation > .32 + .38 * detail) continue;
      if (pass === 0 && contrast > 32) continue;
      const angle = flow + (variation - .5) * (pass === 0 ? .50 : .34);
      const length = step * (1.50 + variation * .90) * (1 - (preset.oil ?? 0) * .13);
      const strokeWidth = step * (contrast > 31 ? .44 : .72) * (.8 + strength * .4) * (preset.width ?? 1);
      const amount = preset.marks[pass] * (.21 + strength * 1.12);
      const pigmentShift = (grain(column, row, pass + 61) - .5) *
        (pass === 0 ? 14 : 11) * (.55 + strength * .65) * Math.max(.56, preset.bristle);
      const color = brushPigment(source.map(channel => clamp(channel[i] + pigmentShift, 0, 255)), name, shade, 0)
        .map(channel => Math.round(clamp(channel, 0, 255)));
      context.fillStyle = `rgba(${color.join(',')},${amount})`;
      paintStroke(context, x, y, angle, length, strokeWidth, variation - .5);

      if (pass < 2 && variation > Math.max(.26, .72 - preset.bristle * .22) && contrast < 29) {
        const bristleShift = step * .14;
        const tips = color.map(channel => Math.round(clamp(channel + (variation > .79 ? 10 : -11) * preset.bristle, 0, 255)));
        context.fillStyle = `rgba(${tips.join(',')},${amount * .39 * preset.bristle})`;
        paintStroke(context, x - Math.sin(angle) * bristleShift, y + Math.cos(angle) * bristleShift,
          angle + .055, length * .82, Math.max(.60, strokeWidth * .19), .14);
      }
      if (preset.ridge && pass < 2 && variation > .36 && contrast < 42) {
        const lift = preset.ridge * (.47 + strength * .53);
        const nx = Math.sin(angle) * strokeWidth * .30;
        const ny = -Math.cos(angle) * strokeWidth * .30;
        const highlight = color.map(channel => Math.round(lerp(channel, 255, .16 + .26 * lift)));
        const shadow = color.map(channel => Math.round(channel * (.91 - .13 * lift)));
        context.fillStyle = `rgba(${shadow.join(',')}, ${amount * lift * .40})`;
        paintStroke(context, x - nx, y - ny, angle + .028, length * .85, Math.max(.75, strokeWidth * .15), .22);
        context.fillStyle = `rgba(${highlight.join(',')}, ${amount * lift * .48})`;
        paintStroke(context, x + nx, y + ny, angle - .028, length * .72, Math.max(.75, strokeWidth * .13), -.12);
      }
    }
  }
}

function paintbrushRaster(layers, style, scale) {
  const name = style.brushPreset;
  const preset = BRUSH_PRESETS[name] ?? BRUSH_PRESETS.natural;
  if (name === 'manga' || name === 'cel') return comicBrushRaster(layers, style, scale, name);
  if (preset.graphic) return graphicBrushRaster(layers, style, scale, preset.graphic);
  const field = colorMediaInput(layers, style, scale);
  const { width, height, alpha, distance, fine, medium, base } = field;
  const surface = canvas(width, height);
  const context = surface.getContext('2d', { willReadFrequently: true });
  const underpainting = context.createImageData(width, height);
  const sharpness = style.detail / 100;
  const smoothing = style.smooth / 100;
  const tonalDepth = style.shade / 100;
  const undercolor = [0, 0, 0];
  for (let i = 0; i < alpha.length; i++) {
    const offset = i * 4;
    for (let channel = 0; channel < 3; channel++) {
      const smooth = lerp(medium[channel][i], base[channel][i], .08 + smoothing * .36);
      const retain = name === 'gouache' || preset.oil >= .65 ? .13 + sharpness * .37 : .31 + sharpness * .51;
      const mixed = lerp(smooth, fine[channel][i], retain);
      undercolor[channel] = clamp((mixed - 128) * (.92 + tonalDepth * .16) + 129, 0, 255);
    }
    const pooling = name === 'watercolor' || name === 'ink' ? Math.exp(-(((distance[i] - 2.3) / 2.2) ** 2)) : 0;
    const pigment = brushPigment(undercolor, name, tonalDepth, pooling);
    for (let channel = 0; channel < 3; channel++) {
      underpainting.data[offset + channel] = Math.round(pigment[channel]);
    }
    underpainting.data[offset + 3] = 255;
  }
  context.putImageData(underpainting, 0, 0);
  for (let pass = 0; pass < 3; pass++) brushPass(context, field, style, pass, name, preset);
  const result = context.getImageData(0, 0, width, height);
  for (let i = 0; i < alpha.length; i++) {
    const offset = i * 4;
    const x = i % width;
    const y = Math.floor(i / width);
    const tooth = (grain(x, y, 800) - .5) * (3.4 + (style.weight / 100) * 2.4) * preset.tooth;
    for (let channel = 0; channel < 3; channel++) result.data[offset + channel] += tooth;
    result.data[offset + 3] = Math.round(alpha[i] * 255);
  }
  context.putImageData(result, 0, 0);
  return surface;
}

function comicBrushRaster(layers, style, scale, name) {
  const field = plateField(layers, style, scale);
  const { width, height, distance, support, bright, dark, forms, volumes } = field;
  const detail = style.detail / 100;
  const pressure = style.weight / 100;
  const shading = style.shade / 100;
  const manga = name === 'manga';
  const structure = plateStructure(field, { ...style, weight: Math.max(style.weight, 72) });
  const source = manga ? null : colorMediaInput(layers, style, scale).base;
  const surface = canvas(width, height);
  const context = surface.getContext('2d');
  const image = context.createImageData(width, height);
  const grey = [255, 237, 206, 164, 101];
  const ink = manga ? [20, 20, 23] : [51, 40, 43];
  const tonalRange = Math.max(52, bright - dark);
  const widthInk = (manga ? .91 : .75) + pressure * .95;
  for (let i = 0; i < support.length; i++) {
    const index = i * 4;
    if (support[i] <= .003 && distance[i] < -2.35) continue;
    const tone = clamp((bright - lerp(volumes[i], forms[i], .51 + detail * .31)) / tonalRange);
    const group = clamp(tone * (manga ? 3.40 + shading * 1.12 : 2.84 + shading * .88), 0, 4);
    const band = Math.min(3, Math.floor(group));
    const softStep = clamp((group - band - .74) / .26);
    const contour = Math.exp(-(((distance[i] - .36) / widthInk) ** 2)) * (manga ? .91 : .78);
    const internal = structure[i] * (manga ? 1.16 : .85) * clamp(distance[i] / 3.1);
    const line = clamp(Math.max(contour, internal));
    const hueLightness = manga ? 0 : source[0][i] * .299 + source[1][i] * .587 + source[2][i] * .114;
    const wash = lerp(volumes[i], forms[i], .27 + detail * .15) / 34;
    const floor = Math.floor(wash);
    const lightness = (floor + clamp((wash - floor - .70) / .30)) * 34 + 9 - shading * tone * 14;
    for (let channel = 0; channel < 3; channel++) {
      let fill;
      if (manga) fill = lerp(grey[band], grey[band + 1], softStep);
      else {
        const chroma = source[channel][i] - hueLightness;
        fill = clamp(lightness + chroma * .89, 0, 255);
      }
      image.data[index + channel] = Math.round(lerp(fill, ink[channel], line));
    }
    image.data[index + 3] = Math.round(Math.max(support[i], contour) * 255);
  }
  context.putImageData(image, 0, 0);
  return surface;
}

function graphicBrushRaster(layers, style, scale, preset) {
  const field = plateField(layers, style, scale);
  const { width, height, distance, support, bright, dark, forms, volumes } = field;
  const { ink, tones } = preset;
  const structure = plateStructure(field, {
    ...style,
    detail: clamp(style.detail + (preset.detail ?? 0), 0, 100),
    weight: Math.max(style.weight, 72),
  });
  const pressure = style.weight / 100;
  const shading = style.shade / 100;
  const detail = style.detail / 100;
  const inkWidth = preset.width * (.75 + pressure * .72);
  const range = Math.max(50, bright - dark);
  const colorDepth = (tones.length - 1) * (1.13 + shading * .37) * (preset.contrast ?? 1);
  const transition = preset.warmup ?? .67;
  const surface = canvas(width, height);
  const context = surface.getContext('2d');
  const image = context.createImageData(width, height);
  const hatchTones = preset.hatch ? new Float32Array(support.length) : null;
  for (let i = 0; i < support.length; i++) {
    const index = i * 4;
    if (support[i] <= .003 && distance[i] < -3 * inkWidth) continue;
    const tone = clamp((bright - lerp(volumes[i], forms[i], .48 + detail * .31)) / range);
    const group = clamp(tone * colorDepth, 0, tones.length - 1);
    const level = Math.floor(group);
    const lo = tones[level];
    const hi = tones[Math.min(level + 1, tones.length - 1)];
    const blend = clamp((group - level - transition) / (1 - transition));
    const stroke = inkWidth * (.79 + tone * .44);
    const contour = Math.exp(-(((distance[i] - .25) / stroke) ** 2)) * preset.outline;
    const inner = structure[i] * preset.interior * clamp(distance[i] / 4.5);
    const inkAmount = clamp(Math.max(inner, contour));
    for (let channel = 0; channel < 3; channel++) {
      const color = lerp(lo[channel], hi[channel], blend);
      image.data[index + channel] = Math.round(lerp(color, ink[channel], inkAmount));
    }
    image.data[index + 3] = Math.round(Math.max(support[i], contour) * 255);
    if (hatchTones) hatchTones[i] = tone;
  }
  context.putImageData(image, 0, 0);
  if (hatchTones) {
    const hatch = [
      { angle: -36 * Math.PI / 180, spacing: 5.2, threshold: .22, opacity: 1.20 },
      { angle: 42 * Math.PI / 180, spacing: 11.2, threshold: .68, opacity: .73 },
    ];
    context.globalCompositeOperation = 'source-atop';
    for (const [pass, settings] of hatch.entries()) {
      hatchPlate(context, field, hatchTones, style, [[109, 106, 108], [65, 63, 67], ink], settings, pass);
    }
    context.globalCompositeOperation = 'source-over';
  }
  return surface;
}

function pencilBox(id, count) {
  const preset = PENCIL_PRESETS[id] ?? PENCIL_PRESETS.three;
  const size = clamp(count, 3, PENCIL_BOX.length);
  if (preset.tint) {
    return PENCIL_GRADES.slice(0, size).map((grade, index) => {
      const label = ['Dark', 'Midtone', 'Light'][index] ?? `Grade ${index + 1}`;
      return [label, ...preset.tint.map((value, channel) =>
        Math.round(lerp(PENCIL_PAPER[channel], value, grade)))];
    });
  }
  const box = PENCIL_BOX.slice(0, size);
  if (preset.palette === 'pastel') {
    return box.map(([name, ...rgb]) => [name, ...rgb.map((value, channel) =>
      Math.round(lerp(value, PENCIL_PAPER[channel], .17)))]);
  }
  return box;
}

function pencilPigments(box) {
  const pigments = box.map(([, red, green, blue]) =>
    [red, green, blue].map((value, channel) => PENCIL_PAPER[channel] - value));
  const dot = (a, b) => a[0] * b[0] * COLOR_WEIGHT[0] + a[1] * b[1] * COLOR_WEIGHT[1] + a[2] * b[2] * COLOR_WEIGHT[2];
  const pairs = [];
  for (let first = 0; first < pigments.length; first++) {
    const a = pigments[first];
    const aa = dot(a, a);
    pairs.push({ a, b: a, aa, single: true });
    for (let second = first + 1; second < pigments.length; second++) {
      const b = pigments[second];
      const ab = dot(a, b);
      const bb = dot(b, b);
      const determinant = aa * bb - ab * ab;
      if (determinant < .01) continue;
      pairs.push({ a, b, aa, ab, bb, determinant, difference: aa - 2 * ab + bb });
    }
  }
  return pairs;
}

function inkAmounts(pair, red, green, blue, result) {
  const { a, b, aa, ab, bb, determinant, difference } = pair;
  const q = red * a[0] * COLOR_WEIGHT[0] + green * a[1] * COLOR_WEIGHT[1] + blue * a[2] * COLOR_WEIGHT[2];
  if (pair.single) {
    result[0] = clamp(q / aa);
    result[1] = 0;
    return;
  }
  const r = red * b[0] * COLOR_WEIGHT[0] + green * b[1] * COLOR_WEIGHT[1] + blue * b[2] * COLOR_WEIGHT[2];
  const left = (q * bb - r * ab) / determinant;
  const right = (r * aa - q * ab) / determinant;
  if (left >= 0 && right >= 0 && left + right <= 1) {
    result[0] = left;
    result[1] = right;
    return;
  }
  const onlyLeft = clamp(q / aa);
  const onlyRight = clamp(r / bb);
  const fullLeft = clamp((q - r - ab + bb) / difference);
  const fullRight = 1 - fullLeft;
  const leftCost = onlyLeft * (onlyLeft * aa - 2 * q);
  const rightCost = onlyRight * (onlyRight * bb - 2 * r);
  const fullCost = fullLeft * (fullLeft * aa + 2 * fullRight * ab - 2 * q)
    + fullRight * (fullRight * bb - 2 * r);
  if (leftCost <= rightCost && leftCost <= fullCost) {
    result[0] = onlyLeft;
    result[1] = 0;
  } else if (rightCost <= fullCost) {
    result[0] = 0;
    result[1] = onlyRight;
  } else {
    result[0] = fullLeft;
    result[1] = fullRight;
  }
}

function closestPencilPair(pairs, red, green, blue, amounts) {
  let smallest = Infinity;
  let chosen = 0;
  for (let index = 0; index < pairs.length; index++) {
    const pair = pairs[index];
    inkAmounts(pair, red, green, blue, amounts);
    const dr = red - pair.a[0] * amounts[0] - pair.b[0] * amounts[1];
    const dg = green - pair.a[1] * amounts[0] - pair.b[1] * amounts[1];
    const db = blue - pair.a[2] * amounts[0] - pair.b[2] * amounts[1];
    const error = COLOR_WEIGHT[0] * dr * dr + COLOR_WEIGHT[1] * dg * dg + COLOR_WEIGHT[2] * db * db;
    if (error < smallest) {
      smallest = error;
      chosen = index;
    }
  }
  return chosen;
}

function drawPencilMarks(context, field, style, preset, palette, usedPencils) {
  const { width, height, unit, alpha, luminance } = field;
  const step = Math.max(2, Math.round(unit * 4.7 * (preset.spacing ?? 1)));
  const pressure = style.weight / 100;
  const detail = style.detail / 100;
  const lineStrength = preset.marks ?? 1;
  const lineLength = preset.length ?? 1;
  const pointSize = preset.tip ?? 1;
  context.globalCompositeOperation = 'source-atop';
  for (let row = 0; row < height; row += step) {
    for (let column = 0; column < width; column += step) {
      const x = Math.min(width - 1, column + Math.floor(step * grain(column, row, 212)));
      const y = Math.min(height - 1, row + Math.floor(step * grain(column, row, 213)));
      const i = y * width + x;
      if (alpha[i] < .6 || luminance[i] > 232) continue;
      const [flow, contrast] = strokeDirection(field, x, y, step, 1);
      const variation = grain(column, row, 214);
      const tone = clamp((224 - luminance[i]) / 150);
      if (variation > .29 + tone * .63 + detail * .17) continue;
      const pair = palette[usedPencils[i]];
      const vector = grain(column, row, 215) < .32 ? pair.b : pair.a;
      const color = vector.map((channel, index) => PENCIL_PAPER[index] - channel);
      const opacity = (.065 + pressure * .126) * (.54 + tone * .27 + Math.min(.25, contrast / 90)) * lineStrength;
      const angle = flow + (variation - .5) * .52;
      const length = unit * (3.4 + (1 - variation) * 7.4) * (contrast > 35 ? .67 : 1) * lineLength;
      const tip = unit * (.49 + pressure * .31 + variation * .38) * pointSize;
      context.fillStyle = `rgba(${color.join(',')},${opacity})`;
      paintStroke(context, x, y, angle, length, tip, (variation - .5) * .76);
      if (preset.cross && tone > .57 && variation < .49) {
        context.fillStyle = `rgba(${color.join(',')},${opacity * .52})`;
        paintStroke(context, x + unit * .63, y, angle + 1.26, length * .73, tip * .73, variation - .23);
      }
    }
  }
  context.globalCompositeOperation = 'source-over';
}

function drawPencilContour(context, layers, style, scale, recipe, color) {
  const field = plateField(layers, style, scale);
  const { width, height, distance } = field;
  const paths = plateStructure(field, style);
  const contour = canvas(width, height);
  const ink = contour.getContext('2d');
  const pixels = ink.createImageData(width, height);
  const strength = recipe.contour;
  const pressure = style.weight / 100;
  const spread = .66 + pressure * .57;
  for (let i = 0; i < distance.length; i++) {
    if (distance[i] < -2.0) continue;
    const silhouette = Math.exp(-(((distance[i] - .35) / spread) ** 2));
    const internal = paths[i] * clamp(distance[i] / 3.4);
    const deposit = clamp(Math.max(silhouette * .89, internal * 1.13) * strength * (.72 + pressure * .48));
    const index = i * 4;
    pixels.data[index] = color[0];
    pixels.data[index + 1] = color[1];
    pixels.data[index + 2] = color[2];
    pixels.data[index + 3] = Math.round(deposit * 255);
  }
  ink.putImageData(pixels, 0, 0);
  context.globalCompositeOperation = 'source-atop';
  context.drawImage(contour, 0, 0);
  context.globalCompositeOperation = 'source-over';
}

function coloredPencilRaster(layers, style, scale) {
  const field = colorMediaInput(layers, style, scale);
  const { width, height, unit, alpha, fine, medium, luminance } = field;
  const surface = canvas(width, height);
  const context = surface.getContext('2d');
  const result = context.createImageData(width, height);
  const preset = PENCIL_PRESETS[style.pencilPreset] ?? PENCIL_PRESETS.three;
  const box = pencilBox(style.pencilPreset, style.pencils);
  const pairs = pencilPigments(box);
  const choices = new Int16Array(32768).fill(-1);
  const usedPencils = new Uint16Array(alpha.length);
  const amounts = [0, 0];
  const pressure = style.weight / 100;
  const detail = style.detail / 100;
  const shadows = style.shade / 100;
  const softness = style.smooth / 100;
  const texture = preset.texture ?? 1;
  const volume = preset.mass ?? 1;
  const retention = clamp((.47 + detail * .48) * (preset.sharpness ?? 1), .20, .97);
  const lift = 1.045 - shadows * .096;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const index = i * 4;
      if (alpha[i] < .002) continue;
      let r = clamp(lerp(medium[0][i], fine[0][i], retention) * lift, 0, 255);
      let g = clamp(lerp(medium[1][i], fine[1][i], retention) * lift, 0, 255);
      let b = clamp(lerp(medium[2][i], fine[2][i], retention) * lift, 0, 255);
      if (preset.tint) {
        const density = clamp((251 - (r * .299 + g * .587 + b * .114)) / 192);
        r = lerp(PENCIL_PAPER[0], preset.tint[0], density);
        g = lerp(PENCIL_PAPER[1], preset.tint[1], density);
        b = lerp(PENCIL_PAPER[2], preset.tint[2], density);
      }
      const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      if (choices[bin] < 0) {
        choices[bin] = closestPencilPair(pairs, PENCIL_PAPER[0] - ((r & 248) + 4),
          PENCIL_PAPER[1] - ((g & 248) + 4), PENCIL_PAPER[2] - ((b & 248) + 4), amounts);
      }
      const choice = choices[bin];
      usedPencils[i] = choice;
      const pair = pairs[choice];
      inkAmounts(pair, PENCIL_PAPER[0] - r, PENCIL_PAPER[1] - g, PENCIL_PAPER[2] - b, amounts);
      const paperGrain = grain(x, y, 506);
      const broadGrain = grain(Math.floor(x / Math.max(1, unit)), Math.floor(y / Math.max(1, unit)), 307);
      const darkness = clamp((218 - luminance[i]) / 149);
      const direction = Math.sin(y / (28 * unit) + x / (82 * unit)) * .42;
      const bend = Math.sin(x / (26 * unit) + y / (47 * unit)) * .45;
      const principal = .5 + .5 * Math.sin((x * .66 + y * .94 + bend * 4.6) / (unit * .64)
        + direction * 2.6 + (broadGrain - .5) * 1.2);
      const secondary = .5 + .5 * Math.sin((x * .38 - y * .77 - bend * 4.1) / (unit * .92)
        + (paperGrain - .5) * 1.1);
      const tooth = (paperGrain - .45) * (.09 + pressure * .14) * (1 - softness * .27) * texture;
      const dry = paperGrain < .07 ? .10 * (1 - darkness * .74) * texture : 0;
      const stripe = (.035 + pressure * .15) * (.44 + darkness * .56) * (1 - softness * .15) * texture;
      const first = amounts[0] * (.97 + tooth - dry + (principal - .36) * stripe) * volume;
      const second = amounts[1] * (.98 + tooth * .65 - dry + (secondary - .48) * stripe) * volume;
      for (let channel = 0; channel < 3; channel++) {
        result.data[index + channel] = Math.round(PENCIL_PAPER[channel] - pair.a[channel] * first - pair.b[channel] * second);
      }
      result.data[index + 3] = Math.round(alpha[i] * 255);
    }
  }
  context.putImageData(result, 0, 0);
  drawPencilMarks(context, field, style, preset, pairs, usedPencils);
  if (preset.contour) drawPencilContour(context, layers, style, scale, preset, box[0].slice(1));
  return surface;
}
