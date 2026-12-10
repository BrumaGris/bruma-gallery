import { approvedMotion } from '../src/exhibition-motion.js';
import { clamp, createMesh, easings, makeLayout } from './field.js';
import { createFlatRenderer, createRenderer, resolution, textureLayers } from './renderer.js';
import { compactDefaults, createControls, defaults, portraitDefaults, readCompactSettings, readDeviceSettings,
  readPortraitSettings, readSettings, saveSettings, validate, validateCompact, validateDevices, validatePortrait } from './controls.js';
import { artistUrl, collection, createLibrary, savedImports } from './library.js';
import { createEntrance, seedGeometry } from './entrance.js';
import { createFooterRoute } from './footer.js';
import { footerWave } from './footer-motion.js';
import './footer.css';
import './footer-motion.css';

const $ = (selector) => document.querySelector(selector);
const gallery = $('#gallery');
let canvas = $('#surface');
const metrics = $('#metrics');
const artistLink = $('#artist-link');
const message = $('#message');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const desktopPointer = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
const compactViewport = matchMedia('(max-width: 1023px), (pointer: coarse)');
const portraitViewport = matchMedia('(orientation: portrait)');
const phoneViewport = matchMedia('(max-width: 599px), (pointer: coarse) and (max-width: 1023px) and (max-height: 599px)');
const iPad = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const query = new URLSearchParams(location.search);
const exhibitionFrame = window.parent !== window && query.has('exhibition') && window.frameElement;
const lab = import.meta.env.DEV && exhibitionFrame && query.has('motion-session') && parent.parent.motionLab;
if (import.meta.env.DEV && lab) window.addEventListener('keydown', lab.shortcut, true);
function exhibitionMotion() {
  if (import.meta.env.DEV && lab) return lab.values;
  return exhibitionFrame ? approvedMotion() : null;
}
const exhibitionVideo = exhibitionFrame && parent.document.querySelector('#era-05 video');
const footerStart = query.get('mode') === 'footer';
const review = footerStart || query.get('preset') === 'review';
const productStart = query.get('mode') === 'entrance';
const settings = review ? { ...defaults } : readSettings();
const profileKeys = [...Object.keys(compactDefaults), 'horizontal', 'perspective'];
const desktopSettings = Object.fromEntries(profileKeys.map((key) => [key, settings[key]]));
const compactSettings = review ? { ...compactDefaults } : readCompactSettings();
let devices = review ? validateDevices() : readDeviceSettings();
function activeProfile() {
  if (!iPad && phoneViewport.matches) return devices.mobile;
  if ((iPad || compactViewport.matches) && portraitViewport.matches) return devices.tablet;
  return iPad || compactViewport.matches ? compactSettings : desktopSettings;
}
const landscapeSettings = { vertical: settings.vertical };
const portraitSettings = review ? { ...portraitDefaults } : readPortraitSettings();
const activeOrientation = () => portraitViewport.matches ? portraitSettings : landscapeSettings;
const applyViewportSettings = () => Object.assign(settings, desktopSettings, activeOrientation(), activeProfile());
applyViewportSettings();
let galleryDemo = settings.view === 'gallery' ? settings.position : defaults.position;
if (productStart) settings.view = 'entrance';
if (footerStart) settings.view = 'gallery';
if (settings.view === 'entrance') {
  settings.position = 0;
  settings.entranceProgress = 0;
}
const mesh = createMesh();
const entrance = createEntrance(gallery, settings, schedule, () => {
  lastEntranceUI = settings.entranceProgress;
  controls.sync('entranceProgress');
  save();
}, go, reduced, exhibitionVideo);
const library = createLibrary(() => {
  updateLayers = true;
  schedule();
});
const empty = [-1, -1];
let renderer;
let layout;
let updateLayers = true;
let imports = [];
let importsRevision = 0;
let rect;
let limit = 0;
let position = 0;
let velocity = 0;
let impulse = 0;
let forwardWheel = false;
let reportedReady = false;
let driftDirection = 1;
let inputThisFrame = false;
const heldPointers = new Set();
const driftCellsPerSecond = 0.24;

function pauseDrift(delta = 0) {
  inputThisFrame = true;
  if (delta) driftDirection = Math.sign(delta);
  schedule();
}

