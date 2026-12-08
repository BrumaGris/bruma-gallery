import { approvedMotion, footerTiming } from '../src/exhibition-motion.js';
import { clamp, easings, propagationEase } from './field.js';
import { createScrubbedScramble } from '../src/text-scramble.js';

const baseline = {
  multiplier: 1, eye: 52, cardsEase: easings.sine, lensEase: easings.sine, foldEase: propagationEase,
  total: 1100,
  fold: 980,
  lens: 550,
  cards: [440, 960],
  text: [790, 1100],
};
const phase = (time, start, end) => clamp((time - start) / (end - start), 0, 1);

function createCopyTrack(element) {
  const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent.trim()).filter(Boolean);
  const overlay = document.createElement('span');
  overlay.className = 'gallery-footer__scramble';
  overlay.setAttribute('aria-hidden', 'true');
  const lines = text.map((line, index) => {
    if (index) overlay.append(document.createElement('br'));
    const output = document.createTextNode('');
    overlay.append(output);
    return { output, render: createScrubbedScramble(line, baseline.text[1] - baseline.text[0]) };
  });
  element.append(overlay);
  return (progress) => {
    for (const { output, render } of lines) output.data = render(progress);
  };
}

function addHoverTrail(card) {
  const photo = card.querySelector('[data-era]');
  for (let layer = 0; layer < 4; layer++) {
    const copy = photo.cloneNode();
    copy.removeAttribute('data-era');
    copy.alt = '';
    copy.setAttribute('aria-hidden', 'true');
    copy.className = 'gallery-footer__trail';
    copy.style.setProperty('--trail-progress', layer / 4);
    photo.before(copy);
  }
}

export function createFooterMotion(footer, gallery, reduced, schedule, finish) {
  const photos = [...footer.querySelectorAll('.gallery-footer__card')];
  photos.forEach(addHoverTrail);
  const copy = footer.querySelector('.gallery-footer__copy');
  const copyTracks = [...copy.children].map(createCopyTrack);
  let timing = baseline;
  let measure = true;
  let targets;
  let time = 0;
  let direction = 0;
  const observer = new ResizeObserver(() => {
    measure = true;
    if (direction) schedule();
  });
  observer.observe(footer);
  for (const card of photos) observer.observe(card.parentElement);

  function animate() {
    if (measure) {
      targets = photos.map((photo) => photo.parentElement.getBoundingClientRect());
      measure = false;
    }
    const stack = targets[Math.floor(targets.length / 2)];
    const fromX = stack.x + stack.width / 2;
    const fromY = stack.y + stack.height / 2;
    const stackVisibility = easings.smooth(phase(time, timing.cards[0], timing.cards[0] + timing.eye));
    photos.forEach((card, index) => {
      const target = targets[index];
      const start = timing.cards[0] + (photos.length - 1 - index) * (timing.cards[1] - timing.cards[0]) / 40;
      const travel = timing.cardsEase(phase(time, start, timing.cards[1]));
      const dx = (fromX - target.x - target.width / 2) * (1 - travel);
      const dy = (fromY - target.y - target.height / 2) * (1 - travel);
      card.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0)';
      card.style.opacity = stackVisibility;
    });
    const text = phase(time, ...timing.text);
    copy.style.opacity = easings.smooth(phase(text, 0, 0.3));
    for (const render of copyTracks) render(text);
  }

  return {
    get moving() { return direction !== 0; },
    play(next) {
      if (next === direction) return;
      if (!direction) {
        if (window.frameElement && new URLSearchParams(location.search).has('exhibition')) {
          timing = footerTiming(approvedMotion(), easings, propagationEase);
        }
        if (import.meta.env.DEV && window.frameElement && new URLSearchParams(location.search).has('motion-session')) {
          timing = parent.parent.motionLab?.footerTiming(easings, propagationEase) ?? baseline;
        }
        time = next > 0 ? 0 : timing.total;
        if (!reduced.matches) {
          footer.dataset.motion = '';
          gallery.dataset.footerMotion = '';
          measure = true;
          animate();
        }
      }
      direction = next;
      schedule();
    },
    step(delta) {
      if (!direction) return null;
      time = reduced.matches ? (direction > 0 ? timing.total : 0)
        : clamp(time + direction * delta / timing.multiplier, 0, timing.total);
      if (time === 0 || time === timing.total) {
        direction = 0;
        delete footer.dataset.motion;
        delete gallery.dataset.footerMotion;
        copy.style.removeProperty('opacity');
        for (const card of photos) {
          card.style.removeProperty('transform');
          card.style.removeProperty('opacity');
        }
        finish(time === timing.total);
        return null;
      }
      animate();
      return {
        unfold: 1 - timing.foldEase(phase(time, 0, timing.fold)),
        lens: 1 - timing.lensEase(phase(time, 0, timing.lens)),
      };
    },
  };
}

export function footerWave(mesh, bounds, unfold, { softness, revealScale, revealOpacity }) {
  const [x, top] = mesh.pick(0.5, 0);
  const y = top - 1;
  const furthest = Math.max(x - bounds.firstColumn, bounds.lastColumn - x) + bounds.lastRow - y;
  return {
    x, y, front: -1 + unfold * (furthest + softness + 2),
    softness, scale: revealScale, opacity: revealOpacity,
  };
}
