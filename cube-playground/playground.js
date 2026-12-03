import galleryHtml from '../index.html?raw';
import { createCubeStage } from './cube-stage.js';
import { projectionBounds } from './cube-geometry.js';
import { exhibits } from './exhibits.js';
import { defaults, fields, readConfig, transitionOrder, transitionTypes } from './motion-config.js';
import { watchSceneGestures } from '../src/scene-gestures.js';

const byId = (id) => document.getElementById(id);
const template = document.createElement('template');
template.innerHTML = galleryHtml.replaceAll('/images/', import.meta.env.BASE_URL + 'images/');
const original = template.content;
const prompt = original.querySelector('#era-02');
prompt.lang = 'en';
const exhibit = prompt.querySelector('.era-slide__exhibit-copy:last-child');
exhibit.setAttribute('data-exhibit-visible', '');
exhibit.parentElement.replaceChildren(exhibit);
prompt.querySelector('[data-exhibit-number]').textContent = '3';
prompt.querySelector('[data-exhibit-announcement]').textContent = 'Slide 3 of 3';
const promptVideo = prompt.querySelector('video:last-child');
const promptSource = 'Era_02_Slide_03.mp4';
promptVideo.hidden = false;
promptVideo.querySelector('template').remove();
promptVideo.parentElement.replaceChildren(promptVideo);

function createSlide(item, index) {
  if (!item.era) return prompt;
  const slide = prompt.cloneNode(true);
  const { era, number, title, description } = item;
  slide.id = `cube-exhibit-${index}`;
  slide.classList.add('cube-slide');
  slide.classList.toggle('era-slide--media-first', era.mediaFirst === true);
  slide.dataset.era = era.key;
  const heading = slide.querySelector('.era-slide__title');
  heading.id = `cube-era-title-${index}`;
  slide.setAttribute('aria-labelledby', heading.id);
  const [label, subtitle, dates] = slide.querySelectorAll('.era-slide__era p');
  label.textContent = `Era ${era.number}`;
  heading.textContent = era.title;
  subtitle.textContent = era.description;
  dates.textContent = era.dates;
  slide.querySelector('.era-slide__exhibit h3').textContent = title;
  slide.querySelector('.era-slide__exhibit p').textContent = description;
  slide.querySelector('[data-exhibit-number]').textContent = number;
  slide.querySelector('[data-exhibit-announcement]').textContent = `Slide ${number} of 3`;
  slide.querySelector('video').setAttribute('aria-label', title);
  // Reserve the same caption height for every exhibit, including wrapped translations.
  const caption = slide.querySelector('.era-slide__exhibit-copy');
  for (const other of exhibits.filter((entry) => entry.era === era && entry !== item)) {
    const sizer = caption.cloneNode(true);
    sizer.classList.add('cube-caption-sizer');
    sizer.setAttribute('aria-hidden', 'true');
    sizer.removeAttribute('id');
    for (const node of sizer.querySelectorAll('[id]')) node.removeAttribute('id');
    sizer.querySelector('h3').textContent = other.title;
    sizer.querySelector('p').textContent = other.description;
    caption.parentElement.append(sizer);
  }
  return slide;
}

const header = original.querySelector('.hero__header');
header.lang = 'en';
byId('header-preview').append(header);
const stage = byId('gallery');
const control = byId('exhibit');
const status = byId('media-status');
const panel = byId('controls');
const edgeControl = byId('edge');
const typeControl = byId('motion-type');
const progressControl = byId('progress');
const diagnostics = byId('diagnostics');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const storageKey = 'bruma-cube-motion-release-1';
const button = (action) => panel.querySelector(`[data-action="${action}"]`);
const percent = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });
let saved;
try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
const configs = readConfig(saved?.transitions);
const sources = [promptSource, ...['03', '04'].flatMap(era =>
  [1, 2, 3].map(index => 'Era_' + era + '_Slide_0' + index + '.mp4')
)].map(file => import.meta.env.BASE_URL + 'videos/' + file);
let current = 0;
let jump = null;
let active;
let frame = 0;
let lastDirection = 1;
let frozen = false;
let playing = new Set();
let diagnosticAt = -Infinity;

const slides = exhibits.map((item, index) => {
  control.add(new Option(`${item.era?.title ?? 'Prompt'} / ${item.title}`, index));
  return createSlide(item, index);
});
const cube = createCubeStage(stage, slides);

