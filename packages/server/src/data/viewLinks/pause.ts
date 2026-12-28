import { setImmediate } from 'node:timers/promises';

/** Nobody else is served while the server works in one go, so after this long everybody has a turn. */
const LONG_MS = 15;
/** Called between two pieces of work: lets others go first once it has taken a while. */
export function pausing(): () => Promise<void> {
  let began = performance.now();
  return async () => {
    if (performance.now() - began < LONG_MS) return;
    await setImmediate();
    began = performance.now();
  };
}
