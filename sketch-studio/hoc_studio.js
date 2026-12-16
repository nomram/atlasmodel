'use strict';

const featureData = document.querySelector('#features');
const hocAssets = JSON.parse(featureData.textContent);
const localAssets = [];
const drawingAssets = [];
const collections = { hoc: hocAssets, drawings: drawingAssets, local: localAssets };
const byId = Object.fromEntries(hocAssets.map(asset => [asset.id, asset]));
const defaults = {
  weight: 55, detail: 66, shade: 22, smooth: 83, pencils: 3, sketchOpacity: 38, layout: 'crop',
  plateLight: '#b88859', plateMid: '#8d5c46', plateDark: '#3b302b', brushPreset: 'natural', pencilPreset: 'three',
};
const sliders = ['weight', 'detail', 'shade', 'smooth', 'pencils', 'sketchOpacity'];
const plateColors = ['plateLight', 'plateMid', 'plateDark'];
const mediaNames = {
  original: 'original', masked: 'masked photo', sketch: 'sketch', plate: 'anatomy plate',
  brush: 'paintbrush drawing', pencil: 'colored-pencil drawing',
};
const storageKey = 'hoc-sketch-studio-v1';
const $ = id => document.getElementById(id);
const clamp = (number, low = 0, high = 1) => Math.max(low, Math.min(high, number));
const lerp = (a, b, ratio) => a + (b - a) * ratio;
const elements = {
  library: $('library'), art: $('art'), paper: $('paper'), stage: $('stage'),
  preview: $('preview'), ring: $('brush-ring'), status: $('status'),
  undo: $('undo'), redo: $('redo'), one: $('download-one'), all: $('download-all'),
};
const state = {
  style: { ...defaults }, overrides: {}, edits: {}, masks: {}, selected: null, set: 'hoc', view: 'original',
  scope: 'global', lastSelected: { hoc: hocAssets[0]?.id ?? null, drawings: null, local: null }, history: [], cursor: 0,
  activeStroke: null, settingStart: null, tool: 'view', zoomed: false, exporting: false, importing: false,
};
const buttons = new Map();
const thumbs = new Map();
const pendingMasks = new Map();
const previews = new Map();
const workCanvases = {};
let serial = 0;
let maskSerial = 0;
let libraryVersion = 0;
let previewRequest = 0;
let previewVersion = 0;
let renderedBase;
let platePreview;
let previewReady = false;

const activeAssets = () => collections[state.set];
const labelFor = asset => asset.label ?? asset.id;
const styleFor = id => ({ ...state.style, ...state.overrides[id] });
const colorMedium = view => view === 'brush' || view === 'pencil';
const clearBackground = view => view === 'masked' || view === 'mask' || colorMedium(view);

function storedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return;
    for (const setting of sliders) {
      if (Number.isFinite(saved.style?.[setting])) {
        const value = saved.style[setting];
        state.style[setting] = setting === 'pencils'
          ? (saved.version < 3 && value === 16 ? defaults.pencils : Math.round(clamp(value, 3, PENCIL_BOX.length)))
          : clamp(value, 0, 100);
      }
    }
    for (const color of plateColors) {
      if (/^#[0-9a-f]{6}$/i.test(saved.style?.[color])) state.style[color] = saved.style[color];
    }
    if (Object.hasOwn(BRUSH_PRESETS, saved.style?.brushPreset)) state.style.brushPreset = saved.style.brushPreset;
    if (Object.hasOwn(PENCIL_PRESETS, saved.style?.pencilPreset)) state.style.pencilPreset = saved.style.pencilPreset;
    if (saved.style?.layout === 'a4' && saved.version >= 2) state.style.layout = 'a4';
    if (byId[saved.selected]?.set === 'hoc' || hocAssets.some(asset => asset.id === saved.selected)) {
      state.lastSelected.hoc = saved.selected;
    }
    if (byId[saved.drawing]?.set === 'drawings') state.lastSelected.drawings = saved.drawing;
    for (const asset of [...hocAssets, ...drawingAssets]) {
      if (Array.isArray(saved.edits?.[asset.id])) state.edits[asset.id] = saved.edits[asset.id];
      if (saved.overrides?.[asset.id]) state.overrides[asset.id] = saved.overrides[asset.id];
    }
  } catch {
    // File URLs and some browser sessions do not expose local storage.
  }
}

function save() {
  try {
    const assets = [...hocAssets, ...drawingAssets];
    const edits = Object.fromEntries(assets.map(({ id }) => [id, state.edits[id]]));
    const overrides = Object.fromEntries(assets.map(({ id }) => [id, state.overrides[id]]));
    localStorage.setItem(storageKey, JSON.stringify({
      version: 3, style: state.style, edits, overrides,
      selected: state.lastSelected.hoc, drawing: state.lastSelected.drawings,
    }));
  } catch {
    // The app also runs with storage disabled.
  }
}

function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

function decode(data) {
  const image = new Image();
  image.src = data;
  return image.decode().then(() => image);
}

async function assetLayers(asset, mask = null, includeInk = false) {
  const layers = await sourceLayers(asset, mask?.mode === 'auto', includeInk);
  return mask?.mode === 'file' ? withExternalCutout(layers, mask) : layers;
}

function pixelsFor(image, width, height, slot) {
  const surface = workCanvases[slot] ??= canvas(width, height);
  if (surface.width !== width) surface.width = width;
  if (surface.height !== height) surface.height = height;
  const context = surface.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.clearRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
}

