import { createEraTextTrack } from './era-transition.js';
import { faceTransform, interpolateArea, mix, projectCube } from './cube-geometry.js';
import { ease } from './rift-timeline.js';

const clamp = (p) => Math.max(0, Math.min(1, p));

function scrambleProgress(config, progress) {
  const start = config.scrambleStart / 100;
  const length = Math.min(config.scrambleDuration / config.duration, 1 - start);
  return clamp((progress - start) / length);
}

function box(element) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

function shade(parent) {
  const layer = document.createElement('span');
  layer.className = 'cube-light';
  layer.setAttribute('aria-hidden', 'true');
  parent.append(layer);
  return layer;
}

export function createPrecisionWidthSync(slide) {
  const probe = document.createElement('div');
  Object.assign(probe.style, {
    position: 'fixed', width: '100px', height: '100px', overflow: 'scroll', visibility: 'hidden',
  });
  document.body.append(probe);
  const scrollbarWidth = probe.offsetWidth - probe.clientWidth;
  probe.remove();

  return () => {
    if (slide.hidden || !scrollbarWidth) return;
    slide.style.removeProperty('inline-size');
    // Match the native scroll gutter of the fixed exhibition stage.
    if (slide.offsetHeight > document.documentElement.clientHeight) {
      slide.style.inlineSize = `calc(100% - ${scrollbarWidth}px)`;
    }
  };
}

