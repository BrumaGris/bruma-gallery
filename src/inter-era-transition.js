import { createEraTextTrack } from './era-transition.js';
import { clearExhibitMedia, measureExhibitEntry, renderExhibitMedia } from './exhibit-media-motion.js';
import { interEraMotion as motion } from './inter-era-motion-config.js';
import { phaseAt } from './scene-motion-config.js';

const BOUNDARY_TOLERANCE = 2;
const root = document.documentElement;

function promptArrival(prompt) {
  const { top, height } = prompt.getBoundingClientRect();
  const start = top + scrollY;
  return Math.min(start, Math.round(start + height) - root.clientHeight);
}

function dreamArrival(dream) {
  const { top, height } = dream.getBoundingClientRect();
  return Math.round(top + scrollY + height) - root.clientHeight;
}

function sectionLayers(section) {
  return ['era', 'exhibit', 'counter', 'media'].map((name) =>
    section.querySelector('.era-slide__' + name));
}

function move(element, x, y) {
  element.style.translate = x + 'px ' + y + 'px';
}

function measureExitScramble(element, selector, edge, boundary) {
  const labels = element.matches(selector) ? [element] : [...element.querySelectorAll(selector)];
  const trailingEdge = Math.max(...labels.map((label) =>
    label.querySelector('.era-motion__copy').getBoundingClientRect()[edge]));
  return Math.max(0, trailingEdge - boundary);
}

function measurePortraitTextTravel([outgoing, incoming], viewportTop, viewportBottom) {
  const outgoingBottom = Math.max(...outgoing.map(({ box }) => box.bottom));
  const incomingTop = Math.min(...incoming.map(({ box }) => box.top));
  const { clearance, portraitText: { handoff } } = motion;
  const separation = Math.max(0, outgoingBottom - incomingTop + clearance);
  const trailingExit = phaseAt(handoff, outgoing.at(-1).phase);
  const leadingEntry = phaseAt(handoff, incoming[0].phase);

  // The shifts are monotone. Keep the entrance below the initial exit bounds up
  // to the handoff, and the exit above the final entrance bounds thereafter.
  return [
    -Math.max(clearance, outgoingBottom - viewportTop + clearance, separation / trailingExit),
    Math.max(clearance, viewportBottom - incomingTop + clearance, separation / (1 - leadingEntry)),
  ];
}