function sketchRaster(asset, layers, style, scale) {
  const sourceWidth = layers[0].width;
  const sourceHeight = layers[0].height;
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const shape = pixelsFor(layers[0], width, height, 'shape');
  const marks = pixelsFor(layers[1], width, height, 'marks');
  const rendered = canvas(width, height);
  const context = rendered.getContext('2d');
  const result = context.createImageData(width, height);
  const pixels = result.data;
  const soft = style.smooth / 100;
  const pressure = style.weight / 100;
  const details = style.detail / 100;
  const shading = style.shade / 100;
  const contourWidth = .55 + pressure * .82;
  const contourInk = pressure === 0 ? 0 : .21 + pressure * .76;
  const foldGain = .23 + pressure * .70;
  const detailGain = details * 1.38;
  for (let i = 0; i < pixels.length; i += 4) {
    const distance = (lerp(shape[i], shape[i + 1], soft) - 127.5) * (24 / 255);
    let tone = 255;
    if (distance > -5.0) {
      const offset = (distance - .18) / contourWidth;
      const contour = contourInk * Math.exp(-offset * offset);
      const protection = clamp(distance / 4.7);
      const fold = shape[i + 2] / 255 * foldGain;
      const fine = lerp(marks[i], marks[i + 1], soft * .65) / 255 * detailGain;
      const shadow = marks[i + 2] / 255 * .52 * shading;
      const inside = (1 - (1 - fold) * (1 - fine) * (1 - shadow)) * protection;
      tone = Math.round(255 * (1 - clamp(Math.max(contour, inside), 0, .95)));
    }
    pixels[i] = tone;
    pixels[i + 1] = tone;
    pixels[i + 2] = tone;
    pixels[i + 3] = 255;
  }
  context.putImageData(result, 0, 0);
  return rendered;
}

function originalRaster(asset, source, scale) {
  const width = Math.max(1, Math.round(asset.w * scale));
  const height = Math.max(1, Math.round(asset.h * scale));
  const raster = canvas(width, height);
  const context = raster.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return raster;
}

function maskedRaster(layers, style, scale, whiteInk = false, originalSourceImage = null) {
  const width = Math.max(1, Math.round((originalSourceImage?.width ?? layers[0].width) * scale));
  const height = Math.max(1, Math.round((originalSourceImage?.height ?? layers[0].height) * scale));
  const geometry = pixelsFor(layers[0], width, height, 'geometry');
  const original = pixelsFor(originalSourceImage ?? layers[2], width, height, 'original');
  const raster = canvas(width, height);
  const context = raster.getContext('2d');
  const result = context.createImageData(width, height);
  const soft = style.smooth / 100;
  for (let i = 0; i < original.length; i += 4) {
    const distance = (lerp(geometry[i], geometry[i + 1], soft) - 127.5) * (24 / 255);
    const coverage = clamp(.5 + distance / (1 + soft * .85));
    result.data[i] = whiteInk ? 255 : original[i];
    result.data[i + 1] = whiteInk ? 255 : original[i + 1];
    result.data[i + 2] = whiteInk ? 255 : original[i + 2];
    result.data[i + 3] = Math.round(original[i + 3] * coverage);
  }
  context.putImageData(result, 0, 0);
  return raster;
}

function drawStroke(context, stroke, width, height) {
  context.globalCompositeOperation = stroke.mode === 'restore' ? 'destination-out' : 'source-over';
  context.fillStyle = '#fff';
  context.strokeStyle = '#fff';
  if (stroke.mode === 'region') {
    for (const [start, length] of stroke.runs) {
      const x = start % stroke.width;
      const y = Math.floor(start / stroke.width);
      context.fillRect(x / stroke.width * width, y / stroke.height * height,
        length / stroke.width * width + .15, height / stroke.height + .15);
    }
    return;
  }
  const diameter = stroke.size * Math.min(width, height);
  context.lineWidth = diameter;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  const first = stroke.points[0];
  if (stroke.points.length === 1) {
    context.beginPath();
    context.arc(first.x * width, first.y * height, diameter / 2, 0, Math.PI * 2);
    context.fill();
    return;
  }
  context.beginPath();
  context.moveTo(first.x * width, first.y * height);
  for (const point of stroke.points.slice(1)) context.lineTo(point.x * width, point.y * height);
  context.stroke();
}

function paintDrawing(destination, base, strokes, active = null, eraseToAlpha = false) {
  const width = base.width;
  const height = base.height;
  if (destination.width !== width) destination.width = width;
  if (destination.height !== height) destination.height = height;
  const context = destination.getContext('2d');
  context.clearRect(0, 0, width, height);
  context.drawImage(base, 0, 0);
  if (!strokes.length && !active) return;

  const overlay = workCanvases.mask ??= canvas(width, height);
  if (overlay.width !== width) overlay.width = width;
  if (overlay.height !== height) overlay.height = height;
  const mask = overlay.getContext('2d');
  mask.clearRect(0, 0, width, height);
  for (const stroke of strokes) drawStroke(mask, stroke, width, height);
  if (active) drawStroke(mask, active, width, height);
  if (eraseToAlpha) context.globalCompositeOperation = 'destination-out';
  context.drawImage(overlay, 0, 0);
  context.globalCompositeOperation = 'source-over';
}

function pageLayout(asset, style) {
  if (style.layout === 'crop') {
    return { width: asset.w, height: asset.h, art: null };
  }
  const width = 2480;
  const height = 3508;
  const scale = Math.min(width * .838 / asset.w, height * .856 / asset.h);
  const drawingWidth = Math.round(asset.w * scale);
  const drawingHeight = Math.round(asset.h * scale);
  const art = {
    x: (width - drawingWidth) / 2,
    y: (height - drawingHeight) / 2,
    width: drawingWidth, height: drawingHeight,
  };
  return { width, height, art };
}