transitionOrder.forEach((_, edge) => {
  edgeControl.add(new Option(`${exhibits[edge].title} → ${exhibits[edge + 1].title}`, edge));
});
transitionTypes.forEach(({ label }, index) => typeControl.add(new Option(label, index)));

function feedback(message) { byId('feedback').textContent = message; }
function store() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      transitions: configs, showHeader: byId('show-header').checked,
    }));
  } catch {}
}

function prepare(index) {
  const video = cube.videos[index];
  if (!video || video.hasAttribute('src')) return;
  video.muted = true;
  video.preload = 'auto';
  video.src = sources[index];
}

function ready(index) {
  return cube.videos[index].readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
}

function playOnly(indices) {
  for (const index of playing) {
    if (frozen || !indices.includes(index)) {
      cube.videos[index].autoplay = false;
      cube.videos[index].pause();
    }
  }
  if (!frozen) {
    for (const index of indices) {
      const video = cube.videos[index];
      video.autoplay = true;
      if (video.paused) video.play().catch(() => {});
    }
  }
  playing = new Set(indices);
}

function prepareNeighbor() {
  const neighbor = current + lastDirection;
  prepare(cube.videos[neighbor] ? neighbor : current - lastDirection);
}

function setEdge(edge) {
  edgeControl.value = edge;
  typeControl.value = transitionOrder[edge];
  renderFields();
}

function updateTimeline() {
  const progress = active?.progress ?? Number(current > Number(edgeControl.value));
  progressControl.value = progress * 100;
  byId('progress-value').value = `${percent.format(progress * 100)}%`;
  button('back').disabled = !ownsDirection(-1);
  button('forward').disabled = !ownsDirection(1);
  button('pause').disabled = !active;
  const pauseLabel = active && !active.running ? 'Продолжить' : 'Пауза';
  if (button('pause').textContent !== pauseLabel) button('pause').textContent = pauseLabel;
}

function settle(index, edge = Math.min(index, slides.length - 2)) {
  active = undefined;
  jump = null;
  current = index;
  cube.settle(index);
  control.value = index;
  prepare(index);
  playOnly([index]);
  status.value = ready(index) ? '' : 'Загружаю видео…';
  if (ready(index)) prepareNeighbor();
  setEdge(edge);
  updateTimeline();
  if (!diagnostics.hidden) diagnostics.value = 'Диагностика появится во время поворота.';
}

function select(index) {
  if (ready(index) || index === current) {
    settle(index);
    return;
  }
  settle(current);
  jump = index;
  control.value = index;
  status.value = 'Загружаю видео…';
  prepare(index);
}

function requestFrame() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function begin(edge, progress, direction, running) {
  if (active?.edge !== edge) {
    if (active) settle(current, edge);
    active = { edge, progress, direction, running, intervals: [], started: false };
    diagnosticAt = -Infinity;
    prepare(edge);
    prepare(edge + 1);
    setEdge(edge);
  } else {
    Object.assign(active, { progress, direction, running, previous: undefined });
  }
  jump = null;
  if (!ready(edge) || !ready(edge + 1)) status.value = 'Готовлю видео перехода…';
  requestFrame();
  updateTimeline();
}

function ownsDirection(direction) {
  if (active) return true;
  return current + direction >= 0 && current + direction < slides.length;
}

function navigate(direction) {
  if (!ownsDirection(direction)) return false;
  if (!active) {
    lastDirection = direction;
    begin(Math.min(current, current + direction), direction > 0 ? 0 : 1, direction, true);
    return true;
  }
  if (active.running && active.direction === direction) return false;
  const endpoint = direction > 0 ? 1 : 0;
  lastDirection = direction;
  if (active.progress === endpoint) settle(active.edge + endpoint, active.edge);
  else {
    if (!active.running) active.previous = undefined;
    active.direction = direction;
    active.running = true;
    requestFrame();
    updateTimeline();
  }
  return true;
}