function advanceDrift(dt, bounds) {
  if (exhibitionFrame && parent.document.documentElement.hasAttribute('data-menu-open')) return false;
  if (document.hidden || gallery.inert || footerRoute.moving || reduced.matches ||
      (entrance.active && !entrance.ready) || heldPointers.size || press || velocity || impulse || !limit) return false;
  const edge = driftDirection > 0 ? limit : 0;
  const drift = exhibitionMotion()?.drift ?? driftCellsPerSecond;
  if (!drift || position === edge || !library.available(layout, bounds)) return false;
  if (!inputThisFrame) {
    position = clamp(position + driftDirection * settings.size * drift * dt, 0, limit);
    settings.position = position / limit;
  }
  // Draw the new position even on the last frame at the edge.
  return true;
}
let deformation = 0;
let lens;
let previousFrame;
let frame;
let saveTimer;
let pointer;
let press;
const cursorPan = { x: 0, y: 0 };
let hoveredIndex = -1;
const hoverTracks = new Map();
let hoverPixels;
let statStart = 0;
let statCount = 0;
let lastPositionUI;
let wheelGate = -Infinity;
let wheelDirection = 0;
let entranceGeometry;

function feedback(text) {
  message.textContent = text;
  message.hidden = !text;
}

function schedule() {
  if (frame === undefined) frame = requestAnimationFrame(render);
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(storeSettings, 220);
}

function presetSettings() {
  return { ...settings, ...desktopSettings, ...landscapeSettings };
}

function storeSettings() {
  if (!review) saveSettings(presetSettings(), compactSettings, portraitSettings, devices);
}

function replaceSettings(values, compact = compactDefaults, portrait = portraitDefaults, nextDevices = validateDevices()) {
  Object.assign(settings, values);
  for (const key of profileKeys) desktopSettings[key] = values[key];
  Object.assign(compactSettings, compact);
  landscapeSettings.vertical = values.vertical;
  Object.assign(portraitSettings, portrait);
  devices = nextDevices;
  applyViewportSettings();
}

function sizeCanvas() {
  rect = gallery.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio, 1.65, 2560 / Math.max(rect.width, rect.height, 1));
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

function rebuild() {
  entrance.measure();
  entranceGeometry = undefined;
  sizeCanvas();
  const width = rect.width / settings.size;
  const height = rect.height / settings.size;
  const columns = Math.max(Math.round(settings.length), Math.ceil(width));
  const rows = Math.max(3, Math.ceil(height * 2) + 3);
  if (!layout || layout.columns !== columns || layout.rows !== rows ||
    layout.seed !== settings.seed || layout.count !== library.works.length) {
    layout = {
      ...makeLayout(columns, rows, library.works, settings.seed),
      seed: settings.seed,
      count: library.works.length,
    };
    updateLayers = true;
    hoveredIndex = -1;
    hoverTracks.clear();
    hoverPixels = new Uint8Array(layout.cells.length);
  }
  if (exhibitionFrame && exhibitionFrame.hidden && rect.width && rect.height && entrance.active) {
    library.prepare(layout, prepareEntranceGeometry().area);
  }
  limit = Math.max(0, columns * settings.size - rect.width);
  position = settings.position * limit;
  schedule();
}

function initRenderer() {
  renderer = undefined;
  try { renderer = createRenderer(canvas, mesh, library.works.length + 1); }
  catch (error) {
    console.warn('Gallery WebGL2:', error.message);
    const next = canvas.cloneNode();
    canvas.replaceWith(next);
    canvas = next;
  }
  if (!renderer) {
    renderer = createFlatRenderer(canvas, mesh);
    feedback('WebGL 2 недоступен. Плоская сетка работает в Canvas 2D.');
  } else feedback('');
  library.attach(renderer);
  entrance.restore(renderer);
  canvas.addEventListener('webglcontextlost', handleContextLoss);
  canvas.addEventListener('webglcontextrestored', handleContextRestore);
  updateLayers = true;
  schedule();
}

function handleContextLoss(event) {
  event.preventDefault();
  renderer = undefined;
  library.attach(null);
  entrance.restore(null);
  feedback('Графический контекст потерян. Ожидаю восстановления.');
}

function handleContextRestore() {
  initRenderer();
}

