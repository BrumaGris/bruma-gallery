import { eraMotion, eraPhase } from './era-motion-config.js';
import { createScrubbedScramble } from './text-scramble.js';
import { mediaFailed, mediaPresentable, pauseMedia } from './media-loader.js';

const BOUNDARY_TOLERANCE = 2;

function textLines(copy) {
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const lines = [];
  let line = '';
  let top;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    let offset = 0;
    for (const character of node.textContent) {
      range.setStart(node, offset);
      offset += character.length;
      range.setEnd(node, offset);
      if (!/\s/.test(character)) {
        const nextTop = range.getBoundingClientRect().top;
        if (top !== undefined && nextTop !== top) {
          lines.push(line.trim());
          line = '';
        }
        top = nextTop;
      }
      line += character;
    }
  }
  lines.push(line.trim());
  return lines;
}

export function createEraTextTrack(container, duration, selector = 'h2, h3, p') {
  const elements = container.matches(selector) ? [container] : [...container.querySelectorAll(selector)];
  const labels = elements.map((element) => {
    const existing = element.querySelector('.era-motion__copy');
    if (existing) return { element, copy: existing, overlay: element.querySelector('.era-motion__symbols') };
    const copy = document.createElement('span');
    copy.className = 'era-motion__copy';
    const accessible = element.querySelector('.visually-hidden');
    for (const node of [...element.childNodes]) {
      if (node !== accessible) copy.append(node);
    }
    const overlay = document.createElement('span');
    overlay.className = 'era-motion__symbols';
    overlay.setAttribute('aria-hidden', 'true');
    element.classList.add('era-motion__label');
    element.append(copy, overlay);
    return { element, copy, overlay };
  });
  let lines;

  function measure() {
    lines = labels.map(({ copy }) => textLines(copy).map((text) => createScrubbedScramble(text, duration)));
  }

  function render(phase) {
    labels.forEach(({ element, overlay }, index) => {
      element.toggleAttribute('data-era-scrambling', phase !== 1);
      const value = phase === null || phase === 1
        ? '' : lines[index].map((scramble) => scramble(phase)).join('\n');
      if (overlay.textContent !== value) overlay.textContent = value;
    });
  }

  return { measure, render };
}

