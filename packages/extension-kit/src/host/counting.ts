import { FRAME_LIMITS } from '@sharetable/shared';

/** Each says false when it is too much. Counts in windows, so somebody can use up two at once, but not more. */
export function counterOf(clock: () => number = () => performance.now()): { hears(letters: number): boolean; opens(): boolean } {
  let began = clock();
  let [messages, letters, opened] = [0, 0, 0];
  const turn = (): void => {
    const at = clock();
    if (at - began < FRAME_LIMITS.windowMs) return;
    began = at;
    [messages, letters, opened] = [0, 0, 0];
  };
  return {
    hears(more) { turn(); messages += 1; letters += more; return messages <= FRAME_LIMITS.messages && letters <= FRAME_LIMITS.letters; },
    opens() { turn(); opened += 1; return opened <= FRAME_LIMITS.opens; },
  };
}