function fitPaper() {
  if (!state.selected) return;
  const asset = byId[state.selected];
  if (!asset.w || !asset.h) {
    $('output-size').textContent = '';
    return;
  }
  const style = styleFor(state.selected);
  const exportPage = pageLayout(asset, style);
  const page = state.view === 'original' ? pageLayout(asset, { ...style, layout: 'crop' }) : exportPage;
  const width = Math.max(100, elements.stage.clientWidth - 35);
  const height = Math.max(100, elements.stage.clientHeight - 35);
  const zoom = state.zoomed ? 1.55 : 1;
  const fit = Math.min(width / page.width, height / page.height) * zoom;
  elements.paper.style.width = `${Math.round(page.width * fit)}px`;
  elements.paper.style.height = `${Math.round(page.height * fit)}px`;
  const frame = page.art ?? { x: 0, y: 0, width: page.width, height: page.height };
  Object.assign(elements.art.style, {
    left: `${frame.x / page.width * 100}%`,
    top: `${frame.y / page.height * 100}%`,
    width: `${frame.width / page.width * 100}%`,
    height: `${frame.height / page.height * 100}%`,
  });
  $('output-size').textContent = `${exportPage.width} × ${exportPage.height} px`;
}

function controls() {
  const scoped = state.scope === 'image' && Boolean(state.selected);
  const display = scoped ? styleFor(state.selected) : state.style;
  const override = scoped ? (state.overrides[state.selected] ?? {}) : {};
  for (const key of sliders) {
    $(key).value = display[key];
    $(`${key}-value`).value = key === 'sketchOpacity' ? `${display[key]}%` : display[key];
    $(`${key}-value`).classList.toggle('overridden', Object.hasOwn(override, key));
  }
  const plate = state.view === 'plate';
  const lineLabels = { brush: 'Brush strength', pencil: 'Pencil pressure', plate: 'Contour weight' };
  $('weight-label').textContent = lineLabels[state.view] ?? 'Line weight';
  $('detail-label').textContent = plate ? 'Structural detail' : 'Fine detail';
  $('shade-label').textContent = plate ? 'Wash strength' : 'Soft shading';
  $('plate-controls').hidden = !plate;
  for (const color of plateColors) {
    if ($(color).value !== display[color]) $(color).value = display[color];
    $(color).classList.toggle('overridden', Object.hasOwn(override, color));
  }
  $('brush-presets').hidden = state.view !== 'brush';
  $('brushPreset').value = display.brushPreset;
  $('brushPreset').classList.toggle('overridden', Object.hasOwn(override, 'brushPreset'));
  $('shade-control').hidden = state.view === 'brush' && display.brushPreset === 'mangaLine';
  $('pencil-presets').hidden = state.view !== 'pencil';
  $('pencilPreset').value = display.pencilPreset;
  $('pencilPreset').classList.toggle('overridden', Object.hasOwn(override, 'pencilPreset'));
  $('pencil-controls').hidden = state.view !== 'pencil';
  if (state.view === 'pencil') {
    const box = $('color-box');
    const key = `${display.pencilPreset}:${display.pencils}`;
    if (box.dataset.palette !== key) {
      box.dataset.palette = key;
      box.replaceChildren(...pencilBox(display.pencilPreset, display.pencils).map(([name, r, g, b]) => {
        const chip = document.createElement('span');
        chip.title = name;
        chip.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
        return chip;
      }));
    }
  }
  $('layout').value = display.layout;
  $('layout').classList.toggle('overridden', Object.hasOwn(override, 'layout'));
  $('global-style').setAttribute('aria-pressed', String(!scoped));
  $('image-style').setAttribute('aria-pressed', String(scoped));
  $('image-style').disabled = !state.selected;
  $('reset').textContent = scoped ? 'Use global' : 'Reset style';
  $('reset').disabled = scoped && !Object.keys(override).length;
  elements.undo.disabled = state.cursor === 0;
  elements.redo.disabled = state.cursor === state.history.length;
  elements.one.disabled = state.exporting || !previewReady || !state.selected;
  elements.all.disabled = state.exporting || !previewReady || !state.selected;
  elements.one.textContent = plate ? 'Download plate' : 'Download PNG';
  elements.one.title = `Download this ${mediaNames[state.view]} as a PNG`;
  elements.all.title = `Download all images in the current view as a ZIP`;
  $('zoom').disabled = !state.selected;
  for (const button of $('preview-modes').querySelectorAll('button')) {
    button.disabled = !state.selected;
    button.setAttribute('aria-pressed', String(button.dataset.view === state.view));
  }
  $('add-files').disabled = state.importing;
  $('add-folder').disabled = state.importing;
  elements.all.textContent = state.exporting ? 'Exporting…' : 'Download all';
  const mask = state.masks[state.selected];
  $('auto-mask').disabled = !byId[state.selected]?.file;
  $('auto-mask').setAttribute('aria-pressed', String(mask?.mode === 'auto'));
  $('import-mask').disabled = !state.selected;
  $('download-mask').disabled = !state.selected || state.exporting || !previewReady;
  $('invert-mask').hidden = mask?.mode !== 'file';
  $('invert-mask').setAttribute('aria-pressed', String(Boolean(mask?.invert)));
  $('clear-mask').hidden = !mask;
  $('brush-hint').textContent = mask?.mode === 'file'
    ? 'White keeps the image, black erases it. A transparent mask uses opacity instead.'
    : 'Auto outline works best against a simple background. Smart erase fills a connected area up to strong edges.';
}

function selectedImage() {
  const asset = byId[state.selected];
  $('active-image').textContent = asset ? labelFor(asset) : 'Preview';
  $('active-image').title = asset ? labelFor(asset) : '';
  $('empty-view').hidden = Boolean(asset);
  elements.paper.hidden = !asset;
  if (!asset) $('output-size').textContent = '';
  for (const [id, info] of buttons) {
    info.button.setAttribute('aria-current', id === state.selected ? 'true' : 'false');
    info.edited.hidden = !state.edits[id]?.length && !state.masks[id] && !Object.keys(state.overrides[id] ?? {}).length;
  }
  fitPaper();
}

function previewKey(id, view, style, mask) {
  const mediaSettings = { plate: plateColors, brush: ['brushPreset'], pencil: ['pencilPreset'] };
  const extra = mediaSettings[view] ?? [];
  return [id, view, mask?.version ?? 'none', ...[...sliders, ...extra].map(key => style[key])].join(':');
}