export function createEraTransition(hero, exhibition, era, getTitleArrival, prepareExhibit) {
  const firstVideo = era.querySelector('video');
  const root = document.documentElement;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const globalHeader = hero.querySelector('.hero__header');
  const information = era.querySelector('.era-slide__information');
  const eraHeader = information.querySelector('.era-slide__era');
  const exhibit = information.querySelector('.era-slide__exhibit');
  const counter = information.querySelector('.era-slide__counter');
  const heading = exhibition.querySelector('.exhibition-title__heading');
  const ending = heading.querySelector('.exhibition-title__ending');
  const titleRows = [...heading.children];
  const context = document.createElement('canvas').getContext('2d');
  const otherLayers = [
    { element: exhibition.querySelector('.exhibition-title__cube'), motion: eraMotion.cube, incoming: false },
    { element: eraHeader, motion: eraMotion.header, incoming: true },
    { element: exhibit, motion: eraMotion.exhibit, incoming: true },
    { element: counter, motion: eraMotion.counter, incoming: true },
    { element: era.querySelector('.era-slide__media'), motion: eraMotion.video, incoming: true },
  ];
  let direction = 0;
  let progress = 0;
  let previous;
  let frame;
  let layout;

  function eraArrival() {
    const bounds = era.getBoundingClientRect();
    const top = bounds.top + scrollY;
    // Keep the V4 landing point when more eras extend the document below DREAM.
    return Math.min(top, Math.round(top + bounds.height) - root.clientHeight);
  }

  function clearOffsets() {
    for (const { element } of layout.layers) {
      element.style.removeProperty('transform');
      element.removeAttribute('data-era-outside');
    }
  }

  function titleInkRight(element, right) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const textRight = Math.max(right, ...Array.from(range.getClientRects(), (rect) => rect.right));
    if (!context) return textRight;
    const style = getComputedStyle(element);
    context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    const lastGlyph = Array.from(element.textContent.trim().toUpperCase()).at(-1);
    const ink = context.measureText(lastGlyph);
    return textRight + Math.max(0, (ink.actualBoundingBoxRight ?? ink.width) - ink.width);
  }

  function measure() {
    const title = getTitleArrival();
    const dream = eraArrival();
    const width = root.clientWidth;
    const rows = getComputedStyle(ending).flexDirection === 'row'
      ? titleRows : titleRows.flatMap((row) => row === ending ? [...ending.children] : [row]);
    const layers = [
      ...rows.map((element, index) => ({
        element,
        motion: { ...eraMotion.title, start: eraMotion.title.start + index * eraMotion.title.stagger },
        incoming: false,
        titleRow: true,
      })),
      ...otherLayers,
    ];
    return {
      title,
      dream,
      layers: layers.map((layer) => {
        const rect = layer.element.getBoundingClientRect();
        const right = layer.titleRow ? titleInkRight(layer.element, rect.right) : rect.right;
        const scaleInset = layer.motion.scaleTo
          ? (Math.max(1, layer.motion.scaleFrom, layer.motion.scaleTo) - 1) * rect.width / 2
          : 0;
        const edge = layer.incoming ? width - rect.left : right + scaleInset;
        return {
          ...layer,
          travel: Math.ceil(edge + eraMotion.clearance),
          arrival: layer.incoming ? dream : title,
        };
      }),
    };
  }

  function render() {
    const time = progress * eraMotion.duration;
    for (const { element, motion, travel, arrival, incoming } of layout.layers) {
      const phase = eraPhase(time, motion);
      const x = travel * (motion.from + (motion.to - motion.from) * phase);
      const scale = motion.scaleTo ? motion.scaleFrom + (motion.scaleTo - motion.scaleFrom) * phase : 1;
      element.style.transform = 'translate3d(' + x + 'px, ' + (scrollY - arrival) + 'px, 0) scale(' + scale + ')';
      element.toggleAttribute('data-era-outside', !incoming && time >= motion.start + motion.duration);
    }
  }

  function updateEraVisibility() {
    if (direction) return;
    if (preference.matches || scrollY <= getTitleArrival() + BOUNDARY_TOLERANCE) delete root.dataset.eraArrived;
    root.toggleAttribute('data-era-in-view', scrollY >= eraArrival() - BOUNDARY_TOLERANCE);
    if (hero.contains(globalHeader)) {
      globalHeader.inert = !(root.hasAttribute('data-gallery-ready') ||
        (root.hasAttribute('data-rift-visible') && !root.hasAttribute('data-rift-transition'))) &&
        (root.hasAttribute('data-era-arrived') || root.hasAttribute('data-era-in-view'));
    }
  }

  new MutationObserver(updateEraVisibility).observe(root, { attributes: true,
    attributeFilter: ['data-gallery-ready', 'data-rift-visible', 'data-rift-transition', 'data-menu-open'],
  });

  function settle(forward) {
    direction = 0;
    cancelAnimationFrame(frame);
    frame = undefined;
    progress = forward ? 1 : 0;
    root.toggleAttribute('data-era-arrived', forward && !preference.matches);
    window.scrollTo({ top: forward ? layout.dream : layout.title, behavior: 'instant' });
    clearOffsets();
    delete root.dataset.eraTransition;
    if (!forward) pauseMedia(firstVideo);
    updateEraVisibility();
    if (forward) prepareExhibit(true, true);
  }

  function advance(now) {
    if (root.hasAttribute('data-menu-open')) {
      previous = now;
      frame = requestAnimationFrame(advance);
      return;
    }
    if (preference.matches) {
      settle(direction > 0);
      return;
    }
    if (direction > 0 && !mediaPresentable(firstVideo)) {
      if (mediaFailed(firstVideo)) settle(false);
      else {
        previous = now;
        frame = requestAnimationFrame(advance);
      }
      return;
    }
    const elapsed = Math.max(0, now - previous);
    previous = now;
    progress = Math.min(1, Math.max(0, progress + direction * elapsed / eraMotion.duration));
    if (progress === (direction > 0 ? 1 : 0)) {
      settle(direction > 0);
      return;
    }
    render();
    frame = requestAnimationFrame(advance);
  }

  function ownsDirection(next) {
    if (preference.matches) return false;
    if (direction) return true;
    if (root.dataset.sceneTransition !== 'exhibition-title-ready') return false;
    if (next < 0 && root.hasAttribute('data-era-arrived')) {
      return scrollY <= eraArrival() + BOUNDARY_TOLERANCE;
    }
    const arrival = next > 0 ? getTitleArrival() : eraArrival();
    return Math.abs(scrollY - arrival) <= BOUNDARY_TOLERANCE;
  }

  function navigate(next) {
    if (!ownsDirection(next)) return false;
    if (direction === next) return true;
    if (!direction) {
      if (next > 0) prepareExhibit(true);
      root.dataset.eraTransition = next > 0 ? 'forward' : 'reverse';
      delete root.dataset.eraArrived;
      layout = measure();
      progress = next > 0 ? 0 : 1;
      hero.setAttribute('data-header-hidden', '');
      render();
      previous = performance.now();
      frame = requestAnimationFrame(advance);
    } else {
      root.dataset.eraTransition = next > 0 ? 'forward' : 'reverse';
    }
    direction = next;
    return true;
  }

  window.addEventListener('resize', () => {
    if (!direction) {
      updateEraVisibility();
      return;
    }
    clearOffsets();
    layout = measure();
    render();
  });
  window.addEventListener('scroll', updateEraVisibility, { passive: true });
  preference.addEventListener('change', updateEraVisibility);
  updateEraVisibility();

  return { ownsDirection, navigate, get active() { return direction !== 0; } };
}