function move(now, dt) {
  const motion = exhibitionMotion() ?? settings;
  const old = position;
  if (reduced.matches || !motion.inertia) {
    position = clamp(position + impulse, 0, limit);
    velocity = deformation = 0;
  } else {
    if (impulse) {
      if (Math.sign(impulse) !== Math.sign(velocity)) velocity *= 0.28;
      velocity = clamp(velocity + impulse * 18 * settings.acceleration, -motion.maxVelocity, motion.maxVelocity);
    }
    if (!press?.dragging) {
      const direction = Math.sign(velocity);
      const remaining = direction < 0 ? position : limit - position;
      const edge = 1 - settings.resistance * 0.86 * (1 - clamp(remaining / (settings.size * 1.25), 0, 1));
      if (entrance.ready) velocity = direction * Math.min(Math.abs(velocity), Math.sqrt(24000 * remaining));
      position = clamp(position + velocity * dt * edge, 0, limit);
      velocity *= Math.exp(-dt * (1.3 + (1 - motion.inertia) * 7 + motion.damping * 3));
      if (position === 0 || position === limit || Math.abs(velocity) < 3) velocity = 0;
    } else if (now - press.time > 50) velocity = 0;
    const speed = clamp(velocity / motion.maxVelocity, -1, 1);
    const oriented = Math.abs(speed) * (1 - settings.direction) + speed * settings.direction;
    const target = settings.elastic ? oriented * settings.velocityInfluence * settings.elasticity : 0;
    const rate = (target ? 5 + settings.deformationDamping * 11 : settings.returnSpeed * 8) * dt;
    deformation += (target - deformation) * (1 - Math.exp(-rate));
    if (!target && Math.abs(deformation) < 0.0003) deformation = 0;
  }
  impulse = 0;
  if (forwardWheel && position > old && limit - position <= 2) {
    go(1);
    footerRoute.openFromWheel();
    return;
  }
  if (collapseAtEdge(old)) return;
  if (position !== old) {
    settings.position = limit ? position / limit : 0;
    save();
  }
  if (lens) {
    const step = (now - lens.before) / settings.lensDuration;
    settings.progress = reduced.matches ? lens.destination
      : clamp(settings.progress + step * Math.sign(lens.destination - settings.progress), 0, 1);
    lens.before = now;
    if (settings.progress === lens.destination) {
      lens = undefined;
      save();
    }
    controls.sync('progress');
  }
}

function cellAt(event) {
  if (!rect || !layout) return empty;
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return empty;
  const [col, row] = mesh.pick(x, y);
  return [clamp(col, 0, layout.columns - 1), clamp(row, 0, layout.rows - 1)];
}

const sameCell = (a, b) => a[0] === b[0] && a[1] === b[1];

function getWork(cell) {
  if (cell[0] < 0 || cell[1] < 0) return null;
  if (entrance.ready && entranceGeometry && sameCell(cell, entranceGeometry.seed.seed)) return null;
  return library.works[layout.cells[cell[1] * layout.columns + cell[0]]];
}

function updateHover(now, enabled) {
  const cell = pointer && !press?.dragging ? cellAt(pointer) : empty;
  const active = enabled && settings.hover && cell[0] >= 0 ? cell[1] * layout.columns + cell[0] : -1;
  const duration = reduced.matches ? 0 : settings.hoverDuration;
  const progress = (track) => {
    if (!track) return 0;
    if (!duration) return Number(track.rising);
    return clamp(track.from + (now - track.start) / duration * (track.rising ? 1 : -1), 0, 1);
  };
  function retarget(index, rising) {
    if (index >= 0) hoverTracks.set(index, { from: progress(hoverTracks.get(index)), rising, start: now });
  }
  if (active !== hoveredIndex) {
    retarget(hoveredIndex, false);
    retarget(active, true);
    hoveredIndex = active;
  }
  let changed = false;
  let animating = false;
  for (const [index, track] of hoverTracks) {
    const raw = progress(track);
    const level = Math.round(easings.smooth(raw) * 255);
    if (hoverPixels[index] !== level) {
      changed = true;
      hoverPixels[index] = level;
    }
    if (track.rising ? raw < 1 : raw > 0) animating = true;
    else if (!track.rising) hoverTracks.delete(index);
  }
  const work = enabled ? getWork(cell) : null;
  const link = work?.artistUrl;
  gallery.style.cursor = link ? 'pointer' : '';
  if (link) {
    artistLink.href = link;
    artistLink.textContent = work.artist || 'Сайт автора';
  }
  artistLink.hidden = !link;
  return {
    levels: hoverPixels,
    brightness: settings.brightness,
    lift: reduced.matches ? 0 : settings.lift,
    changed,
    animating,
  };
}

