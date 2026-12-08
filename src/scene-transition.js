import { phaseAt, sceneDuration, sceneMotion } from './scene-motion-config.js';
import { watchSceneGestures } from './scene-gestures.js';
import { createEraTransition } from './era-transition.js';
import { mediaFailed, mediaPresentable, prepareMedia } from './media-loader.js';

const BOUNDARY_TOLERANCE = 2;

export function enableSceneTransition(hero, exhibition, setScrollPrompt, era, prepareExhibit, { exhibits, interEra, promptExhibits, extension }) {
  const root = document.documentElement;
  const media = hero.querySelector('.hero__media');
  const eye = hero.querySelector('.hero__eye');
  const cube = exhibition.querySelector('.exhibition-title__cube');
  const heading = exhibition.querySelector('.exhibition-title__heading');
  const ending = heading.querySelector('.exhibition-title__ending');
  const rowsWithSharedEnding = [...heading.children];
  const rowsWithSplitEnding = rowsWithSharedEnding.flatMap((node) =>
    node === ending ? [...ending.children] : [node]
  );
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const { eyeScale, eyeExit, cubeEntrance, titleRows, directionResponse, playbackRate } = sceneMotion;
  let time = 0;
  let velocity = 0;
  let direction = 0;
  let before;
  let frame;
  let layout;

  function setState(state) {
    if (root.dataset.sceneTransition === state) return;
    root.dataset.sceneTransition = state;
    if (import.meta.env.DEV) performance.mark('scenes:' + state);
  }

  function getTitleArrival(bounds = exhibition.getBoundingClientRect(), viewport = root.clientHeight) {
    const top = bounds.top + window.scrollY;
    // Preserve the two-scene landing point when the exhibition continues below it.
    const exhibitionEnd = Math.max(0, Math.round(top + bounds.height) - viewport);
    return Math.min(top, exhibitionEnd);
  }

  function measure() {
    const viewport = root.clientHeight;
    const exhibitionBounds = exhibition.getBoundingClientRect();
    const top = exhibitionBounds.top + window.scrollY;
    const documentEnd = Math.max(0, document.body.offsetHeight - viewport);
    const arrival = getTitleArrival(exhibitionBounds, viewport);
    const rows = getComputedStyle(ending).flexDirection === 'row'
      ? rowsWithSharedEnding : rowsWithSplitEnding;
    const firstRowAtArrival = rows[0].getBoundingClientRect().top + window.scrollY - arrival;
    // Keep each row's layout offset so later rows follow behind the first one.
    const rowTravel = Math.max(0, viewport + titleRows.move.entryClearance - firstRowAtArrival);
    // The cube scales around its center, so its enlarged top edge needs extra clearance.
    const cubeScaleInset = cube.offsetHeight * (cubeEntrance.fromScale - 1) / 2;
    const cubeTopAtArrival = top + cube.offsetTop - arrival;
    return {
      rowTravel,
      rows: rows.map((node, index) => {
        const start = titleRows.start + index * titleRows.stagger;
        return {
          node,
          move: { ...titleRows.move, start },
        };
      }),
      finish: sceneDuration(rows.length),
      arrival,
      documentEnd,
      eyeTravel: eyeExit.amplitude * (eye.offsetTop + eye.offsetHeight * eyeScale.to / 2 + viewport * eyeExit.clearance),
      cubeTravel: cubeEntrance.amplitude * (viewport * (1 + cubeEntrance.clearance) - cubeTopAtArrival + cubeScaleInset),
    };
  }

  function render() {
    const scroll = window.scrollY;
    const shrink = phaseAt(time, eyeScale);
    const exit = phaseAt(time, eyeExit);
    const enter = phaseAt(time, cubeEntrance);
    media.style.setProperty('--scene-eye-scale', 1 + (eyeScale.to - 1) * shrink);
    media.style.transform = 'translateY(' + (scroll - layout.eyeTravel * exit) + 'px)';
    const cubeScale = 1 + (cubeEntrance.fromScale - 1) * (1 - enter);
    const cubeY = scroll - layout.arrival + layout.cubeTravel * (1 - enter);
    cube.style.transform = 'translateY(' + cubeY + 'px) scale(' + cubeScale + ')';
    for (const { node, move } of layout.rows) {
      const rowY = scroll - layout.arrival + layout.rowTravel * (1 - phaseAt(time, move));
      node.style.transform = 'translateY(' + rowY + 'px)';
    }
  }

  function clearRows() {
    for (const { node } of layout.rows) {
      node.style.removeProperty('transform');
    }
  }

  function settle(forward) {
    direction = 0;
    cancelAnimationFrame(frame);
    frame = undefined;
    before = undefined;
    velocity = 0;
    time = forward ? layout.finish : 0;
    // Exchange the visual offsets for the corresponding native position in the same frame.
    window.scrollTo({ top: forward ? layout.arrival : 0, left: 0, behavior: 'instant' });
    media.style.removeProperty('--scene-eye-scale');
    media.style.removeProperty('transform');
    cube.style.removeProperty('transform');
    clearRows();
    setState(forward ? 'exhibition-title-ready' : 'opening-ready');
    setScrollPrompt(!forward);
  }

  function advance(now) {
    if (root.hasAttribute('data-menu-open')) {
      before = undefined;
      frame = requestAnimationFrame(advance);
      return;
    }
    if (preference.matches) {
      settle(direction > 0);
      return;
    }
    if (direction > 0 && !mediaPresentable(cube) && !mediaFailed(cube)) {
      before = undefined;
      frame = requestAnimationFrame(advance);
      return;
    }
    const elapsed = Math.min(now - (before ?? now), 50) * playbackRate;
    before = now;
    const approach = Math.exp(-elapsed / directionResponse);
    const distance = direction * elapsed + (velocity - direction) * directionResponse * (1 - approach);
    velocity = direction + (velocity - direction) * approach;
    time = Math.max(0, Math.min(layout.finish, time + distance));
    if ((direction > 0 && time >= layout.finish) || (direction < 0 && time <= 0)) {
      settle(direction > 0);
      return;
    }
    render();
    frame = requestAnimationFrame(advance);
  }

  function ownsDirection(next) {
    if (preference.matches) return false;
    if (direction) return true;
    const y = Math.max(0, Math.min(window.scrollY, layout.documentEnd));
    return next > 0 ? y <= BOUNDARY_TOLERANCE
      : y > BOUNDARY_TOLERANCE && y <= layout.arrival + BOUNDARY_TOLERANCE;
  }

  function navigate(next) {
    if (!ownsDirection(next)) return false;
    if (direction === next) return true;
    if (!direction) {
      layout = measure();
      time = next > 0 ? 0 : layout.finish;
      if (import.meta.env.DEV && next > 0) {
        performance.mark('scenes:cube-at-start', { detail: { readyState: cube.readyState } });
      }
      if (next > 0) {
        prepareMedia(cube, { play: true });
        prepareExhibit();
      }
    }
    direction = next;
    hero.toggleAttribute('data-header-hidden', next > 0);
    setState(next > 0 ? 'forward-transition' : 'reverse-transition');
    setScrollPrompt(false);
    if (frame === undefined) {
      render();
      frame = requestAnimationFrame(advance);
    }
    return true;
  }

  layout = measure();
  const horizontal = createEraTransition(hero, exhibition, era, getTitleArrival, prepareExhibit);
  setState(window.scrollY <= BOUNDARY_TOLERANCE ? 'opening-ready' : 'exhibition-title-ready');
  function transitionFor(next) {
    if (interEra.active) return interEra;
    if (horizontal.active) return horizontal;
    if (extension.ownsDirection(next)) return extension;
    if (promptExhibits.ownsDirection(next)) return promptExhibits;
    if (exhibits.ownsDirection(next)) return exhibits;
    if (interEra.ownsDirection(next)) return interEra;
    if (horizontal.ownsDirection(next)) return horizontal;
    return { navigate, ownsDirection };
  }
  watchSceneGestures(
    (next) => transitionFor(next).navigate(next),
    (next) => !extension.galleryVisible && transitionFor(next).ownsDirection(next),
  );

  window.addEventListener('scroll', () => {
    if (direction || horizontal.active || interEra.active) return;
    if (window.scrollY <= BOUNDARY_TOLERANCE) {
      setState('opening-ready');
      setScrollPrompt(true);
    } else if (window.scrollY >= layout.arrival - BOUNDARY_TOLERANCE) {
      setState('exhibition-title-ready');
      setScrollPrompt(false);
    }
  }, { passive: true });

  hero.querySelector('a[href="#top"]').addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (horizontal.active || interEra.active) {
      event.preventDefault();
      return;
    }
    if (navigate(-1)) event.preventDefault();
  });

  window.addEventListener('resize', () => {
    const wasAtTitle = Math.abs(window.scrollY - layout.arrival) <= BOUNDARY_TOLERANCE;
    if (direction) clearRows();
    layout = measure();
    if (direction) render();
    else if (wasAtTitle && !horizontal.active && !interEra.active && !root.hasAttribute('data-menu-open') && root.dataset.sceneTransition === 'exhibition-title-ready') {
      window.scrollTo({ top: layout.arrival, behavior: 'instant' });
    }
  });
  preference.addEventListener('change', () => {
    if (preference.matches && direction && !root.hasAttribute('data-menu-open')) settle(direction > 0);
  });
  return () => {
    settle(false);
    hero.removeAttribute('data-header-hidden');
  };
}
