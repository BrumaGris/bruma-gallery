const DEFAULT_CHARACTERS = '!+:;?=/';
const SYMBOL_INTERVAL = 45;
const hoverPointer = matchMedia('(any-hover: hover) and (any-pointer: fine)');

export function bindScrambleHover(target, play, canStart) {
  target.addEventListener('pointerenter', (event) => {
    if (hoverPointer.matches && event.pointerType !== 'touch' && canStart()) play();
  });
}

function scrambleFrames(text, duration, symbols) {
  const letters = Array.from(text);
  const lockTimes = letters.map((_, index) =>
    duration * ((index + 1 + Math.random() * 0.5) / (letters.length + 0.5))
  );
  const randomSymbols = () => letters.map(() => symbols[Math.floor(Math.random() * symbols.length)]);

  function render(elapsed, random, disappearing = false) {
    return letters.map((letter, index) => {
      const lockTime = lockTimes[index];
      if (/\s/.test(letter) || letter === '↴') return letter;
      if (!disappearing) return elapsed >= lockTime ? letter : random[index];
      if (elapsed >= lockTime) return ' ';
      return elapsed >= lockTime - duration * 0.4 ? random[index] : letter;
    }).join('');
  }

  return { randomSymbols, render };
}

export function createScrubbedScramble(text, duration) {
  const { randomSymbols, render } = scrambleFrames(text, duration, Array.from(DEFAULT_CHARACTERS));
  const frames = Array.from({ length: Math.ceil(duration / SYMBOL_INTERVAL) }, randomSymbols);
  return (progress) => {
    if (progress >= 1) return text;
    const elapsed = progress * duration;
    return render(elapsed, frames[Math.floor(elapsed / SYMBOL_INTERVAL)]);
  };
}

export function createTextScramble(element, { duration, characters = DEFAULT_CHARACTERS }) {
  const overlay = element.querySelector('.scramble__overlay');
  const symbols = Array.from(characters);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame;

  function reset() {
    cancelAnimationFrame(frame);
    overlay.textContent = '';
    delete element.dataset.scrambling;
  }

  function play({ direction = 'in', delay = 0, duration: playDuration = duration, onFinish } = {}) {
    reset();
    if (reducedMotion.matches || !symbols.length) {
      onFinish?.();
      return;
    }

    const now = performance.now();
    const started = now + delay;
    const disappearing = direction === 'out';
    const frames = scrambleFrames(element.firstElementChild.textContent, playDuration, symbols);
    let updated = -SYMBOL_INTERVAL;
    let random = [];

    function render(now) {
      const elapsed = now - started;
      if (elapsed >= playDuration || reducedMotion.matches) {
        reset();
        onFinish?.();
        return;
      }

      if (elapsed < 0) {
        frame = requestAnimationFrame(render);
        return;
      }

      if (elapsed - updated >= SYMBOL_INTERVAL) {
        random = frames.randomSymbols();
        updated = elapsed;
      }

      overlay.textContent = frames.render(elapsed, random, disappearing);
      frame = requestAnimationFrame(render);
    }

    element.dataset.scrambling = '';
    render(now);
  }

  play.cancel = reset;
  return play;
}
