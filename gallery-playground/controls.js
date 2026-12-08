import { clamp, easings, models } from './field.js';
import approved from './approved-preset.json';

const range = (label, value, min, max, step = 0.01) => ({ label, value, min, max, step });
const choice = (label, value, options) => ({ label, value, options });

const groups = {
  Grid: {
    size: range('Cell Size', 150, 64, 320, 1),
    length: range('Gallery Length · columns', 72, 12, 240, 1),
    seed: { label: 'Seed', value: 42, min: 0, max: 2147483647, step: 1, type: 'number' },
  },
  Lens: {
    model: choice('Lens Model', 'wave', models),
    strength: range('Lens Strength', 0.88, 0, 1),
    horizontal: range('Horizontal Curvature', 0.75, -1, 1),
    vertical: range('Vertical Curvature', 0.68, -1, 2),
    radius: range('Radius', 1, 0.7, 1.8),
    depth: range('Depth', 0.76, 0, 1),
    perspective: range('Perspective', 0.55, 0, 1),
    phase: range('Wave Phase', 0.1, 0, 1),
    aberration: range('Edge Chromatic Aberration · px', 5.5, 0, 6, 0.1),
  },
  Motion: {
    sensitivity: range('Scroll Sensitivity', 1, 0.2, 2.5),
    maxVelocity: range('Max Velocity · px/s', 2000, 250, 4500, 25),
    acceleration: range('Acceleration', 1.1, 0.25, 2),
    inertia: range('Inertia', 0.62, 0, 0.95),
    damping: range('Damping', 0.72, 0.05, 1.5),
    resistance: range('Boundary Resistance', 0.55, 0, 1),
  },
  Elasticity: {
    elastic: { label: 'Enable', value: true },
    velocityInfluence: range('Velocity Influence', 0.65, 0, 1),
    elasticity: range('Elasticity', 0.6, 0, 1),
    deformationDamping: range('Deformation Damping', 0.7, 0, 1),
    direction: range('Direction Influence', 0.85, 0, 1),
    returnSpeed: range('Return Speed', 1, 0.25, 2),
  },
  Hover: {
    hover: { label: 'Enable', value: true },
    cursorPush: range('Cursor Pan · px', 30, 0, 48, 1),
    brightness: range('Brightness', 0.12, 0, 0.45),
    lift: range('Image Lift · px', 5, 0, 14, 0.5),
    hoverDuration: range('Duration · ms', 220, 0, 1000, 10),
  },
  Preview: {
    position: range('Gallery Position', 0, 0, 1, 0.001),
    progress: range('Lens Progress', 1, 0, 1, 0.001),
    lensDuration: range('Lens Duration · ms', 950, 150, 3000, 10),
    easing: choice('Easing', 'sine', Object.fromEntries(Object.keys(easings).map((name) => [name, name]))),
    diagnostics: { label: 'Diagnostics', value: false },
  },
  'Entrance Transition': {
    view: choice('Mode', 'gallery', { gallery: 'Gallery Only', entrance: 'PRODUCT → Gallery' }),
    entranceProgress: range('Total Progress', 0, 0, 1, 0.001),
    phaseA: range('Phase A Duration · ms', 540, 100, 2000, 10),
    phaseB: range('Phase B Duration · ms', 650, 100, 2500, 10),
    propagationDuration: range('Propagation Duration · ms', 1250, 200, 4000, 10),
    entranceLensDuration: range('Lens Duration · ms', 950, 150, 3000, 10),
    overlap: range('Phase Overlap', 0.5, 0, 0.9),
    gridOverlap: range('Grid Reveal Overlap · Phase B', 1, 0, 1),
    scaleEase: choice('Media Scale Easing', 'sine', { sine: 'Sine', smooth: 'Smooth', linear: 'Linear' }),
    moveEase: choice('Media Move Easing', 'smooth', { sine: 'Sine', smooth: 'Smooth', linear: 'Linear' }),
    seedColumn: range('Seed Column · viewport', 0.82, 0, 1),
    seedRow: range('Seed Row · viewport', 0.5, 0, 1),
    propagationSpeed: range('Propagation Speed', 1, 0.25, 4),
    propagationShape: choice('Propagation Shape', 'diamond', { diamond: 'Manhattan', round: 'Euclidean', square: 'Chebyshev' }),
    revealScale: range('Cell Reveal Scale', 0.94, 0.65, 1),
    revealOpacity: range('Cell Reveal Opacity', 0, 0, 1),
    softness: range('Front Softness · cells', 1.15, 0.1, 4),
    syncLens: { label: 'Sync Lens to Grid Start', value: true },
    lensOffset: range('Lens Start Offset · ms', -200, -750, 750, 10),
  },
};

