// input.js — keyboard state + one-shot presses + a mouse click queue.
// Coordinates are reported in the HUD canvas's own 1280x720 space, so menu
// hit-testing does not care how the page is scaled.

export function createInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  const clicks = [];

  const HANDLED = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyG', 'KeyF', 'KeyC', 'KeyP',
    'KeyR', 'KeyM', 'Enter', 'Escape',
  ]);

  window.addEventListener('keydown', (e) => {
    if (HANDLED.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => { down.delete(e.code); });
  window.addEventListener('blur', () => { down.clear(); });

  canvas.addEventListener('mousedown', (e) => {
    const r = canvas.getBoundingClientRect();
    clicks.push({
      x: (e.clientX - r.left) / r.width * 1280,
      y: (e.clientY - r.top) / r.height * 720,
    });
  });

  return {
    down: (code) => down.has(code),
    take(code) {
      if (pressed.has(code)) { pressed.delete(code); return true; }
      return false;
    },
    axis(negCode, posCode) {
      return (down.has(posCode) ? 1 : 0) - (down.has(negCode) ? 1 : 0);
    },
    clicks,
    clearClicks() { clicks.length = 0; },
  };
}
