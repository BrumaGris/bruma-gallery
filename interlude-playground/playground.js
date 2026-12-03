import galleryHtml from '../index.html?raw';
import { watchSceneGestures } from '../src/scene-gestures.js';
import { createRiftRenderer } from './rift-renderer.js';
import { createSequence, ease, sampleSequence } from './rift-timeline.js';

import { interludes } from '../src/rift-config.js';

const defaultPhase = interludes[0].opening;
const defaultHoldDuration = 1380;
const byId = (id) => document.getElementById(id);
const template = document.createElement('template');
template.innerHTML = galleryHtml.replaceAll('/images/', import.meta.env.BASE_URL + 'images/');
const gallery = template.content;
const prompt = gallery.querySelector('#era-02');
prompt.lang = 'en';
prompt.querySelector('[data-exhibit-visible]').removeAttribute('data-exhibit-visible');
prompt.querySelector('.era-slide__exhibit-copy:last-child').setAttribute('data-exhibit-visible', '');
prompt.querySelector('[data-exhibit-number]').textContent = '3';
prompt.querySelector('[data-exhibit-announcement]').textContent = 'Slide 3 of 3';
const exhibit = prompt.querySelector('video:last-child');
exhibit.hidden = false;
exhibit.autoplay = true;
exhibit.muted = true;
exhibit.preload = 'auto';
exhibit.src = import.meta.env.BASE_URL + 'videos/Era_02_Slide_03.mp4';
byId('gallery').append(prompt);

const header = gallery.querySelector('.hero__header');
header.lang = 'en';
byId('header-preview').append(header);

const fields = {
  pixelSize: { label: 'Размер пикселей', min: 10, max: 120, step: 1, unit: ' пкс' },
  fragmentation: { label: 'Островки и просветы', min: 0, max: 100, step: 1, unit: '%' },
  duration: { label: 'Длительность фазы', min: 500, max: 4000, step: 10, unit: ' мс' },
  depth: { label: 'Глубина пиксельной зоны', min: 1, max: 8, step: 1, unit: 'rows' },
  randomness: { label: 'Неравномерность края', min: 0, max: 100, step: 1, unit: '%' },
  seed: { label: 'Вариант рисунка', min: 0, max: 2147483647, step: 1, seed: true },
  easing: { label: 'Кривая движения', options: {
    linear: 'Линейная', sine: 'Синусоидальная', cubic: 'Кубическая',
  } },
  counterMotion: { label: 'Встречное движение видео', min: 0, max: 100, step: 1, unit: '%' },
  playbackRate: { label: 'Скорость видео', min: 0.25, max: 2, step: 0.05, unit: '×' },
};
const primaryFields = new Set(['pixelSize', 'fragmentation', 'duration']);
const phases = ['opening', 'closing'];
const defaults = defaultPhase;
const storageKey = 'bruma-spatial-rift-release-1';
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const numberFormat = new Intl.NumberFormat('ru', { useGrouping: false, maximumFractionDigits: 2 });
const plurals = new Intl.PluralRules('ru');
const units = {
  rows: { one: 'ряд', few: 'ряда', many: 'рядов', other: 'ряда' },
};

function formatValue(value, unit) {
  const suffix = units[unit] ? ` ${units[unit][plurals.select(value)]}` : unit;
  return `${numberFormat.format(value)}${suffix}`;
}

function readSettings() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
  const settings = {
    linked: saved?.linked !== false,
    showHeader: saved?.showHeader === true,
    flow: saved?.flow === 'automatic' ? 'automatic' : 'manual',
    holdDuration: Number.isFinite(saved?.holdDuration) ? clamp(saved.holdDuration, 0, 8000) : defaultHoldDuration,
  };
  for (const phase of phases) {
    settings[phase] = { ...defaults };
    for (const [key, field] of Object.entries(fields)) {
      const value = saved?.[phase]?.[key];
      if (field.options ? Object.hasOwn(field.options, value) : Number.isFinite(value)) {
        settings[phase][key] = field.options ? value : clamp(value, field.min, field.max);
      }
    }
  }
  if (settings.linked) settings.closing = { ...settings.opening };
  return settings;
}

const settings = readSettings();
const panel = byId('controls');
const slider = byId('progress');
const phaseSelect = byId('phase');
const editSelect = byId('edit-phase');
const video = byId('interlude');
const draw = createRiftRenderer(byId('rift'), video);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let phase = 'opening';
let position = 0;
let target = null;
let motionPaused = false;
let lastDirection = 1;
let easing = settings.opening.easing;
let frozen = false;
let available = false;
let frame = 0;
let previousTime;
let sequence = createSequence(settings);
let sequenceTime = 0;
const automatic = () => settings.flow === 'automatic';

