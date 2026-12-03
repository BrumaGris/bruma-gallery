import { cubeTransitions } from '../src/cube-config.js';

export const transitionTypes = [
  { label: 'PROMPT → CONTROL · сцены', ...cubeTransitions.promptToControl },
  { label: 'CONTROL · экспонаты', ...cubeTransitions.controlExhibits },
  { label: 'CONTROL → PRECISION · сцены', ...cubeTransitions.controlToPrecision },
  { label: 'PRECISION · экспонаты', ...cubeTransitions.precisionExhibits },
];

export const transitionOrder = [0, 1, 1, 2, 3, 3];

export const fields = {
  duration: { label: 'Длительность', min: 300, max: 4000, step: 10, unit: 'мс' },
  easing: { label: 'Кривая', options: { linear: 'Линейная', sine: 'Плавная синусоидальная', cubic: 'Плавная кубическая' } },
  perspective: { label: 'Дистанция перспективы', min: 1, max: 4, step: 0.05, unit: '×' },
  retreat: { label: 'Дополнительное отдаление', min: 0, max: 30, step: 1, unit: '%' },
  darkness: { label: 'Затемнение граней', min: 0, max: 60, step: 1, unit: '%' },
  fit: { label: 'Вписывать в область', type: 'checkbox' },
  axis: { label: 'Ось', options: { y: 'Y · смена по горизонтали', x: 'X · смена по вертикали' } },
  direction: { label: 'Направление ухода', options: { 1: 'Влево / вверх', '-1': 'Вправо / вниз' }, numeric: true },
  space: { label: 'Цвет пространства', type: 'color' },
  scrambleStart: { label: 'Начало Scramble', min: 0, max: 90, step: 1, unit: '%', exhibit: true },
  scrambleDuration: { label: 'Длительность Scramble', min: 45, max: 1600, step: 5, unit: 'мс', exhibit: true },
  counterAt: { label: 'Смена счётчика', min: 0, max: 100, step: 1, unit: '%', exhibit: true },
};

export function defaults(index) {
  const { axis, direction, duration, darkness, space, perspective = 1.65 } = transitionTypes[index];
  return {
    axis, direction, duration, darkness, space, easing: 'sine',
    perspective, retreat: 0, fit: true, scrambleStart: 14, scrambleDuration: 570, counterAt: 50,
  };
}

export function readConfig(saved) {
  return transitionTypes.map((_, index) => {
    const config = defaults(index);
    for (const [key, field] of Object.entries(fields)) {
      const value = saved?.[index]?.[key];
      if (field.options && Object.hasOwn(field.options, value)) config[key] = field.numeric ? Number(value) : value;
      else if (field.type === 'checkbox' && typeof value === 'boolean') config[key] = value;
      else if (field.type === 'color' && typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value)) config[key] = value;
      else if (field.min !== undefined && Number.isFinite(value)) config[key] = Math.min(field.max, Math.max(field.min, value));
    }
    return config;
  });
}

export function ease(progress, easing) {
  if (easing === 'sine') return 0.5 - Math.cos(progress * Math.PI) / 2;
  if (easing === 'cubic') return progress < 0.5 ? 4 * progress ** 3 : 1 - 4 * (1 - progress) ** 3;
  return progress;
}
