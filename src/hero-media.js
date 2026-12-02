export function watchEyePlayback(video, { onFirstFrame, onPlaying, onFailure }) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const playable = () => !video.paused && !video.seeking
    && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  let previousTime;
  let pendingPlay = false;
  let retriedError = false;

  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onFirstFrame();
  else video.addEventListener('loadeddata', onFirstFrame, { ...options, once: true });

  function confirm() {
    controller.abort();
    onPlaying();
  }

  if (typeof video.requestVideoFrameCallback === 'function') {
    function inspectFrame(_now, { mediaTime }) {
      if (playable() && !document.hidden) {
        if (previousTime !== undefined && mediaTime !== previousTime) {
          confirm();
          return;
        }
        previousTime = mediaTime;
      } else {
        previousTime = undefined;
      }
      video.requestVideoFrameCallback(inspectFrame);
    }
    video.requestVideoFrameCallback(inspectFrame);
  } else {
    previousTime = video.currentTime;
    video.addEventListener('timeupdate', () => {
      if (playable() && !document.hidden && video.currentTime !== previousTime) confirm();
      previousTime = video.currentTime;
    }, options);
  }

  function reportError() {
    onFailure('video-error');
  }

  async function tryPlay() {
    if (pendingPlay || document.hidden || video.error || !video.paused) return;
    pendingPlay = true;
    try {
      await video.play();
    } catch (error) {
      if (error.name === 'NotAllowedError') onFailure('autoplay-blocked');
      if (error.name === 'NotSupportedError') reportError();
    } finally {
      pendingPlay = false;
    }
  }

  function retryOnGesture() {
    if (!pendingPlay && video.error && !retriedError) {
      retriedError = true;
      video.load();
    }
    tryPlay();
  }

  video.addEventListener('error', reportError, options);
  document.addEventListener('visibilitychange', tryPlay, options);
  document.addEventListener('pointerdown', retryOnGesture, { ...options, capture: true });
  document.addEventListener('keydown', retryOnGesture, { ...options, capture: true });
  if (video.error) reportError();
  else tryPlay();
}