async function buildRaster(asset, style, mask, view, preview) {
  if (view === 'original') {
    const source = await originalSource(asset);
    const scale = preview ? Math.min(1, 1200 / Math.max(asset.w, asset.h)) : 1;
    return originalRaster(asset, source, scale);
  }
  const includeSketch = view === 'sketch' || (view === 'plate' && style.sketchOpacity > 0);
  const layers = await assetLayers(asset, mask, includeSketch);
  if (view === 'plate') {
    const { width, height } = layers[0];
    const limit = preview ? 1200 : 2400;
    const area = preview ? 1200000 : 2600000;
    const scale = Math.min(1.75, limit / Math.max(width, height), Math.sqrt(area / (width * height)));
    const key = [asset.id, mask?.version, scale, style.weight, style.detail, style.shade, style.smooth,
      ...plateColors.map(color => style[color])].join(':');
    let parts = preview && platePreview?.key === key ? platePreview : null;
    if (!parts) {
      parts = { key, plate: anatomyPlateRaster(layers, style, scale), sketch: null };
      if (preview) platePreview = parts;
    }
    if (style.sketchOpacity > 0 && !parts.sketch) {
      const sketch = sketchRaster(asset, layers, style, scale);
      parts.sketch = tintPlateSketch(sketch, pencilRgb(style.plateDark));
    }
    return combinePlateAndSketch(parts.plate, parts.sketch, style.sketchOpacity);
  }
  if (colorMedium(view)) {
    const { width, height } = layers[0];
    const limit = preview ? 1200 : 2700;
    const area = preview ? 1200000 : 3100000;
    const scale = Math.min(preview ? 1.65 : 2, limit / Math.max(width, height), Math.sqrt(area / (width * height)));
    return view === 'brush' ? paintbrushRaster(layers, style, scale) : coloredPencilRaster(layers, style, scale);
  }
  if (!preview && view !== 'sketch') {
    return maskedRaster(layers, style, 1, view === 'mask', await originalSource(asset));
  }
  const limit = preview ? 1200 : 2700;
  const scale = Math.min(preview ? 1.65 : 2, limit / Math.max(layers[0].width, layers[0].height));
  if (view === 'sketch') return sketchRaster(asset, layers, style, scale);
  return maskedRaster(layers, style, scale, view === 'mask');
}

function schedulePreview() {
  const version = ++previewVersion;
  cancelAnimationFrame(previewRequest);
  if (!state.selected) return;
  previewRequest = requestAnimationFrame(async () => {
    const asset = byId[state.selected];
    const mask = state.masks[asset.id];
    const style = styleFor(asset.id);
    const view = state.view;
    try {
      const key = previewKey(asset.id, view, style, mask);
      if (renderedBase?.key !== key) {
        const cached = previews.get(key);
        const raster = cached?.canvas ?? await buildRaster(asset, style, mask, view, true);
        if (version !== previewVersion) return;
        renderedBase = { key, canvas: raster };
        if (cached) previews.delete(key);
        previews.set(key, renderedBase);
        if (previews.size > 6) previews.delete(previews.keys().next().value);
      }
      if (version !== previewVersion) return;
      const strokes = view === 'original' ? [] : (state.edits[asset.id] ?? []);
      paintDrawing(elements.preview, renderedBase.canvas, strokes,
        view === 'original' ? null : state.activeStroke, clearBackground(view));
      if (!previewReady) {
        previewReady = true;
        controls();
        fitPaper();
        if (elements.status.textContent === 'Loading preview…') elements.status.textContent = '';
      }
    } catch (error) {
      console.error(error);
      elements.status.textContent = 'The preview could not be loaded.';
    }
  });
}

function setView(view) {
  if (state.view === view) return;
  state.view = view;
  if (view === 'original') selectBrush('view');
  previewReady = false;
  elements.ring.hidden = true;
  controls();
  fitPaper();
  schedulePreview();
}

function pickImage(id, updateLibrary = false) {
  const asset = byId[id];
  const set = asset ? (asset.set ?? (asset.file ? 'local' : 'hoc')) : state.set;
  const changed = state.selected !== id;
  if (state.set !== set) updateLibrary = true;
  state.set = set;
  state.selected = id;
  if (id) state.lastSelected[set] = id;
  if (changed) {
    previewReady = false;
    elements.preview.width = 1;
    elements.ring.hidden = true;
  }
  if (updateLibrary) library();
  controls();
  selectedImage();
  schedulePreview();
}

function chooseSet(set) {
  finishSetting();
  state.set = set;
  pickImage(state.lastSelected[set], true);
  elements.status.textContent = '';
  save();
}

function record(action, message) {
  state.history.splice(state.cursor);
  state.history.push(action);
  state.cursor++;
  controls();
  selectedImage();
  save();
  elements.status.textContent = message;
  schedulePreview();
}

function startSetting() {
  if (state.settingStart) return;
  const id = state.scope === 'image' ? state.selected : null;
  state.settingStart = { id, before: { ...(id ? state.overrides[id] : state.style) } };
}

function setSetting(key, value) {
  startSetting();
  const { id } = state.settingStart;
  if (id) {
    const overrides = state.overrides[id] ??= {};
    if (value === state.style[key]) delete overrides[key];
    else overrides[key] = value;
  } else state.style[key] = value;
}

function finishSetting() {
  const edit = state.settingStart;
  state.settingStart = null;
  if (!edit) return;
  const { id, before } = edit;
  const after = { ...(id ? state.overrides[id] : state.style) };
  if (Object.keys(defaults).some(key => before[key] !== after[key])) {
    record({ kind: 'style', asset: id, before, after }, id ? 'Settings updated for this image' : 'Global settings updated');
  }
}