function updateCursorPan(dt, enabled) {
  if (reduced.matches || renderer.flat || !desktopPointer.matches) {
    cursorPan.x = cursorPan.y = 0;
    return false;
  }
  const strength = enabled && pointer ? settings.cursorPush : 0;
  const targetX = strength ? clamp((pointer.clientX - rect.left) / rect.width * 2 - 1, -1, 1) * strength : 0;
  const targetY = strength ? clamp((pointer.clientY - rect.top) / rect.height * 2 - 1, -1, 1) * strength : 0;
  const response = 1 - Math.exp(-dt / 0.09);
  cursorPan.x += (targetX - cursorPan.x) * response;
  cursorPan.y += (targetY - cursorPan.y) * response;
  const moving = Math.abs(targetX - cursorPan.x) >= 0.02 || Math.abs(targetY - cursorPan.y) >= 0.02;
  if (!moving) Object.assign(cursorPan, { x: targetX, y: targetY });
  return moving;
}

function showStats(now, dt, bounds, calls) {
  if (metrics.hidden || !renderer) return;
  statCount++;
  const elapsed = now - statStart;
  if (elapsed < 350) return;
  const { firstColumn, lastColumn, firstRow, lastRow } = bounds;
  const visible = (lastColumn - firstColumn + 1) * (lastRow - firstRow + 1);
  const fps = statStart ? (statCount * 1000 / elapsed).toFixed(0) : '…';
  const memory = renderer.flat ? 0 : ((library.works.length + 1) * resolution ** 2 * 4 + entrance.textureBytes) / 1048576;
  metrics.value = [
    renderer.flat ? 'Canvas 2D' : 'WebGL 2',
    fps + ' FPS · ' + (dt * 1000).toFixed(1) + ' ms',
    '≤' + visible + ' visible cells · ' + library.loaded + ' unique textures',
    calls + ' draw calls · ' + memory.toFixed(1) + ' MiB GPU',
    library.loading + ' loading · ' + library.failed + ' failed',
  ].join('\n');
  statStart = now;
  statCount = 0;
}

function prepareEntranceGeometry() {
  if (entranceGeometry) return entranceGeometry;
  const flat = mesh.update(rect.width, rect.height, layout, settings, 0, 0, 0);
  const lensed = mesh.update(rect.width, rect.height, layout, settings, 1, 0, 0);
  const area = {
    firstColumn: Math.min(flat.firstColumn, lensed.firstColumn),
    lastColumn: Math.max(flat.lastColumn, lensed.lastColumn),
    firstRow: Math.min(flat.firstRow, lensed.firstRow),
    lastRow: Math.max(flat.lastRow, lensed.lastRow),
  };
  entranceGeometry = { area, seed: seedGeometry(rect, layout, settings, area, mesh) };
  return entranceGeometry;
}