function updateDiagnostics(now, state, projection) {
  if (diagnostics.hidden || now - diagnosticAt < 200) return;
  diagnosticAt = now;
  const { intervals } = state;
  const average = intervals.length ? intervals.reduce((sum, value) => sum + value, 0) / intervals.length : 0;
  const long = intervals.filter((value) => value > 20).length;
  const { width, height } = projectionBounds(projection);
  const videos = [...playing].filter((index) => !cube.videos[index].paused).length;
  diagnostics.value = [
    average ? `${percent.format(1000 / average)} кадр/с · ${percent.format(average)} мс/кадр · свыше 20 мс: ${long}/${intervals.length}` : 'Пока нет замеров времени кадра.',
    `Угол ${percent.format(projection.angle)}° · камера ${Math.round(projection.distance)} пкс · отдаление ${Math.round(projection.pullback)} пкс`,
    `Проекция ${Math.round(width)} × ${Math.round(height)} пкс · видео: ${videos}`,
  ].join('\n');
}

function tick(now) {
  frame = 0;
  const state = active;
  if (!state) return;
  const { edge } = state;
  if (cube.videos[edge].error || cube.videos[edge + 1].error) {
    settle(current, edge);
    status.value = 'Переход пропущен: не удалось загрузить видео.';
    return;
  }
  // An established rotation can continue on the last decoded frame during buffering.
  if (!state.started && (!ready(edge) || !ready(edge + 1))) return;
  if (reducedMotion.matches) {
    const endpoint = state.running ? Number(state.direction > 0) : Number(state.progress >= 0.5);
    settle(edge + endpoint, edge);
    return;
  }
  const type = transitionOrder[edge];
  const config = configs[type];
  if (!state.started) {
    cube.start(edge, transitionTypes[type].scope, current, config.scrambleDuration);
    state.started = true;
    diagnosticAt = -Infinity;
    status.value = '';
    playOnly([edge, edge + 1]);
  }
  if (state.remeasure) {
    if (state.resetText) cube.prepareText(config.scrambleDuration);
    cube.measure();
    state.remeasure = state.resetText = false;
  }
  if (state.running && state.previous !== undefined) {
    const elapsed = now - state.previous;
    state.progress = Math.max(0, Math.min(1, state.progress + elapsed * state.direction / config.duration));
    if (!diagnostics.hidden && elapsed > 0) {
      state.intervals.push(elapsed);
      if (state.intervals.length > 120) state.intervals.shift();
    }
    if (state.progress === (state.direction > 0 ? 1 : 0)) {
      settle(edge + state.progress, edge);
      return;
    }
  }
  state.previous = state.running ? now : undefined;
  const projection = cube.render(state.progress, config);
  if (projection) updateDiagnostics(now, state, projection);
  updateTimeline();
  if (state.running) requestFrame();
}

cube.videos.forEach((video, index) => {
  const loaded = () => {
    if (jump === index) settle(index);
    else if (active && (index === active.edge || index === active.edge + 1)) requestFrame();
    else if (current === index && !active && jump === null) {
      status.value = '';
      prepareNeighbor();
    }
  };
  video.addEventListener('loadeddata', loaded);
  video.addEventListener('canplay', loaded);
  video.addEventListener('error', () => {
    if (active && (index === active.edge || index === active.edge + 1)) requestFrame();
    else if (jump === index || current === index) {
      jump = null;
      control.value = current;
      status.value = 'Видео недоступно.';
    }
  });
});

const fieldInputs = {};
for (const [key, field] of Object.entries(fields)) {
  const row = document.createElement('div');
  row.className = 'parameter';
  const label = document.createElement('label');
  const input = document.createElement(field.options ? 'select' : 'input');
  const output = document.createElement('output');
  input.id = `parameter-${key}`;
  label.htmlFor = input.id;
  label.textContent = field.label;
  if (field.options) {
    for (const [value, name] of Object.entries(field.options)) input.add(new Option(name, value));
  } else {
    input.type = field.type ?? 'range';
    if (field.min !== undefined) Object.assign(input, { min: field.min, max: field.max, step: field.step });
  }
  output.setAttribute('for', input.id);
  input.addEventListener('input', () => {
    const index = Number(typeControl.value);
    const value = input.type === 'checkbox' ? input.checked
      : input.type === 'range' ? input.valueAsNumber : field.numeric ? Number(input.value) : input.value;
    configs[index][key] = value;
    renderFields();
    store();
    if (active && transitionOrder[active.edge] === index) refresh(key === 'scrambleDuration');
  });
  row.append(label, input);
  if (field.min !== undefined) row.append(output);
  byId('parameters').append(row);
  fieldInputs[key] = { row, input, output };
}