function updateMask(mask, message, asset = state.selected) {
  if (!asset) return;
  finishSetting();
  const before = state.masks[asset] ?? null;
  const after = mask ? { ...mask, version: ++maskSerial } : null;
  state.masks[asset] = after;
  if (state.view === 'original' && asset === state.selected) setView('masked');
  record({ kind: 'mask', asset, before, after }, message);
}

function historyStep(direction) {
  finishSetting();
  const next = state.cursor + direction;
  if (next < 0 || next > state.history.length || state.activeStroke) return;
  const action = state.history[direction < 0 ? next : state.cursor];
  state.cursor = next;
  const value = direction < 0 ? action.before : action.after;
  let description;
  if (action.kind === 'style') {
    if (action.asset) state.overrides[action.asset] = { ...value };
    else state.style = { ...value };
    description = 'drawing settings';
  } else if (action.kind === 'mask') {
    state.masks[action.asset] = value;
    description = 'mask change';
  } else {
    const strokes = state.edits[action.asset];
    if (direction < 0) strokes.pop();
    else strokes.push(action.stroke);
    description = action.stroke.mode === 'region' ? 'smart erase' :
      (action.stroke.mode === 'erase' ? 'erase stroke' : 'restore stroke');
  }
  pickImage(action.asset ?? state.selected);
  save();
  elements.status.textContent = `${direction < 0 ? 'Undid' : 'Redid'} ${description}`;
}

function library() {
  const version = ++libraryVersion;
  const assets = activeAssets();
  elements.library.replaceChildren();
  buttons.clear();
  $('image-count').textContent = assets.length;
  $('local-set').setAttribute('aria-pressed', String(state.set === 'local'));
  $('hoc-set').setAttribute('aria-pressed', String(state.set === 'hoc'));
  $('hoc-set').hidden = !hocAssets.length;
  $('drawings-set').setAttribute('aria-pressed', String(state.set === 'drawings'));
  $('drawings-set').hidden = !drawingAssets.length;
  const queue = [];
  for (const asset of assets) {
    const button = document.createElement('button');
    button.className = 'reference';
    button.type = 'button';
    const thumbnail = canvas(86, 80);
    thumbnail.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'reference-name';
    name.textContent = labelFor(asset);
    button.title = labelFor(asset);
    const edited = document.createElement('span');
    edited.className = 'marked';
    edited.title = 'Mask edited';
    edited.textContent = '•';
    edited.hidden = true;
    button.append(thumbnail, name, edited);
    button.addEventListener('click', () => {
      finishSetting();
      pickImage(asset.id);
      elements.status.textContent = '';
      save();
    });
    buttons.set(asset.id, { button, edited });
    elements.library.append(button);
    const cached = thumbs.get(asset.id);
    if (cached) thumbnail.getContext('2d').drawImage(cached, 0, 0);
    else queue.push({ asset, thumbnail });
  }
  const nextThumbnail = async () => {
    const entry = queue.shift();
    if (!entry || version !== libraryVersion) return;
    try {
      const { asset, thumbnail } = entry;
      const original = await originalSource(asset);
      if (version !== libraryVersion) return;
      const scale = Math.min(82 / asset.w, 76 / asset.h);
      const width = asset.w * scale;
      const height = asset.h * scale;
      const context = thumbnail.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 86, 80);
      context.drawImage(original, (86 - width) / 2, (80 - height) / 2, width, height);
      thumbs.set(asset.id, thumbnail);
    } catch (error) {
      console.error(error);
    }
    requestAnimationFrame(nextThumbnail);
  };
  requestAnimationFrame(nextThumbnail);
}

function fileStem(name) {
  return name.replace(/\.[^.]+$/, '');
}

function matchingKey(file, mask = false) {
  const folder = file.webkitRelativePath.slice(0, -file.name.length).toLowerCase();
  const stem = fileStem(file.name).toLowerCase();
  return folder + (mask ? stem.replace(/_mask$/, '') : stem);
}

function isImage(file) {
  return file.type.startsWith('image/') || /\.(avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i.test(file.name);
}

async function addLocalFiles(inputFiles) {
  if (state.importing) return;
  const files = Array.from(inputFiles).filter(isImage);
  if (!files.length) {
    elements.status.textContent = 'No supported image files were selected.';
    return;
  }
  state.importing = true;
  controls();
  elements.status.textContent = 'Reading local images…';
  let skipped = 0;
  let paired = 0;
  let added = 0;
  let first = null;
  const drafts = [];
  for (const file of files) {
    if (/_mask$/i.test(fileStem(file.name))) pendingMasks.set(matchingKey(file, true), file);
    else drafts.push(file);
  }
  try {
    for (const file of drafts) {
      try {
        const base = fileStem(file.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[ .]+$/g, '') || 'image';
        let label = base;
        let number = 2;
        while (localAssets.some(asset => asset.label.toLowerCase() === label.toLowerCase())) label = `${base} (${number++})`;
        const asset = await readLocalAsset(file, `local-${++serial}`, label);
        localAssets.push(asset);
        byId[asset.id] = asset;
        first ??= asset.id;
        added++;
      } catch {
        skipped++;
      }
    }
    for (const asset of localAssets) {
      const key = matchingKey(asset.file);
      const file = pendingMasks.get(key);
      if (!file) continue;
      pendingMasks.delete(key);
      try {
        await openLocalImage(file);
        state.masks[asset.id] = { mode: 'file', file, invert: false, version: ++maskSerial };
        paired++;
        first ??= asset.id;
      } catch {
        skipped++;
      }
    }
    if (first) {
      finishSetting();
      state.set = 'local';
      setView('original');
      pickImage(first, true);
    }
    const details = [];
    if (added > 0) details.push(`Added ${added} ${added === 1 ? 'image' : 'images'}`);
    if (paired) details.push(`matched ${paired} ${paired === 1 ? 'mask' : 'masks'}`);
    if (skipped) details.push(`skipped ${skipped} unreadable ${skipped === 1 ? 'file' : 'files'}`);
    elements.status.textContent = details.join(' · ') || 'No images matched the selected mask files.';
  } finally {
    state.importing = false;
    controls();
  }
}

function brushPoint(event) {
  const bounds = elements.art.getBoundingClientRect();
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width),
    y: clamp((event.clientY - bounds.top) / bounds.height),
  };
}