function render(now) {
  frame = undefined;
  const rawDelta = previousFrame === undefined ? 1 / 60 : (now - previousFrame) / 1000;
  const dt = Math.min(rawDelta, 0.05);
  const leaving = footerRoute.step(dt * 1000);
  if (!renderer || !layout || !rect.width || !rect.height) {
    previousFrame = undefined;
    if (footerRoute.moving) schedule();
    return;
  }
  if (exhibitionFrame?.hidden && entrance.active) {
    library.prepare(layout, prepareEntranceGeometry().area);
    previousFrame = undefined;
    return;
  }
  previousFrame = now;
  if (!leaving && (!entrance.active || entrance.ready)) move(now, dt);
  else if (!leaving) {
    deformation *= Math.exp(-dt * 14);
    if (Math.abs(deformation) < 0.0003) deformation = 0;
  }
  let state;
  let warmArea;
  if (entrance.active) {
    const { area, seed } = prepareEntranceGeometry();
    if (!entrance.ready) {
      warmArea = area;
      library.prepare(layout, warmArea);
    }
    const tilesReady = !warmArea || library.available(layout, warmArea);
    const fontsReady = !exhibitionFrame || document.fonts.status === 'loaded';
    state = entrance.step(dt, renderer, tilesReady, seed, fontsReady);
  }
  const amount = (state?.lens ?? easings[settings.easing](settings.progress)) * (leaving?.lens ?? 1);
  const panMoving = updateCursorPan(dt, !leaving && (!entrance.active || entrance.ready) && !press);
  const bounds = mesh.update(rect.width, rect.height, layout, settings,
    renderer.flat ? 0 : amount, renderer.flat ? 0 : deformation * (leaving?.lens ?? 1), settings.position,
    cursorPan.x, cursorPan.y);
  if (entrance.active) entrance.placeEye(mesh, rect);
  if (!renderer.flat) entrance.updateSeed(renderer, state?.seedVisible === false ? null : state?.seed, bounds);
  if (!warmArea || entrance.ready) {
    const direction = Math.sign(velocity) || driftDirection;
    const columnsAhead = Math.min(layout.columns, 4 + Math.ceil(Math.abs(velocity) * 0.6 / settings.size));
    library.prepare(layout, bounds, direction * columnsAhead);
  }
  if (updateLayers) {
    renderer.setLayout(layout, layout.cells.map((index) => library.layer(index)), hoverPixels);
    updateLayers = false;
  }
  if (exhibitionFrame && !exhibitionFrame.hidden) {
    const ready = entrance.ready && (reportedReady || library.available(layout, bounds));
    if (ready !== reportedReady) {
      reportedReady = ready;
      if (import.meta.env.DEV && lab && ready && exhibitionFrame.dataset.destination) {
        const target = exhibitionFrame.dataset.destination;
        delete exhibitionFrame.dataset.destination;
        go(target === 'start' ? 0 : 1);
        if (target === 'footer') { footerRoute.warm(); footerRoute.openImmediately(); }
      }
      exhibitionFrame.dispatchEvent(new CustomEvent('bruma-gallery-ready', { detail: ready }));
    }
  }
  const highlight = updateHover(now, !leaving && (!entrance.active || entrance.ready));
  highlight.aberration = settings.aberration * amount;
  const exit = leaving ? footerWave(mesh, bounds, leaving.unfold, settings) : null;
  const calls = renderer.draw(highlight, bounds, rect.width, rect.height, settings.size, state, exit);
  if (exhibitionFrame && settings.entranceProgress > 0) delete exhibitionFrame.dataset.preparing;
  showStats(now, rawDelta, bounds, calls);
  if (lastPositionUI !== settings.position) {
    if (settings.position >= 0.8) footerRoute.warm();
    lastPositionUI = settings.position;
    controls.sync('position');
  }
  const drifting = !leaving && advanceDrift(dt, bounds);
  inputThisFrame = false;
  if (drifting || footerRoute.moving || velocity || deformation || lens || entrance.moving || highlight.animating || panMoving || !metrics.hidden) schedule();
  else previousFrame = undefined;
}

function go(value) {
  forwardWheel = false;
  settings.position = clamp(value, 0, 1);
  position = settings.position * limit;
  velocity = impulse = 0;
  schedule();
  save();
}

function change(key, value) {
  if (typeof value === 'number' && !Number.isFinite(value)) return controls.sync(key);
  if (key === 'position' && entrance.active && !entrance.ready) return controls.sync(key);
  if (key === 'view' && settings.view === 'gallery') galleryDemo = settings.position;
  settings[key] = value;
  const profile = activeProfile();
  if (Object.hasOwn(profile, key)) profile[key] = value;
  else if (Object.hasOwn(desktopSettings, key)) desktopSettings[key] = value;
  else if (key === 'vertical') activeOrientation().vertical = value;
  if (['model', 'strength', 'horizontal', 'vertical', 'radius', 'depth', 'perspective', 'phase',
    'seedColumn', 'seedRow', 'propagationShape'].includes(key)) entranceGeometry = undefined;
  if (key === 'view') {
    lens = undefined;
    deformation = 0;
    entrance.setMode();
    if (entrance.active) entrance.reset();
    else go(galleryDemo);
  }
  if (key === 'entranceProgress') {
    if (!entrance.active) {
      galleryDemo = settings.position;
      settings.view = 'entrance';
      entrance.setMode();
      entrance.reset();
      controls.sync('view');
    }
    settings.entranceProgress = Number(lastEntranceUI);
    entrance.seek(value);
  }
  if (key === 'position') go(value);
  if (key === 'progress') lens = undefined;
  if (['size', 'length', 'seed'].includes(key)) rebuild();
  if (key === 'diagnostics') {
    metrics.hidden = !value || panel.hidden;
    statStart = 0;
  }
  controls.sync(key);
  schedule();
  save();
}
let lastEntranceUI = settings.entranceProgress;