function feedback(message) { byId('feedback').textContent = message; }

function storeSettings() {
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch {}
}

function localProgress() { return position - phases.indexOf(phase); }

function syncSequence() {
  const sample = sampleSequence(sequence, sequenceTime);
  if (phase !== sample.phase) {
    phase = sample.phase;
    updatePlaybackRate();
  }
  position = phases.indexOf(phase) + sample.progress;
}

function seekSequence(fraction) {
  if (sequenceTime === 0 || sequenceTime === sequence.duration) sequence = createSequence(settings);
  target = null;
  motionPaused = false;
  previousTime = undefined;
  sequenceTime = sequence.duration * fraction;
  lastDirection = fraction === 1 ? -1 : 1;
  syncSequence();
  updateTimeline();
  requestDraw();
}

function updateTimeline() {
  const progress = automatic() ? sequenceTime / sequence.duration : localProgress();
  slider.value = 100 * progress;
  byId('progress-value').value = formatValue(Math.round(1000 * progress) / 10, '%');
  phaseSelect.value = phase;
  const holding = automatic() && sequence.hold > 0 && position === 1;
  byId('state').value = holding ? 'Остановка на видео' : ['Галерея', 'Перебивка', 'Возврат в галерею'][position]
    ?? (phase === 'opening' ? 'Раскрытие разрыва' : 'Закрытие разрыва');
  const play = panel.querySelector('[data-action="open"]');
  play.textContent = automatic() ? 'Вперёд' : position >= 1 ? 'Закрыть разрыв' : 'Раскрыть разрыв';
  play.disabled = !canNavigate(1);
}

function requestDraw() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function tick(time) {
  frame = 0;
  if (target !== null) {
    const elapsed = previousTime === undefined ? 0 : time - previousTime;
    if (automatic()) {
      const end = target === 2 ? sequence.duration : 0;
      const remaining = end - sequenceTime;
      sequenceTime = Math.abs(remaining) <= elapsed ? end : sequenceTime + elapsed * Math.sign(remaining);
      if (sequenceTime === end) target = null;
      syncSequence();
    } else {
      const distance = elapsed / settings[phase].duration;
      position = Math.abs(target - position) <= distance ? target : position + distance * Math.sign(target - position);
      if (position === target) target = null;
    }
    updateTimeline();
  }
  previousTime = target === null ? undefined : time;
  const continuous = automatic() && sequence.hold === 0 ? {
    timing: sequence, opening: settings.opening, closing: settings.closing,
  } : undefined;
  const curve = automatic() ? sequence[phase].easing : easing;
  const linear = localProgress();
  if (available) draw(phase, ease(linear, curve), settings[phase], { linear, continuous });
  const canvasVisible = !Number.isInteger(position) || (continuous && position === 1);
  if (target !== null || (canvasVisible && !video.paused)) requestDraw();
}

function updatePlaybackRate() {
  video.playbackRate = settings[phase].playbackRate;
}

function seek(nextPhase, progress) {
  target = null;
  motionPaused = false;
  previousTime = undefined;
  if (phase !== nextPhase || Number.isInteger(position)) easing = settings[nextPhase].easing;
  phase = nextPhase;
  position = phases.indexOf(phase) + progress;
  lastDirection = progress === 1 ? -1 : 1;
  updatePlaybackRate();
  updateTimeline();
  requestDraw();
}

function canNavigate(direction) {
  if (automatic()) return available && (direction > 0 ? sequenceTime < sequence.duration : sequenceTime > 0);
  return available && (direction > 0 ? position < 2 : position > 0);
}

function navigate(direction) {
  if (!canNavigate(direction)) return false;
  if (automatic()) {
    const next = direction > 0 ? 2 : 0;
    if (target === next) return false;
    if (sequenceTime === 0 || sequenceTime === sequence.duration) {
      sequence = createSequence(settings);
      sequenceTime = direction > 0 ? 0 : sequence.duration;
    }
    lastDirection = direction;
    motionPaused = false;
    if (reducedMotion.matches) seekSequence(next / 2);
    else {
      target = next;
      requestDraw();
    }
    return true;
  }
  const next = direction > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1;
  if (target === next) return false;
  if (Number.isInteger(position)) {
    phase = phases[Math.min(position, next)];
    easing = settings[phase].easing;
    updatePlaybackRate();
  }
  lastDirection = direction;
  motionPaused = false;
  target = next;
  if (reducedMotion.matches) seek(phase, next - phases.indexOf(phase));
  else {
    updateTimeline();
    requestDraw();
  }
  return true;
}