function updateRing(event) {
  if (state.tool === 'view' || state.tool === 'smart' || event.pointerType === 'touch') return;
  const bounds = elements.art.getBoundingClientRect();
  const point = brushPoint(event);
  const diameter = Number($('brush-size').value) / 100 * Math.min(bounds.width, bounds.height);
  Object.assign(elements.ring.style, {
    left: `${point.x * 100}%`, top: `${point.y * 100}%`,
    width: `${diameter}px`, height: `${diameter}px`,
  });
  elements.ring.hidden = false;
}

function selectBrush(tool) {
  state.tool = tool;
  if (state.tool !== 'view' && state.view === 'original') setView('masked');
  elements.art.classList.toggle('painting', state.tool === 'erase' || state.tool === 'restore');
  elements.art.classList.toggle('smart-painting', state.tool === 'smart');
  elements.ring.hidden = true;
  for (const button of $('brush-tools').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
  }
}

$('brush-tools').addEventListener('click', event => {
  const tool = event.target.closest('[data-tool]');
  if (tool) selectBrush(tool.dataset.tool);
});

$('brush-size').addEventListener('input', event => { $('brush-value').value = `${event.target.value}%`; });
elements.art.addEventListener('pointermove', event => {
  updateRing(event);
  if (state.activeStroke?.pointer !== event.pointerId) return;
  const point = brushPoint(event);
  const points = state.activeStroke.points;
  const last = points[points.length - 1];
  if (Math.hypot(point.x - last.x, point.y - last.y) < .0015) return;
  points.push(point);
  schedulePreview();
});
elements.art.addEventListener('pointerleave', () => { elements.ring.hidden = true; });
elements.art.addEventListener('pointerdown', event => {
  if (state.tool === 'view' || state.activeStroke || !previewReady || event.button !== 0) return;
  finishSetting();
  event.preventDefault();
  if (state.tool === 'smart') {
    const stroke = connectedInkRegion(elements.preview, brushPoint(event));
    (state.edits[state.selected] ??= []).push(stroke);
    record({ kind: 'stroke', asset: state.selected, stroke }, 'Connected area erased');
    return;
  }
  elements.art.setPointerCapture(event.pointerId);
  state.activeStroke = {
    pointer: event.pointerId,
    mode: state.tool, size: Number($('brush-size').value) / 100, points: [brushPoint(event)],
  };
  schedulePreview();
});
elements.art.addEventListener('pointerup', event => {
  if (state.activeStroke?.pointer !== event.pointerId) return;
  const { mode, size, points } = state.activeStroke;
  state.activeStroke = null;
  const stroke = { mode, size, points };
  (state.edits[state.selected] ??= []).push(stroke);
  record({ kind: 'stroke', asset: state.selected, stroke }, mode === 'erase' ? 'Mask area erased' : 'Original drawing restored under the brush');
});
elements.art.addEventListener('pointercancel', () => {
  state.activeStroke = null;
  elements.ring.hidden = true;
  schedulePreview();
});

for (const key of sliders) {
  $(key).addEventListener('input', event => {
    setSetting(key, Number(event.target.value));
    if (state.view === 'original' || state.view === 'masked') setView('sketch');
    controls();
    schedulePreview();
  });
  $(key).addEventListener('change', finishSetting);
}
for (const color of plateColors) {
  $(color).addEventListener('input', event => {
    setSetting(color, event.target.value);
    controls();
    schedulePreview();
  });
  $(color).addEventListener('change', finishSetting);
}
for (const name of ['brushPreset', 'pencilPreset']) {
  $(name).addEventListener('change', event => {
    setSetting(name, event.target.value);
    finishSetting();
  });
}
$('layout').addEventListener('change', event => {
  setSetting('layout', event.target.value);
  finishSetting();
});
$('reset').addEventListener('click', () => {
  finishSetting();
  startSetting();
  if (state.settingStart.id) state.overrides[state.settingStart.id] = {};
  else Object.assign(state.style, { ...defaults, layout: state.style.layout });
  finishSetting();
});
$('global-style').addEventListener('click', () => {
  finishSetting();
  state.scope = 'global';
  controls();
});
$('image-style').addEventListener('click', () => {
  finishSetting();
  state.scope = 'image';
  controls();
});
elements.undo.addEventListener('click', () => historyStep(-1));
elements.redo.addEventListener('click', () => historyStep(1));
document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  event.preventDefault();
  historyStep(key === 'y' || event.shiftKey ? 1 : -1);
});
$('zoom').addEventListener('click', () => {
  state.zoomed = !state.zoomed;
  elements.stage.classList.toggle('zoomed', state.zoomed);
  $('zoom').setAttribute('aria-pressed', String(state.zoomed));
  $('zoom').textContent = state.zoomed ? 'Fit page' : 'Zoom in';
  fitPaper();
});

const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

function crc32(...arrays) {
  let value = 0xffffffff;
  for (const array of arrays) {
    for (const byte of array) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255];
  }
  return (value ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = utf8.encode(type);
  const buffer = new Uint8Array(data.length + 12);
  const writer = new DataView(buffer.buffer);
  writer.setUint32(0, data.length);
  buffer.set(name, 4);
  buffer.set(data, 8);
  writer.setUint32(8 + data.length, crc32(name, data));
  return buffer;
}