function replaceImports(entries) {
  imports = entries;
  library.replace(imports);
  renderer?.dispose();
  initRenderer();
  layout = undefined;
  rebuild();
}

const controls = createControls($('#sections'), settings, change, {
  entrance(direction) {
    if (!entrance.active) change('view', 'entrance');
    startEntrance(direction);
  },
  resetEntrance() {
    if (!entrance.active) change('view', 'entrance');
    entrance.reset();
  },
  lens(destination) {
    lens = { destination, before: performance.now() };
    schedule();
  },
  resetPosition: () => go(0),
  regenerate: () => change('seed', (settings.seed + 1) % 2147483648),
  reset() {
    replaceSettings(defaults);
    entrance.setMode();
    lens = undefined;
    deformation = 0;
    galleryDemo = defaults.position;
    go(defaults.position);
    metrics.hidden = true;
    rebuild();
    controls.syncAll();
  },
  exportPreset() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({
      version: 1, settings: presetSettings(), compact: compactSettings, portrait: portraitSettings, devices,
    }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bruma-elastic-field.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  async importPreset(file) {
    try {
      const payload = JSON.parse(await file.text());
      if (payload.version !== 1) throw Error('Неподдерживаемая версия пресета');
      replaceSettings(validate(payload.settings), validateCompact(payload.compact), validatePortrait(payload.portrait), validateDevices(payload.devices));
      lens = undefined;
      const target = settings.entranceProgress;
      entrance.setMode();
      if (entrance.active) {
        entrance.reset();
        entrance.seek(target);
      }
      go(settings.position);
      metrics.hidden = !settings.diagnostics || panel.hidden;
      rebuild();
      controls.syncAll();
      feedback('Пресет загружен.');
    } catch (error) {
      feedback(error.message || 'Не удалось прочитать пресет.');
    }
  },
  async importImages(files, metadata) {
    const remaining = textureLayers - 1 - collection.length - imports.length;
    const usable = files.filter((file) => file.type.startsWith('image/') && file.type !== 'image/svg+xml');
    const next = usable.slice(0, remaining).map((file) => ({
      id: crypto.randomUUID(), file, artist: metadata.artist,
      artistUrl: artistUrl(metadata.url), title: metadata.title || file.name.replace(/\.[^.]+$/, ''),
    }));
    if (!next.length) return feedback(remaining ? 'Выберите растровые изображения.' : 'Библиотека заполнена.');
    importsRevision++;
    replaceImports([...imports, ...next]);
    feedback(next.length + ' изображений добавлено.' + (next.length < files.length ? ' Часть файлов пропущена.' : ''));
    try { await savedImports(imports); }
    catch { feedback('Изображения доступны до перезагрузки. Хранилище браузера недоступно.'); }
  },
  async clearImages() {
    importsRevision++;
    replaceImports([]);
    try { await savedImports([]); feedback('Импортированные изображения удалены.'); }
    catch { feedback('Импорт очищен в текущем сеансе.'); }
  },
});

const panel = $('#controls');
const show = $('#show-controls');
const footerRoute = createFooterRoute({
  footer: $('#gallery-footer'),
  gallery,
  overlays: [panel, show, metrics],
  schedule,
  reduced,
  stopGallery() {
    velocity = impulse = 0;
    lens = undefined;
  },
  atGalleryEnd: () => (!entrance.active || entrance.ready) && position >= limit && !press?.dragging,
  restoreGalleryEnd() {
    pauseDrift(-1);
    deformation = 0;
    go(1);
  },
});
function togglePanel(hidden) {
  panel.hidden = hidden;
  show.hidden = !hidden;
  metrics.hidden = hidden || !settings.diagnostics;
  (hidden ? gallery : $('#hide')).focus({ preventScroll: true });
  schedule();
}
$('#hide').addEventListener('click', () => togglePanel(true));
show.addEventListener('click', () => togglePanel(false));

function startEntrance(direction) {
  if (direction > 0 && !entrance.ready) driftDirection = 1;
  velocity = impulse = 0;
  lens = undefined;
  entrance.play(direction);
}

function collapseAtEdge(previousPosition) {
  // Only a gesture or its remaining momentum can cross this boundary.
  if (!entrance.ready || position >= previousPosition || position > 2) return false;
  go(0);
  if (press) press.entrance = true;
  wheelGate = performance.now();
  wheelDirection = -1;
  startEntrance(-1);
  return true;
}

gallery.addEventListener('wheel', (event) => {
  if (event.ctrlKey) return;
  event.preventDefault();
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.width : 1;
  pauseDrift(delta);
  if (footerRoute.galleryWheel(event, delta * unit)) return;
  const direction = Math.sign(delta);
  const previous = wheelGate;
  if (entrance.active && (!entrance.ready || event.timeStamp - previous < 180 ||
    (direction < 0 && settings.position <= 0.0001))) {
    wheelGate = event.timeStamp;
    if ((event.timeStamp - previous >= 180 || (direction !== wheelDirection && Math.abs(delta) > 16)) && direction) {
      if (settings.entranceProgress > 0 || direction > 0) startEntrance(direction);
    }
    wheelDirection = direction;
    return;
  }
  forwardWheel = !exhibitionFrame && delta > 0;
  impulse += clamp(delta * unit, -300, 300) * (exhibitionMotion()?.wheel ?? settings.sensitivity);
  schedule();
}, { passive: false });

document.addEventListener('pointerdown', (event) => {
  heldPointers.add(event.pointerId);
  pauseDrift();
}, true);
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, (event) => {
    heldPointers.delete(event.pointerId);
    pauseDrift();
  }, true);
}
window.addEventListener('blur', () => { heldPointers.clear(); });
document.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'mouse') pauseDrift();
}, true);