const isControlsKey = (event) => event.code === 'KeyH' || event.key.toLowerCase() === 'h';

// Keep technical controls outside the shared gesture handler's event path.
for (const event of ['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown']) {
  panel.addEventListener(event, (event) => {
    if (event.type !== 'keydown' || !isControlsKey(event)) event.stopPropagation();
  });
}
watchSceneGestures(navigate, canNavigate);

function updateAvailability() {
  slider.disabled = phaseSelect.disabled = !available;
  for (const action of ['reverse', 'pause', 'replay', 'freeze']) {
    panel.querySelector(`[data-action="${action}"]`).disabled = !available;
  }
  updateTimeline();
}

function prepare() {
  if (available || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  available = true;
  byId('media-status').value = 'Видео готово';
  updateAvailability();
  requestDraw();
}

video.addEventListener('loadeddata', prepare);
video.addEventListener('playing', () => { prepare(); requestDraw(); });
video.addEventListener('seeked', requestDraw);
video.addEventListener('error', () => {
  available = false;
  resetScene();
  draw('opening', 0, settings.opening);
  byId('media-status').value = 'Видео недоступно';
  feedback('Проверьте, что исходный файл Interlude_01.mp4 находится в папке bruma-assets.');
  updateAvailability();
});
video.src = import.meta.env.BASE_URL + 'videos/' + interludes[0].file;

const fieldInputs = {};
for (const [key, field] of Object.entries(fields)) {
  const row = document.createElement('div');
  row.className = 'parameter';
  const label = document.createElement('label');
  const input = document.createElement(field.options ? 'select' : 'input');
  const output = document.createElement(field.seed ? 'button' : 'output');
  input.id = `parameter-${key}`;
  label.htmlFor = input.id;
  label.textContent = field.label;
  if (field.options) {
    for (const [value, label] of Object.entries(field.options)) input.add(new Option(label, value));
  } else {
    input.type = field.seed ? 'number' : 'range';
    Object.assign(input, { min: field.min, max: field.max, step: field.step });
  }
  if (field.seed) {
    output.type = 'button';
    output.textContent = 'Новый';
    output.setAttribute('aria-label', 'Создать новый вариант рисунка');
    output.addEventListener('click', () => setParameter(key, crypto.getRandomValues(new Uint32Array(1))[0] >>> 1));
  } else if (!field.options) output.setAttribute('for', input.id);
  input.addEventListener(field.seed ? 'change' : 'input', () => {
    const value = field.options ? input.value : input.valueAsNumber;
    if (field.options || Number.isFinite(value)) setParameter(key, value);
    else renderParameters();
  });
  row.append(label, input);
  if (!field.options) row.append(output);
  byId(primaryFields.has(key) ? 'parameters' : 'advanced-parameters').append(row);
  fieldInputs[key] = { input, output };
}

function renderParameters() {
  for (const [key, field] of Object.entries(fields)) {
    const value = settings[editSelect.value][key];
    const { input, output } = fieldInputs[key];
    input.value = value;
    if (!field.seed && !field.options) output.value = formatValue(value, field.unit);
  }
  byId('linked').checked = settings.linked;
  byId('header-visible').checked = settings.showHeader;
  byId('header-preview').hidden = !settings.showHeader;
  byId('hold-duration').disabled = !automatic();
  byId('hold-duration').value = settings.holdDuration;
  byId('hold-value').value = formatValue(settings.holdDuration, ' мс');
  byId('flow').value = settings.flow;
  byId('phase-control').hidden = automatic();
  editSelect.parentElement.hidden = settings.linked;
}

function setParameter(key, value) {
  const field = fields[key];
  const editedPhase = editSelect.value;
  settings[editedPhase][key] = field.options ? value : clamp(value, field.min, field.max);
  if (settings.linked) settings[editedPhase === 'opening' ? 'closing' : 'opening'][key] = settings[editedPhase][key];
  if (automatic() && (key === 'easing' || key === 'duration')) {
    noteSequenceTiming();
  } else if (key === 'easing' && (target !== null || !Number.isInteger(position))) {
    feedback('Новая кривая движения вступит в силу при следующем запуске перехода с границы фаз.');
  }
  settingsChanged();
}

function settingsChanged() {
  renderParameters();
  updatePlaybackRate();
  storeSettings();
  requestDraw();
}

function noteSequenceTiming() {
  if (target !== null || (sequenceTime > 0 && sequenceTime < sequence.duration)) {
    feedback('Новые тайминги вступят в силу при следующем запуске автоматического прохода из галереи.');
  }
}

function setFlow(flow) {
  if (flow === settings.flow) return;
  const progress = localProgress();
  settings.flow = flow;
  if (automatic()) {
    sequence = createSequence(settings);
    const time = phase === 'opening' ? progress * sequence.opening.duration
      : sequence.closeAt + progress * sequence.closing.duration;
    sequenceTime = 0;
    seekSequence(time / sequence.duration);
  } else {
    easing = settings[phase].easing;
    seek(phase, progress);
  }
}

byId('linked').addEventListener('change', (event) => {
  settings.linked = event.target.checked;
  if (settings.linked) {
    const source = editSelect.value;
    settings[source === 'opening' ? 'closing' : 'opening'] = { ...settings[source] };
    if (automatic()) noteSequenceTiming();
  }
  settingsChanged();
});
byId('header-visible').addEventListener('change', (event) => {
  settings.showHeader = event.target.checked;
  settingsChanged();
});
editSelect.addEventListener('change', renderParameters);
byId('flow').addEventListener('change', (event) => {
  setFlow(event.target.value);
  settingsChanged();
});
byId('hold-duration').addEventListener('input', (event) => {
  settings.holdDuration = event.target.valueAsNumber;
  noteSequenceTiming();
  settingsChanged();
});
phaseSelect.addEventListener('change', () => {
  const start = phases.indexOf(phaseSelect.value);
  seek(phaseSelect.value, position === start + 1 ? 1 : 0);
});
slider.addEventListener('input', () => {
  const fraction = slider.valueAsNumber / 100;
  if (automatic()) seekSequence(fraction);
  else seek(phase, fraction);
});
window.addEventListener('resize', requestDraw);

function toggleControls() {
  panel.hidden = !panel.hidden;
  byId('show-controls').hidden = !panel.hidden;
  if (panel.hidden) document.activeElement?.blur();
  else panel.querySelector('[data-action="hide"]').focus();
}
byId('show-controls').addEventListener('click', toggleControls);

window.addEventListener('keydown', (event) => {
  if (isControlsKey(event) && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey
    && !event.target.closest('input[type="number"], textarea')) toggleControls();
});

async function copyConfiguration() {
  const value = JSON.stringify({ effect: 'Spatial Rift V2', ...settings }, null, 2);
  const box = byId('configuration');
  try {
    await navigator.clipboard.writeText(value);
    box.hidden = true;
    feedback('Настройки скопированы.');
  } catch {
    box.value = value;
    box.hidden = false;
    box.select();
    feedback('Настройки выделены. Используйте команду копирования в браузере.');
  }
}

function resetScene() {
  if (automatic()) {
    sequenceTime = 0;
    seekSequence(0);
  } else seek('opening', 0);
}

const actions = {
  hide: toggleControls,
  open: () => navigate(1),
  reverse: () => navigate(-lastDirection),
  pause: () => {
    if (motionPaused) {
      navigate(lastDirection);
      feedback('Движение продолжено.');
    } else if (target !== null) {
      target = null;
      motionPaused = true;
      previousTime = undefined;
      feedback('Движение приостановлено.');
    }
  },
  replay: () => {
    if (automatic()) resetScene();
    else seek(phase, 0);
    navigate(1);
  },
  'reset-scene': resetScene,
  'reset-parameters': () => {
    Object.assign(settings, {
      linked: true, showHeader: false, holdDuration: defaultHoldDuration,
      opening: { ...defaults }, closing: { ...defaults },
    });
    setFlow('manual');
    settingsChanged();
    feedback('Настройки сброшены. Новая кривая вступит в силу со следующего перехода.');
  },
  freeze: async (button) => {
    if (frozen) {
      try { await video.play(); } catch { feedback('Браузер заблокировал воспроизведение видео.'); return; }
    } else video.pause();
    frozen = !frozen;
    button.textContent = frozen ? 'Продолжить видео' : 'Остановить видео';
    requestDraw();
  },
  copy: copyConfiguration,
};
panel.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (button) actions[button.dataset.action](button);
});

updateAvailability();
updateTimeline();
settingsChanged();