function taggedPng(original, printPage, hoc) {
  const parts = [original.subarray(0, 8)];
  const reader = new DataView(original.buffer, original.byteOffset, original.byteLength);
  for (let offset = 8; offset < original.length;) {
    const size = reader.getUint32(offset);
    const type = String.fromCharCode(...original.subarray(offset + 4, offset + 8));
    if (!(printPage && type === 'pHYs')) parts.push(original.subarray(offset, offset + size + 12));
    if (type === 'IHDR') {
      if (hoc) parts.push(pngChunk('tEXt', utf8.encode('Attribution\0Images by HOC')));
      if (printPage) {
        const density = new Uint8Array(9);
        const writer = new DataView(density.buffer);
        writer.setUint32(0, 11811);
        writer.setUint32(4, 11811);
        writer.setUint8(8, 1);
        parts.push(pngChunk('pHYs', density));
      }
    }
    offset += size + 12;
  }
  return new Blob(parts, { type: 'image/png' });
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  let centralLength = 0;
  for (const entry of entries) {
    const name = utf8.encode(entry.name);
    const size = entry.bytes.length;
    const checksum = crc32(entry.bytes);
    const local = new Uint8Array(30 + name.length);
    const localWriter = new DataView(local.buffer);
    localWriter.setUint32(0, 0x04034b50, true);
    localWriter.setUint16(4, 20, true);
    localWriter.setUint16(6, 0x0800, true);
    localWriter.setUint16(12, 0x5821, true);
    localWriter.setUint32(14, checksum, true);
    localWriter.setUint32(18, size, true);
    localWriter.setUint32(22, size, true);
    localWriter.setUint16(26, name.length, true);
    local.set(name, 30);
    localParts.push(local, entry.bytes);

    const central = new Uint8Array(46 + name.length);
    const directoryWriter = new DataView(central.buffer);
    directoryWriter.setUint32(0, 0x02014b50, true);
    directoryWriter.setUint16(4, 20, true);
    directoryWriter.setUint16(6, 20, true);
    directoryWriter.setUint16(8, 0x0800, true);
    directoryWriter.setUint16(14, 0x5821, true);
    directoryWriter.setUint32(16, checksum, true);
    directoryWriter.setUint32(20, size, true);
    directoryWriter.setUint32(24, size, true);
    directoryWriter.setUint16(28, name.length, true);
    directoryWriter.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralParts.push(central);
    centralLength += central.length;
    localOffset += local.length + size;
  }
  const end = new Uint8Array(22);
  const writer = new DataView(end.buffer);
  writer.setUint32(0, 0x06054b50, true);
  writer.setUint16(8, entries.length, true);
  writer.setUint16(10, entries.length, true);
  writer.setUint32(12, centralLength, true);
  writer.setUint32(16, localOffset, true);
  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
}

function saveFile(filename, blob) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function encodePng(surface) {
  return new Promise((resolve, reject) => {
    surface.toBlob(result => result ? resolve(result) : reject(new Error('PNG encoding failed.')), 'image/png');
  });
}

async function exportImage(asset, style, strokes, mask, view) {
  if (!asset.w || !asset.h) await originalSource(asset);
  const nativeMask = view === 'mask';
  const page = pageLayout(asset, nativeMask ? { ...style, layout: 'crop' } : style);
  if (!asset.file && view === 'original' && !page.art) {
    if (asset.source.startsWith('data:image/png;base64,')) {
      const encoded = asset.source.split(',')[1];
      return taggedPng(Uint8Array.from(atob(encoded), character => character.charCodeAt(0)), false, true);
    }
    if (new URL(asset.source).pathname.toLowerCase().endsWith('.png')) {
      const response = await fetch(asset.source);
      if (!response.ok) throw new Error(`The source image returned HTTP ${response.status}.`);
      return taggedPng(new Uint8Array(await response.arrayBuffer()), false, true);
    }
  }
  const base = await buildRaster(asset, style, mask, view, false);
  const drawing = canvas(base.width, base.height);
  paintDrawing(drawing, base, view === 'original' ? [] : strokes, null, clearBackground(view));
  let finished = drawing;
  if (nativeMask || page.art || drawing.width !== page.width || drawing.height !== page.height) {
    finished = canvas(page.width, page.height);
    const context = finished.getContext('2d');
    if (nativeMask || (page.art && view !== 'masked')) {
      context.fillStyle = nativeMask ? '#000' : '#fff';
      context.fillRect(0, 0, page.width, page.height);
    }
    context.imageSmoothingQuality = 'high';
    const frame = page.art ?? { x: 0, y: 0, width: page.width, height: page.height };
    context.drawImage(drawing, frame.x, frame.y, frame.width, frame.height);
  }
  const blob = await encodePng(finished);
  if (!page.art && asset.file) return blob;
  return taggedPng(new Uint8Array(await blob.arrayBuffer()), Boolean(page.art), !asset.file);
}

async function download(all) {
  if (state.exporting || !state.selected) return;
  finishSetting();
  state.exporting = true;
  controls();
  const view = state.view;
  const edits = structuredClone(state.edits);
  const files = (all ? activeAssets() : [byId[state.selected]]).map(asset => ({
    asset, style: styleFor(asset.id), mask: state.masks[asset.id],
  }));
  const includeHocCredit = files.some(({ asset }) => !asset.file);
  const entries = [];
  try {
    for (const [index, { asset, style, mask }] of files.entries()) {
      elements.status.textContent = `Preparing ${index + 1} of ${files.length}…`;
      await new Promise(resolve => requestAnimationFrame(resolve));
      const image = await exportImage(asset, style, edits[asset.id] ?? [], mask, view);
      const name = `${labelFor(asset)}.png`;
      if (all) entries.push({ name, bytes: new Uint8Array(await image.arrayBuffer()) });
      else saveFile(name, image);
    }
    if (all) {
      if (includeHocCredit) entries.push({
        name: 'Attribution.txt',
        bytes: utf8.encode('Images by HOC\nSource: https://github.com/nomram/atlasmodel\nUsage and credit: https://github.com/nomram/atlasmodel#image-use-and-attribution\n'),
      });
      const descriptor = { original: 'originals', masked: 'masked-images', sketch: 'drawings', plate: 'anatomy-plates',
        brush: 'paintbrush', pencil: 'colored-pencil' }[view];
      saveFile(`${includeHocCredit ? 'hoc' : 'sketch-studio'}-${descriptor}.zip`, buildZip(entries));
    }
    elements.status.textContent = all ? `${files.length} images exported as PNGs` : 'PNG exported';
  } catch (error) {
    console.error(error);
    elements.status.textContent = 'The export could not be completed. Try again.';
  } finally {
    state.exporting = false;
    controls();
  }
}