gallery.addEventListener('pointerdown', (event) => {
  if (event.target === artistLink || !event.isPrimary || event.button !== 0) return;
  // Clicking the already focused field can leave :focus-visible active in the iframe.
  gallery.dataset.pointerFocus = '';
  forwardWheel = false;
  press = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, cell: cellAt(event), dragging: false,
    footerOrigin: footerRoute.pointerOrigin(event) };
  gallery.setPointerCapture(event.pointerId);
  velocity = impulse = 0;
});

gallery.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'mouse') pointer = event;
  if (press?.id === event.pointerId) {
    const dx = press.x - event.clientX;
    const dy = press.y - event.clientY;
    if (!press.dragging && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
      press.dragging = true;
      press.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      const direction = Math.sign(press.axis === 'x' ? dx : dy);
      if (entrance.active && (!entrance.ready || (direction < 0 && settings.position <= 0.0001))) {
        press.entrance = true;
        if (settings.entranceProgress > 0 || direction > 0) startEntrance(direction);
      }
    }
    if (press.dragging && !press.entrance) {
      if (footerRoute.forwardSwipe(press.footerOrigin, event, 8)) return;
      press.footerOrigin = null;
      const delta = (press.axis === 'x' ? dx : dy) * (exhibitionMotion()?.touch ?? settings.sensitivity);
      pauseDrift(delta);
      const previousPosition = position;
      position = clamp(position + delta, 0, limit);
      settings.position = limit ? position / limit : 0;
      const speed = delta * 1000 / Math.max(10, event.timeStamp - press.time);
      const max = exhibitionMotion()?.maxVelocity ?? settings.maxVelocity;
      velocity = clamp(velocity * 0.45 + speed * 0.55, -max, max);
      Object.assign(press, { x: event.clientX, y: event.clientY, time: event.timeStamp });
      collapseAtEdge(previousPosition);
    }
  }
  schedule();
});

