import { createRiftRenderer } from './rift-renderer.js';
import { ease } from './rift-timeline.js';
import { interludes } from './rift-config.js';
import { mediaFailed, pauseMedia, prepareMedia } from './media-loader.js';

const exhibitionVideos = ['Interlude_01_B2B.mp4', 'Interlude_02_B2W.mp4'];

export function createInterludes(overlay) {
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const video = overlay.querySelector('video');
  const canvas = overlay.querySelector('canvas');
  const draw = createRiftRenderer(canvas, video);
  const positions = [0, 0];
  let prepared, active, shown, frame;

  function prepare(index, play = false) {
    if (prepared !== index && (shown !== undefined || active)) return;
    prepared = index;
    const file = exhibitionVideos[index];
    const src = import.meta.env.BASE_URL + 'videos/' + file;
    video.dataset.poster = file.replace('.mp4', '.webp');
    prepareMedia(video, { src, play, warmFrame: !play });
  }

  function render() {
    const { config, phase, settings, time, size } = active;
    const linear = time / settings.duration;
    draw(phase, ease(linear, settings.easing), {
      ...settings, pixelSize: size * config.pixelScale, counterMotion: 0,
    }, { linear });
  }

  function show(index, position) {
    positions[index] = position;
    shown = position === 1 ? index : undefined;
    overlay.hidden = shown === undefined;
    video.toggleAttribute('data-fullscreen', shown !== undefined);
    canvas.hidden = true;
    root.removeAttribute('data-rift-transition');
    root.toggleAttribute('data-rift-visible', shown !== undefined);
    if (shown === undefined) {
      pauseMedia(video);
      canvas.width = canvas.height = 1;
    } else prepare(index, true);
  }

  function advance(now) {
    const state = active;
    const elapsed = Math.min(50, now - (state.previous ?? now));
    state.previous = now;
    if (!root.hasAttribute('data-menu-open')) {
      if (state.time === (state.direction > 0 ? state.settings.duration : 0)) {
        active = undefined;
        show(state.index, state.from);
        return;
      }
      if (mediaFailed(video)) {
        active = undefined;
        show(state.index, state.from);
        return;
      }
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        overlay.hidden = false;
        root.setAttribute('data-rift-visible', '');
        state.time = Math.max(0, Math.min(state.settings.duration, state.time + elapsed * state.direction));
        if (motion.matches || state.time === (state.direction > 0 ? state.settings.duration : 0)) {
          active = undefined;
          show(state.index, state.lower + Number(state.direction > 0));
          return;
        }
        render();
      }
    }
    frame = requestAnimationFrame(advance);
  }

  function navigate(index, direction) {
    if (active) {
      active.direction = direction;
      return true;
    }
    const from = positions[index];
    const lower = Math.min(from, from + direction);
    const config = interludes[index];
    const phase = lower === 0 ? 'opening' : 'closing';
    const settings = config[phase];
    // Loading a new source resets playbackRate to defaultPlaybackRate.
    video.defaultPlaybackRate = settings.playbackRate;
    video.playbackRate = settings.playbackRate;
    prepare(index, true);
    active = { index, config, phase, settings, from, lower, direction,
      time: direction > 0 ? 0 : settings.duration,
      size: settings.pixelSize * Math.min(root.clientWidth, root.clientHeight) / 1080 };
    root.dataset.riftTransition = '';
    frame = requestAnimationFrame(advance);
    return true;
  }

  function reset(index, position) {
    if (active) cancelAnimationFrame(frame);
    active = undefined;
    show(shown ?? index, 0);
    positions[index] = position;
  }

  return { prepare, navigate, reset, position: (index) => positions[index], get active() { return active?.index; } };
}
