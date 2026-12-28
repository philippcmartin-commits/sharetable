import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';

const AT_ONCE = 4;
const MOST_WAITING = 60;

/** Questions through one link wait for each other, so that a link that a thousand people have doesn't fill the memory with their lists and hold up everybody else. */
export class LinkLanes {
  readonly #lanes = new Map<Id<'viewLink'>, { running: number; waiting: (() => void)[] }>();
  async run<T>(id: Id<'viewLink'>, work: () => T | Promise<T>): Promise<T> {
    const lane = this.#lanes.get(id) ?? { running: 0, waiting: [] };
    this.#lanes.set(id, lane);
    if (lane.running >= AT_ONCE) {
      if (lane.waiting.length >= MOST_WAITING) throw new AppError('busy', 'Too many people look at this at the moment. Try again shortly.', { retryAfter: 5 });
      await new Promise<void>((resolve) => { lane.waiting.push(resolve); });
    } else lane.running += 1;
    try { return await work(); } finally {
      // The place goes directly to the next one, so nobody can slip in between.
      const next = lane.waiting.shift();
      if (next) next(); else if ((lane.running -= 1) === 0) this.#lanes.delete(id);
    }
  }
}