export function createInterEraTransition(dream, prompt, dreamStack, promptStack) {
  const [dreamHeader, dreamExhibit, dreamCounter, dreamMedia] = sectionLayers(dream);
  const [promptHeader, promptExhibit, promptCounter, promptMedia] = sectionLayers(prompt);
  const layers = [
    [dreamHeader, dreamExhibit, dreamCounter], [promptHeader, promptExhibit, promptCounter],
  ];
  const movingElements = [...layers.flat(), dreamMedia, promptMedia];
  const incomingText = [
    [promptHeader.querySelector('.era-slide__title'), motion.scramble.title],
    [promptHeader, motion.scramble.header, 'p'],
    [promptExhibit.querySelector('.era-slide__exhibit-copy'), motion.scramble.exhibit],
    [promptCounter, motion.scramble.counter],
  ].map(([element, timing, selector]) => ({
    timing, track: createEraTextTrack(element, timing.duration, selector),
  }));
  const outgoingText = [
    [dreamHeader.querySelector('.era-slide__title'), 'h2', dreamHeader, motion.scrambleOut.title],
    [dreamHeader, 'p', dreamHeader, motion.scrambleOut.detail],
    [dreamExhibit.querySelector('.era-slide__exhibit-copy:last-child'), 'h3, p', dreamExhibit, motion.scrambleOut.detail],
    [dreamCounter, 'p', dreamCounter, motion.scrambleOut.detail],
  ].map(([element, selector, block, window]) => ({
    element, selector, block, window, track: createEraTextTrack(element, motion.outgoingText.duration, selector),
  }));
  const mobile = matchMedia('(max-width: 599px)');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let state;

  function clearOffsets() {
    for (const element of movingElements) {
      element.style.removeProperty('translate');
      element.style.removeProperty('clip-path');
    }
  }

  function measure() {
    const dreamY = dreamArrival(dream);
    const promptY = promptArrival(prompt);
    const width = root.clientWidth;
    const viewport = window.visualViewport;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportBottom = viewportTop + (viewport?.height ?? root.clientHeight);
    function atArrival(element, arrival) {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      const offset = scrollY - arrival;
      return { left, right, top: top + offset, bottom: bottom + offset };
    }
    const from = atArrival(dreamMedia, dreamY);
    const to = atArrival(promptMedia, promptY);
    const portrait = to.top < atArrival(promptHeader, promptY).top - BOUNDARY_TOLERANCE;
    const groups = layers.map((group, index) => {
      const entering = index === 1;
      const anchor = entering ? promptY : dreamY;
      const config = entering ? motion.incomingText : motion.outgoingText;
      const stagger = portrait ? motion.portraitText.stagger : config.stagger;
      const duration = portrait && entering
        ? motion.portraitText.finish - config.start - (group.length - 1) * stagger
        : config.duration;
      return group.map((element, index) => {
        const box = atArrival(element, anchor);
        const travel = entering ? width - box.left + motion.clearance : -box.right - motion.clearance;
        const delay = portrait && mobile.matches && element === dreamCounter
          ? motion.portraitText.mobileCounterStart : index * stagger;
        const phase = { start: config.start + delay, duration, easing: config.easing };
        return { element, box, anchor, entering, travel, phase };
      });
    });
    if (portrait) {
      const distances = measurePortraitTextTravel(groups, viewportTop, viewportBottom);
      // A shared distance and easing prevent later blocks from catching earlier ones.
      groups.forEach((group, index) => {
        for (const item of group) item.travel = distances[index];
      });
    }
    for (const { track } of incomingText) track.measure();
    const exitScrambles = outgoingText.map(({ element, selector, block, window, track }) => {
      track.measure();
      const layer = groups[0].find(({ element }) => element === block);
      const edge = portrait ? 'bottom' : 'right';
      const boundary = portrait ? viewportTop + dreamY - scrollY : 0;
      const distance = Math.min(-layer.travel, measureExitScramble(element, selector, edge, boundary));
      return { track, layer, start: distance * window.from, end: distance * window.to };
    });
    return {
      dreamY, promptY, from, to, portrait, items: groups.flat(), exitScrambles,
      entry: measureExhibitEntry(promptMedia, motion.stacking.clearance, to),
    };
  }

  function clipText(element, box, x, y, media, entering, portrait) {
    const left = box.left + x;
    const right = box.right + x;
    let clip = '';
    if (portrait && right > media.left && left < media.right) {
      const inset = (entering ? media.bottom - (box.top + y) : box.bottom + y - media.top) + motion.clearance;
      if (inset > 0) clip = entering ? `inset(${inset}px -1em -1em -1em)` : `inset(-1em -1em ${inset}px -1em)`;
    } else if (!portrait && box.bottom > media.top && box.top < media.bottom) {
      const inset = (entering ? media.right - left : right - media.left) + motion.clearance;
      if (inset > 0) clip = entering ? `inset(-1em -1em -1em ${inset}px)` : `inset(-1em ${inset}px -1em -1em)`;
    }
    element.style.clipPath = clip;
  }

  function render() {
    const { time, layout, pix2pix, clip } = state;
    const { from, to, dreamY, promptY, portrait } = layout;
    const progress = phaseAt(time, motion.media);
    const x = (to.left - from.left) * progress;
    const y = (to.top - from.top) * progress;
    move(dreamMedia, x, scrollY - dreamY + y);
    move(promptMedia, 0, scrollY - promptY);
    const media = { left: from.left + x, right: from.right + x, top: from.top + y, bottom: from.bottom + y };
    for (const { element, box, anchor, entering, travel, phase } of layout.items) {
      const progress = phaseAt(time, phase);
      const offset = travel * (entering ? 1 - progress : progress);
      const x = portrait ? 0 : offset;
      const y = portrait ? offset : 0;
      move(element, x, scrollY - anchor + y);
      clipText(element, box, x, y, media, entering, portrait);
    }
    const stackingTime = (time - motion.stacking.start) * motion.stacking.playbackRate;
    renderExhibitMedia(pix2pix, clip, stackingTime, layout.entry, motion.stacking);
    for (const { track, timing } of incomingText) {
      track.render(time < timing.start ? null : phaseAt(time, timing));
    }
    for (const { track, layer, start, end } of layout.exitScrambles) {
      const traveled = -layer.travel * phaseAt(time, layer.phase);
      track.render(end > start ? 1 - phaseAt(traveled, { start, duration: end - start }) : 1);
    }
  }

  function settle(forward) {
    const { frame, pix2pix, clip } = state;
    cancelAnimationFrame(frame);
    const destination = forward ? promptArrival(prompt) : dreamArrival(dream);
    root.toggleAttribute('data-prompt-arrived', forward);
    window.scrollTo({ top: destination, left: 0, behavior: 'instant' });
    clearOffsets();
    clearExhibitMedia(pix2pix);
    clearExhibitMedia(clip);
    for (const { track } of [...incomingText, ...outgoingText]) track.render(1);
    delete root.dataset.interEraTransition;
    (forward ? pix2pix : clip).pause();
    if (forward) promptStack.prepareCurrent({ play: true, prepareNext: true });
    else dreamStack.prepareCurrent({ play: true, prepareNext: true });
    state = undefined;
  }

  function advance(now) {
    const elapsed = Math.min(50, Math.max(0, now - state.previous));
    state.previous = now;
    if (!root.hasAttribute('data-menu-open')) {
      const entering = state.direction > 0 ? state.clip : state.pix2pix;
      if (entering.error) {
        settle(state.fromPrompt);
        return;
      }
      if (entering.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        state.time = Math.min(motion.duration, Math.max(0, state.time + elapsed * state.direction));
        if (preference.matches || state.time === (state.direction > 0 ? motion.duration : 0)) {
          settle(state.direction > 0);
          return;
        }
        render();
      }
    }
    state.frame = requestAnimationFrame(advance);
  }

  function ownsDirection(next) {
    if (state) return true;
    if (root.hasAttribute('data-prompt-arrived')) {
      return next < 0 && promptStack.atStart && scrollY <= promptArrival(prompt) + BOUNDARY_TOLERANCE;
    }
    return next > 0 && dreamStack.atEnd && scrollY >= dreamArrival(dream) - BOUNDARY_TOLERANCE;
  }

  function navigate(next) {
    if (!ownsDirection(next)) return false;
    if (state) {
      state.direction = next;
      root.dataset.interEraTransition = next > 0 ? 'forward' : 'reverse';
      return true;
    }
    const fromPrompt = next < 0;
    root.dataset.interEraTransition = fromPrompt ? 'reverse' : 'forward';
    const layout = measure();
    root.removeAttribute('data-prompt-arrived');
    const pix2pix = dreamStack.currentVideo;
    const clip = promptStack.currentVideo;
    state = {
      layout, pix2pix, clip, fromPrompt, direction: next,
      time: fromPrompt ? motion.duration : 0, previous: performance.now(),
    };
    dreamStack.prepareCurrent({ play: true, prepareNext: true });
    promptStack.prepareCurrent({ play: true });
    render();
    state.frame = requestAnimationFrame(advance);
    return true;
  }

  function update() {
    if (state) {
      clearOffsets();
      state.layout = measure();
      render();
      return;
    }
    if (root.hasAttribute('data-menu-open')) return;
    // Keep native scrolling within the current era when a short viewport needs extra room.
    const inPrompt = root.hasAttribute('data-prompt-arrived');
    const boundary = inPrompt ? promptArrival(prompt) : dreamArrival(dream);
    if (inPrompt ? scrollY < boundary - BOUNDARY_TOLERANCE : scrollY > boundary + BOUNDARY_TOLERANCE) {
      window.scrollTo({ top: boundary, left: 0, behavior: 'instant' });
    }
  }

  window.addEventListener('resize', update);
  window.visualViewport?.addEventListener('resize', update);
  window.addEventListener('scroll', () => { if (!state) update(); }, { passive: true });
  return { ownsDirection, navigate, get active() { return Boolean(state); } };
}
