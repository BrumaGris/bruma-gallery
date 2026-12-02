const DEFAULT_CHARACTERS = '!+:;?=/';
const SYMBOL_INTERVAL = 45;
const hoverPointer = matchMedia('(any-hover: hover) and (any-pointer: fine)');

export function bindScrambleHover(target, play, canStart) {
  target.addEventListener('pointerenter', (event) => {
    if (hoverPointer.matches && event.pointerType !== 'touch' && canStart()) play();
  });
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
    const letters = Array.from(element.firstElementChild.textContent);
    const disappearing = direction === 'out';
    const lockTimes = letters.map((_, index) =>
      playDuration * ((index + 1 + Math.random() * 0.5) / (letters.length + 0.5))
    );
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
        random = letters.map(() => symbols[Math.floor(Math.random() * symbols.length)]);
        updated = elapsed;
      }

      overlay.textContent = letters.map((letter, index) => {
        const lockTime = lockTimes[index];
        if (/\s/.test(letter)) return letter;
        if (!disappearing) return elapsed >= lockTime ? letter : random[index];
        if (elapsed >= lockTime) return ' ';
        return elapsed >= lockTime - playDuration * 0.4 ? random[index] : letter;
      }).join('');
      frame = requestAnimationFrame(render);
    }

    element.dataset.scrambling = '';
    render(now);
  }

  play.cancel = reset;
  return play;
}