elements.one.addEventListener('click', () => download(false));
elements.all.addEventListener('click', () => download(true));
$('preview-modes').addEventListener('click', event => {
  const choice = event.target.closest('[data-view]');
  if (choice) setView(choice.dataset.view);
});
$('download-mask').addEventListener('click', async () => {
  if (!state.selected || state.exporting) return;
  const asset = byId[state.selected];
  const style = styleFor(asset.id);
  const strokeList = structuredClone(state.edits[asset.id] ?? []);
  const mask = state.masks[asset.id];
  state.exporting = true;
  controls();
  try {
    const image = await exportImage(asset, style, strokeList, mask, 'mask');
    saveFile(`${labelFor(asset)}_mask.png`, image);
    elements.status.textContent = 'Mask exported';
  } catch (error) {
    console.error(error);
    elements.status.textContent = 'The mask could not be exported.';
  } finally {
    state.exporting = false;
    controls();
  }
});
$('local-set').addEventListener('click', () => chooseSet('local'));
$('hoc-set').addEventListener('click', () => chooseSet('hoc'));
$('drawings-set').addEventListener('click', () => chooseSet('drawings'));
for (const id of ['add-files', 'open-empty']) $(id).addEventListener('click', () => $('files').click());
$('add-folder').addEventListener('click', () => $('folder').click());
for (const id of ['files', 'folder']) {
  $(id).addEventListener('change', event => {
    const files = Array.from(event.target.files);
    event.target.value = '';
    addLocalFiles(files);
  });
}
elements.stage.addEventListener('dragover', event => {
  if (!Array.from(event.dataTransfer.types).includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  elements.stage.classList.add('drop-target');
});
elements.stage.addEventListener('dragleave', event => {
  if (!elements.stage.contains(event.relatedTarget)) elements.stage.classList.remove('drop-target');
});
elements.stage.addEventListener('drop', event => {
  event.preventDefault();
  elements.stage.classList.remove('drop-target');
  addLocalFiles(event.dataTransfer.files);
});
$('auto-mask').addEventListener('click', () => {
  const active = state.masks[state.selected]?.mode === 'auto';
  updateMask(active ? null : { mode: 'auto' }, active ? 'Automatic outline removed' : 'Automatic outline applied');
});
$('import-mask').addEventListener('click', () => $('mask-file').click());
$('mask-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  const selected = state.selected;
  event.target.value = '';
  if (!file || !selected) return;
  try {
    await openLocalImage(file);
    updateMask({ mode: 'file', file, invert: false }, 'Mask imported', selected);
  } catch {
    elements.status.textContent = 'This mask could not be opened.';
  }
});
$('invert-mask').addEventListener('click', () => {
  const current = state.masks[state.selected];
  updateMask({ ...current, invert: !current.invert }, 'Mask inverted');
});
$('clear-mask').addEventListener('click', () => updateMask(null, 'Mask cleared'));
function fillPresetMenu(control, presets, defaultGroup) {
  const groups = new Map();
  for (const [id, preset] of Object.entries(presets)) {
    const name = preset.group ?? defaultGroup;
    if (!groups.has(name)) {
      const group = document.createElement('optgroup');
      group.label = name;
      groups.set(name, group);
      control.append(group);
    }
    groups.get(name).append(new Option(preset.label, id));
  }
}
fillPresetMenu($('brushPreset'), BRUSH_PRESETS, 'Paint');
fillPresetMenu($('pencilPreset'), PENCIL_PRESETS, 'Colored pencil');
async function loadRepositoryImages() {
  const response = await fetch(featureData.dataset.catalog);
  if (!response.ok) throw new Error(`The image catalog returned HTTP ${response.status}.`);
  const rows = await response.json();
  for (const { collection, source, mask, name } of rows) {
    if (!['hoc', 'drawings'].includes(collection)) continue;
    const url = new URL(source, document.baseURI);
    const cutout = mask ? new URL(mask, document.baseURI) : null;
    if (url.origin !== location.origin || (cutout && cutout.origin !== location.origin)) continue;
    const id = `repo-${source}`;
    const gallery = collections[collection];
    let label = name;
    let suffix = 2;
    while (gallery.some(asset => asset.label.toLowerCase() === label.toLowerCase())) label = `${name} (${suffix++})`;
    const asset = { id, label, set: collection, source: url.href, mask: cutout?.href };
    byId[id] = asset;
    gallery.push(asset);
  }
  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  for (const set of ['drawings', 'hoc']) {
    collections[set].sort((a, b) => names.compare(a.label, b.label));
    state.lastSelected[set] = collections[set][0]?.id ?? null;
  }
}

async function startStudio() {
  let catalogFailed = false;
  if (featureData.dataset.catalog) {
    elements.status.textContent = 'Loading preview…';
    try {
      await loadRepositoryImages();
    } catch (error) {
      console.error(error);
      catalogFailed = true;
    }
  }
  storedState();
  state.set = drawingAssets.length ? 'drawings' : (hocAssets.length ? 'hoc' : 'local');
  pickImage(state.lastSelected[state.set], true);
  if (catalogFailed) elements.status.textContent = 'The repository images could not be loaded.';
}

startStudio();
new ResizeObserver(fitPaper).observe(elements.stage);