const specs = Object.assign({}, ...Object.values(groups));
for (const [key, spec] of Object.entries(specs)) spec.value = approved.settings[key];
const storageKey = 'bruma.gallery.elastic-field.v2';
export const defaults = Object.fromEntries(Object.entries(specs).map(([key, spec]) => [key, spec.value]));
export const compactDefaults = approved.compact;
export const portraitDefaults = approved.portrait;
const deviceDefaults = approved.devices;

export function validate(data) {
  if (!data || typeof data !== 'object') throw Error('Некорректный пресет');
  return Object.fromEntries(Object.entries(specs).map(([key, spec]) => {
    const value = data[key];
    if (spec.options) return [key, Object.hasOwn(spec.options, value) ? value : spec.value];
    if (typeof spec.value === 'boolean') return [key, typeof value === 'boolean' ? value : spec.value];
    return [key, Number.isFinite(value) ? clamp(value, spec.min, spec.max) : spec.value];
  }));
}

export function readSettings() {
  try { return validate(JSON.parse(localStorage.getItem(storageKey))); }
  catch { return { ...defaults }; }
}

function validateProfile(data, profileDefaults) {
  const keys = Object.keys(profileDefaults);
  const values = validate({ ...profileDefaults, ...Object.fromEntries(keys
    .filter((key) => Number.isFinite(data?.[key])).map((key) => [key, data[key]])) });
  return Object.fromEntries(keys.map((key) => [key, values[key]]));
}

export const validateCompact = (data) => validateProfile(data, compactDefaults);
export const validatePortrait = (data) => validateProfile(data, portraitDefaults);

export function readCompactSettings() {
  try { return validateCompact(JSON.parse(localStorage.getItem(storageKey))?.compact); }
  catch { return { ...compactDefaults }; }
}

export function readPortraitSettings() {
  try { return validatePortrait(JSON.parse(localStorage.getItem(storageKey))?.portrait); }
  catch { return { ...portraitDefaults }; }
}

export function validateDevices(data) {
  return Object.fromEntries(Object.entries(deviceDefaults)
    .map(([device, values]) => [device, validateProfile(data?.[device], values)]));
}

export function readDeviceSettings() {
  try { return validateDevices(JSON.parse(localStorage.getItem(storageKey))?.devices); }
  catch { return validateDevices(); }
}

export function saveSettings(settings, compact, portrait, devices) {
  try { localStorage.setItem(storageKey, JSON.stringify({ ...settings, compact, portrait, devices })); }
  catch { /* The playground can run without browser storage. */ }
}

