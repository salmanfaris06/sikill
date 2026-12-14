import type { Clock, TimerHandle } from '@opentui/core';
import { fade } from './theme';

const steps = 8;

// Keep the original deadline across resizes and skip frames missed during a scan.
export function playReveal(clock: Clock, start: number, duration: number, paint: (frame: number) => void) {
  const interval = duration / steps;
  let timer: TimerHandle | undefined;
  function tick() {
    const frame = Math.min(steps, Math.floor((clock.now() - start) / interval));
    paint(frame);
    if (frame < steps) {
      const delay = start + (frame + 1) * interval - clock.now();
      timer = clock.setTimeout(tick, Math.max(1, Math.ceil(delay)));
    }
  }
  tick();
  return () => { if (timer !== undefined) clock.clearTimeout(timer); };
}

// Position runs from the first letter or bottom row (0) to the last letter or top row (1).
export function revealPalette(frame: number, position: number) {
  const last = fade.length - 1;
  const delay = Math.round(position * (steps - last));
  return fade[Math.max(0, Math.min(last, frame - delay))];
}