function renderFields() {
  const index = Number(typeControl.value);
  const config = configs[index];
  const type = transitionTypes[index];
  for (const [key, field] of Object.entries(fields)) {
    const { row, input, output } = fieldInputs[key];
    row.hidden = field.exhibit === true && type.scope !== 'exhibit';
    if (input.type === 'checkbox') input.checked = config[key];
    else input.value = config[key];
    if (field.unit) output.value = `${percent.format(config[key])}${field.unit === 'мс' ? ' ' : ''}${field.unit}`;
  }
}

function refresh(resetText = false) {
  if (!active) return;
  if (resetText) active.remeasure = active.resetText = true;
  diagnosticAt = -Infinity;
  requestFrame();
}

function resize() {
  if (active?.started) active.remeasure = true;
  refresh();
}

control.addEventListener('change', () => select(Number(control.value)));
typeControl.addEventListener('change', renderFields);
edgeControl.addEventListener('change', () => {
  const edge = Number(edgeControl.value);
  if (active) settle(current, edge);
  setEdge(edge);
  updateTimeline();
});
progressControl.addEventListener('input', () => {
  const edge = Number(edgeControl.value);
  const p = progressControl.valueAsNumber / 100;
  if ((p === 0 || p === 1) && ready(edge + p)) settle(edge + p, edge);
  else begin(edge, p, p === 1 ? -1 : 1, false);
});
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
document.fonts.ready.then(resize);
reducedMotion.addEventListener('change', () => refresh());

byId('show-header').checked = saved?.showHeader === true;
byId('header-preview').hidden = !byId('show-header').checked;
byId('show-header').addEventListener('change', (event) => {
  byId('header-preview').hidden = !event.target.checked;
  store();
});
byId('toggle-video').addEventListener('click', (event) => {
  frozen = !frozen;
  playOnly([...playing]);
  event.target.textContent = frozen ? 'Продолжить видео' : 'Остановить видео';
  refresh();
});
byId('diagnostics-toggle').addEventListener('change', (event) => {
  diagnostics.hidden = !event.target.checked;
  diagnostics.value = 'Диагностика появится во время поворота.';
  if (active) active.intervals.length = 0;
  refresh();
});

function togglePanel() {
  panel.hidden = !panel.hidden;
  byId('show-controls').hidden = !panel.hidden;
  if (panel.hidden) document.activeElement?.blur();
  else byId('hide').focus();
}
const isPanelKey = (event) => event.code === 'KeyH' || event.key.toLowerCase() === 'h';
byId('hide').addEventListener('click', togglePanel);
byId('show-controls').addEventListener('click', togglePanel);
window.addEventListener('keydown', (event) => {
  if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && isPanelKey(event)
    && !event.target.closest('textarea')) togglePanel();
});

for (const type of ['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown']) {
  panel.addEventListener(type, (event) => {
    if (type !== 'keydown' || !isPanelKey(event)) event.stopPropagation();
  });
}
watchSceneGestures(navigate, ownsDirection);

async function copyConfiguration() {
  const transitions = Object.fromEntries(transitionTypes.map(({ scope }, index) => {
    const key = ['promptToControl', 'controlExhibits', 'controlToPrecision', 'precisionExhibits'][index];
    return [key, { scope, ...configs[index] }];
  }));
  const value = JSON.stringify({ transitions, showHeader: byId('show-header').checked }, null, 2);
  const fallback = byId('configuration');
  try {
    await navigator.clipboard.writeText(value);
    fallback.hidden = true;
    feedback('Настройки скопированы.');
  } catch {
    fallback.value = value;
    fallback.hidden = false;
    fallback.select();
    feedback('Настройки выделены для копирования.');
  }
}

function resetSettings(all) {
  const type = Number(typeControl.value);
  configs.forEach((_, index) => { if (all || index === type) configs[index] = defaults(index); });
  renderFields();
  store();
  refresh(true);
  feedback('Настройки сброшены.');
}

const actions = {
  back: () => navigate(-1),
  forward: () => navigate(1),
  replay: () => {
    lastDirection = 1;
    begin(Number(edgeControl.value), 0, 1, true);
  },
  reverse: () => navigate(-(active?.direction ?? lastDirection)),
  pause: () => {
    if (!active) return;
    active.running = !active.running;
    active.previous = undefined;
    updateTimeline();
    requestFrame();
  },
  'reset-scene': () => select(0),
  'reset-type': () => resetSettings(false),
  'reset-all': () => resetSettings(true),
  copy: copyConfiguration,
};
panel.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (target) actions[target.dataset.action]();
});

settle(0);