export function createControls(container, settings, change, actions) {
  const inputs = new Map();
  function button(label, event) {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = label;
    node.addEventListener('click', event);
    return node;
  }
  function buttons(parent, items) {
    const row = document.createElement('div');
    row.className = 'buttons';
    for (const [label, event] of items) row.append(button(label, event));
    parent.append(row);
  }
  function file(accept, multiple, receive) {
    const node = document.createElement('input');
    node.type = 'file';
    node.accept = accept;
    node.multiple = multiple;
    node.hidden = true;
    node.addEventListener('change', () => {
      receive([...node.files]);
      node.value = '';
    });
    container.before(node);
    return node;
  }
  const preset = file('.json,application/json', false, ([entry]) => { if (entry) actions.importPreset(entry); });

  for (const [heading, options] of Object.entries(groups)) {
    const section = document.createElement('details');
    section.open = heading === 'Lens' || (heading === 'Entrance Transition' && settings.view === 'entrance');
    const title = document.createElement('summary');
    title.textContent = heading;
    const body = document.createElement('div');
    body.className = 'settings';
    for (const [key, spec] of Object.entries(options)) {
      const wrapper = document.createElement('div');
      const line = document.createElement('div');
      line.className = 'setting-line';
      const label = document.createElement('label');
      label.htmlFor = 'setting-' + key;
      label.textContent = spec.label;
      line.append(label);
      const input = document.createElement(spec.options ? 'select' : 'input');
      input.id = label.htmlFor;
      let output;
      if (spec.options) {
        for (const [value, caption] of Object.entries(spec.options)) input.add(new Option(caption, value));
        line.append(input);
      } else if (typeof spec.value === 'boolean') {
        input.type = 'checkbox';
        line.append(input);
      } else {
        input.type = spec.type ?? 'range';
        input.min = spec.min;
        input.max = spec.max;
        input.step = spec.step;
        if (input.type === 'range') {
          output = document.createElement('output');
          output.htmlFor = input.id;
          line.append(output);
        } else line.append(input);
      }
      wrapper.append(line);
      if (output) wrapper.append(input);
      inputs.set(key, { input, output });
      input.addEventListener(input.type === 'number' ? 'change' : 'input', () => {
        const value = spec.options ? input.value : input.type === 'checkbox' ? input.checked : input.valueAsNumber;
        change(key, Number.isFinite(value) ? clamp(value, spec.min, spec.max) : value);
      });
      body.append(wrapper);
    }

    if (heading === 'Grid') {
      const artist = document.createElement('input');
      artist.type = 'text';
      artist.placeholder = 'Artist';
      artist.setAttribute('aria-label', 'Artist');
      const url = document.createElement('input');
      url.type = 'url';
      url.placeholder = 'Artist URL';
      url.setAttribute('aria-label', 'Artist URL');
      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.placeholder = 'Title';
      titleInput.setAttribute('aria-label', 'Title');
      const images = file('image/*', true, (files) => actions.importImages(files, {
        artist: artist.value.trim(), url: url.value.trim(), title: titleInput.value.trim(),
      }));
      body.append(artist, url, titleInput);
      buttons(body, [['Regenerate', actions.regenerate], ['Image Import', () => images.click()], ['Clear Imports', actions.clearImages]]);
    }
    if (heading === 'Preview') {
      buttons(body, [['Lens In', () => actions.lens(1)], ['Lens Out', () => actions.lens(0)], ['Reset Position', actions.resetPosition]]);
      buttons(body, [['Export JSON', actions.exportPreset], ['Import JSON', () => preset.click()], ['Reset Settings', actions.reset]]);
    }
    if (heading === 'Entrance Transition') {
      buttons(body, [['Play Forward', () => actions.entrance(1)], ['Play Reverse', () => actions.entrance(-1)],
        ['Pause', () => actions.entrance(0)], ['Reset', actions.resetEntrance]]);
    }
    section.append(title, body);
    container.append(section);
  }

  function sync(key) {
    const { input, output } = inputs.get(key);
    if (input.type === 'checkbox') input.checked = settings[key];
    else input.value = settings[key];
    if (output) output.value = ['position', 'progress', 'entranceProgress'].includes(key) ? Math.round(settings[key] * 100) + '%'
      : new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(settings[key]);
  }
  function syncAll() { Object.keys(specs).forEach(sync); }
  syncAll();
  return { sync, syncAll };
}