export function createCubeStage(stage, slides, { externalFirst = false, beforeMeasure } = {}) {
  const faces = slides.map((slide, index) => {
    const external = externalFirst && index === 0;
    const video = slide.querySelector('video');
    const media = slide.querySelector('.era-slide__media');
    const face = document.createElement('div');
    face.className = 'cube-face';
    if (!external) {
      face.append(video);
      media.append(face);
      slide.hidden = true;
      stage.append(slide);
    }
    const counter = slide.querySelector('.era-slide__counter');
    const number = counter?.querySelector('[data-exhibit-number]');
    return {
      slide, media, face, video, external, number, originalNumber: number?.textContent, counter,
      header: slide.querySelector('.era-slide__era'),
      copy: slide.querySelector('.era-slide__exhibit-copy'),
      eraShade: shade(slide), exhibitShade: shade(face),
    };
  });
  let pair;
  let layout;
  let textTracks;
  let eraCounterTrack;

  function resetFace(item) {
    item.slide.removeAttribute('data-first-face');
    if (item.slide.hasAttribute('data-cube-extended')) {
      item.slide.removeAttribute('data-cube-extended');
      item.slide.style.removeProperty('--cube-era-extension');
      item.slide.style.removeProperty('transform-origin');
    }
    item.slide.inert = false;
    for (const element of [item.slide, item.face, item.header, item.copy, item.counter]) {
      if (!element) continue;
      element.style.removeProperty('transform');
      element.style.removeProperty('visibility');
    }
    for (const layer of [item.eraShade, item.exhibitShade]) layer.style.removeProperty('opacity');
    if (!item.external && item.number && item.number.textContent !== item.originalNumber) item.number.textContent = item.originalNumber;
  }

  function settle(index) {
    if (textTracks) for (const track of textTracks) track.render(1);
    eraCounterTrack?.render(1);
    eraCounterTrack = undefined;
    pair = undefined;
    layout = undefined;
    textTracks = undefined;
    stage.removeAttribute('data-motion');
    stage.style.removeProperty('--cube-space');
    faces.forEach((item, i) => {
      resetFace(item);
      item.slide.toggleAttribute('data-current', i === index);
      if (!item.external) item.slide.hidden = i !== index;
    });
  }

  function measure() {
    if (!pair) return;
    for (const item of pair.items) resetFace(item);
    pair.items[0].slide.setAttribute('data-first-face', '');
    beforeMeasure?.();
    const shapes = pair.items.map((item) => box(pair.scope === 'era' ? item.slide : item.media));
    if (pair.alignEraFaces) {
      const aspect = Math.max(...shapes.map((shape) => shape.height / shape.width));
      shapes.forEach((shape, index) => {
        const height = shape.width * aspect;
        const extension = height - shape.height;
        if (extension < 0.001) return;
        // Extend the paper plane without changing the slide's grid or scaling its contents.
        const { slide } = pair.items[index];
        slide.setAttribute('data-cube-extended', '');
        slide.style.setProperty('--cube-era-extension', extension + 'px');
        slide.style.transformOrigin = `50% ${height / 2}px`;
        shape.height = height;
      });
    }
    layout = { shapes };
    if (pair.scope === 'era') {
      eraCounterTrack?.measure();
      return;
    }
    layout.text = pair.items.map((item) => ({
      header: box(item.header), copy: box(item.copy), counter: box(item.counter),
    }));
    for (const track of textTracks) track.measure();
  }

  function prepareText(duration) {
    if (pair.scope === 'era') {
      const counter = pair.items[1].counter;
      if (counter?.dataset.scramble === 'product-counter') {
        eraCounterTrack = createEraTextTrack(counter, duration);
      }
      return;
    }
    if (textTracks) for (const track of textTracks) track.render(1);
    textTracks = pair.items.map((item) => createEraTextTrack(item.copy, duration));
  }

  function start(edge, scope, current, duration, { alignEraFaces = false, scrollOffset = 0 } = {}) {
    pair = { scope, alignEraFaces, scrollOffset, fromSecond: current === edge + 1, items: [faces[edge], faces[edge + 1]] };
    stage.dataset.motion = scope;
    const anchor = current === edge + 1 ? current : edge;
    faces.forEach(({ slide, external }, index) => {
      slide.toggleAttribute('data-current', index === anchor);
      if (!external) slide.hidden = index !== edge && index !== edge + 1;
    });
    prepareText(duration);
    measure();
  }

  function positionText(element, boxes, native, p) {
    const x = mix(boxes[0].x, boxes[1].x, p) - boxes[native].x;
    const y = mix(boxes[0].y, boxes[1].y, p) - boxes[native].y;
    if (x || y) element.style.transform = `translate(${x}px,${y}px)`;
    else element.style.removeProperty('transform');
  }

  function renderText(config, progress, p, boxes) {
    const [a, b] = pair.items;
    const text = scrambleProgress(config, progress);
    const showing = text < 0.5 ? 0 : 1;
    const shown = pair.items[showing];
    const hidden = pair.items[1 - showing];
    b.header.style.visibility = 'hidden';
    b.counter.style.visibility = 'hidden';
    hidden.copy.style.visibility = 'hidden';
    shown.copy.style.visibility = '';
    textTracks[showing].render(showing === 0 ? 1 - text * 2 : text * 2 - 1);
    if (a.number.textContent !== (progress >= config.counterAt / 100 ? b.originalNumber : a.originalNumber)) {
      a.number.textContent = progress >= config.counterAt / 100 ? b.originalNumber : a.originalNumber;
    }
    positionText(a.header, [boxes[0].header, boxes[1].header], 0, p);
    positionText(a.counter, [boxes[0].counter, boxes[1].counter], 0, p);
    positionText(shown.copy, [boxes[0].copy, boxes[1].copy], showing, p);
  }

  function render(progress, config) {
    if (!layout) return;
    const p = ease(progress, config.easing);
    const { shapes } = layout;
    const area = interpolateArea(...shapes, p);
    area.y -= pair.scrollOffset * (pair.fromSecond ? p : 1 - p);
    const projection = projectCube(area.width, area.height, p, config);
    stage.style.setProperty('--cube-space', config.space);

    pair.items.forEach((item, index) => {
      const { slide, face, eraShade, exhibitShade } = item;
      const target = pair.scope === 'era' ? slide : face;
      const shadeLayer = pair.scope === 'era' ? eraShade : exhibitShade;
      const angle = projection.angles[index];
      target.style.transform = faceTransform(shapes[index], area, config, projection, index);
      target.style.visibility = projection.visibleFaces[index] ? '' : 'hidden';
      shadeLayer.style.opacity = String(config.darkness / 100 * (1 - Math.cos(angle * Math.PI / 180)));
      slide.inert = pair.scope === 'era' ? index !== (p < 0.5 ? 0 : 1) : false;
    });

    if (layout.text) renderText(config, progress, p, layout.text);
    if (eraCounterTrack) eraCounterTrack.render(scrambleProgress(config, progress) || null);
    return projection;
  }

  return { videos: faces.map((item) => item.video), settle, start, measure, prepareText, render };
}
