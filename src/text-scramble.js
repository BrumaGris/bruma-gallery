const DEFAULT_CHARACTERS = '!+:;?=/';
const SYMBOL_INTERVAL = 45;

export function createTextScramble(element, { duration, characters = DEFAULT_CHARACTERS }) {
  const text = element.firstElementChild.textContent;
  const overlay = element.querySelector('.scramble__overlay');
  const letters = Array.from(text);
  const symbols = Array.from(characters);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame;

  function reset() {
    cancelAnimationFrame(frame);
    overlay.textContent = '';
    delete element.dataset.scrambling;
  }

  return function play({ direction = 'in', onFinish } = {}) {
    reset();
    if (reducedMotion.matches || !symbols.length) {
      onFinish?.();
      return;
    }

    const started = performance.now();
    const disappearing = direction === 'out';
    const lockTimes = letters.map((_, index) =>
      duration * ((index + 1 + Math.random() * 0.5) / (letters.length + 0.5))
    );
    let updated = -SYMBOL_INTERVAL;
    let random = [];

    function render(now) {
      const elapsed = now - started;
      if (elapsed >= duration || reducedMotion.matches) {
        reset();
        onFinish?.();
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
        return elapsed >= lockTime - duration * 0.4 ? random[index] : letter;
      }).join('');
      frame = requestAnimationFrame(render);
    }

    element.dataset.scrambling = '';
    render(started);
  };
}
