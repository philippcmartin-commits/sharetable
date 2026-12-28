/** Numbers of one kind, in milliseconds. */
export class Times {
  readonly #all: number[] = [];
  add(ms: number): void { this.#all.push(ms); }
  join(other: Times): void { for (const ms of other.#all) this.#all.push(ms); }
  get count(): number { return this.#all.length; }
  at(share: number): number { return [...this.#all].sort((a, b) => a - b)[Math.min(this.#all.length - 1, Math.floor(this.#all.length * share))] ?? 0; }
  get text(): string { return `${String(this.count).padStart(6)}   middle ${this.at(0.5).toFixed(0)}   99 % ${this.at(0.99).toFixed(0)}   longest ${this.at(1).toFixed(0)}`; }
}

interface Sent { value: number; at: number; waitingFor: Set<number> }

/**
 * Every person has a field of their own and writes numbers into it that only go up. So each cell has one writer, and whoever sees a number has everything
 * before it too. Two people in the same record at the same moment is the usual case here, not a rare one.
 */
export class Ledger {
  readonly delays = new Times();
  readonly #sent = new Map<string, Sent[]>();
  readonly #last = new Map<string, { record: string; field: string; value: number }>();
  /** `watchers`: who has this record on the screen, without the one who writes. */
  sent(record: string, field: string, value: number, watchers: Iterable<number>): void {
    const [key, waitingFor] = [`${record} ${field}`, new Set(watchers)];
    this.#last.set(key, { record, field, value });
    if (waitingFor.size > 0) this.#sent.set(key, [...this.#sent.get(key) ?? [], { value, at: performance.now(), waitingFor }]);
  }
  seen(person: number, record: string, fields: Record<string, unknown>): void {
    for (const [field, value] of Object.entries(fields)) {
      const waiting = this.#sent.get(`${record} ${field}`);
      if (!waiting || typeof value !== 'number') continue;
      for (const one of waiting) if (one.value <= value && one.waitingFor.delete(person)) this.delays.add(performance.now() - one.at);
      this.#sent.set(`${record} ${field}`, waiting.filter(({ waitingFor }) => waitingFor.size > 0));
    }
  }
  /** Somebody scrolled on or connected anew, so nothing older has to reach them. */
  leaves(person: number): void { for (const waiting of this.#sent.values()) for (const { waitingFor } of waiting) waitingFor.delete(person); }
  /** What never reached somebody who had it on the screen. */
  get neverSeen(): number { return [...this.#sent.values()].flat().reduce((sum, { waitingFor }) => sum + waitingFor.size, 0); }
  /** What has to be there at the end. */
  get expected(): { record: string; field: string; value: number }[] { return [...this.#last.values()]; }
}