function releasePointer(event) {
  if (press?.id !== event.pointerId) return;
  const canceled = event.type !== 'pointerup';
  if (canceled || reduced.matches || event.timeStamp - press.time > 90) velocity = 0;
  if (!canceled && footerRoute.forwardSwipe(press.footerOrigin, event)) {
    press = undefined;
    gallery.releasePointerCapture(event.pointerId);
    footerRoute.open();
    return;
  }
  if (!press.dragging && !canceled && sameCell(press.cell, cellAt(event))) {
    const work = getWork(press.cell);
    if (work?.artistUrl) window.open(work.artistUrl, '_blank', 'noopener,noreferrer');
  }
  press = undefined;
  save();
  schedule();
}

gallery.addEventListener('pointerup', releasePointer);
gallery.addEventListener('pointercancel', releasePointer);
gallery.addEventListener('lostpointercapture', releasePointer);
gallery.addEventListener('pointerleave', () => {
  pointer = undefined;
  schedule();
});

gallery.addEventListener('blur', () => { delete gallery.dataset.pointerFocus; });

gallery.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target !== gallery) return;
  delete gallery.dataset.pointerFocus;
  forwardWheel = false;
  const inDirection = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(event.key);
  const outDirection = ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(event.key);
  if (inDirection || outDirection) pauseDrift(inDirection ? 1 : -1);
  if (footerRoute.galleryKey(event, inDirection, outDirection)) return;
  if (entrance.active && (inDirection || outDirection) &&
    (!entrance.ready || (outDirection && settings.position <= 0.0001))) {
    event.preventDefault();
    if (!event.repeat && (inDirection || settings.entranceProgress > 0)) startEntrance(inDirection ? 1 : -1);
    return;
  }
  if (entrance.active && !entrance.ready) return;
  if (event.key === 'Home' || event.key === 'End') go(Number(event.key === 'End'));
  else if (['ArrowDown', 'ArrowRight', 'PageDown'].includes(event.key)) impulse += 105;
  else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(event.key)) impulse -= 105;
  else return;
  event.preventDefault();
  schedule();
});

const observer = new ResizeObserver(rebuild);
observer.observe(gallery);
reduced.addEventListener('change', schedule);
document.addEventListener('visibilitychange', schedule);
function refreshViewportSettings() {
  applyViewportSettings();
  rebuild();
  controls.syncAll();
}
compactViewport.addEventListener('change', refreshViewportSettings);
portraitViewport.addEventListener('change', refreshViewportSettings);
phoneViewport.addEventListener('change', refreshViewportSettings);
window.addEventListener('pagehide', storeSettings);
initRenderer();
rebuild();
entrance.setMode();
if (exhibitionFrame) {
  panel.hidden = show.hidden = true;
  const header = parent.document.querySelector('.hero__header');
  const onHeaderPointer = () => pauseDrift();
  header?.addEventListener('pointermove', onHeaderPointer);
  const menuObserver = new MutationObserver(schedule);
  window.addEventListener('pagehide', () => {
    header?.removeEventListener('pointermove', onHeaderPointer);
    menuObserver.disconnect();
  }, { once: true });
  menuObserver.observe(parent.document.documentElement, {
    attributes: true, attributeFilter: ['data-menu-open'],
  });
  document.querySelector('.gallery-footer').addEventListener('click', (event) => {
    const link = event.target.closest('a.gallery-footer__card');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    exhibitionFrame.dispatchEvent(new CustomEvent('bruma-era-link', {
      bubbles: true, detail: link.querySelector('[data-era]').dataset.era,
    }));
  });
  window.startExhibitionGallery = () => {
    reportedReady = false;
    rebuild();
    gallery.focus({ preventScroll: true });
    startEntrance(1);
  };
  exhibitionFrame.dispatchEvent(new Event('bruma-gallery-initialized'));
}
// The standalone local playground and the exhibition run on separate ports.
if (!exhibitionFrame && ['5198', '5199'].includes(location.port)) {
  for (const link of document.querySelectorAll('a.gallery-footer__card')) {
    const destination = new URL(link.href);
    destination.port = '5187';
    link.href = destination.href;
  }
}
if (review && !productStart && !footerStart) entrance.seek(1);
metrics.hidden = !settings.diagnostics;
if (footerStart) footerRoute.openImmediately();
savedImports().then((items) => {
  if (!importsRevision && items.length) replaceImports(items);
}).catch(() => {});
