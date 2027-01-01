import { putBack } from './dataCopy.ts';
import type { Place } from './place.ts';

/** How often a new version may fail to start before the old one comes back. */
const CHANCES = 2;

/**
 * An update is a trial until the new version has run for a moment. What is going on stands in `trial.json`, so after a power cut
 * the next start goes on where it was. The order in `back` matters: first that we go back, then the data, then which version runs.
 */
export class Trials {
  readonly #place: Place;
  #failures = 0;
  /** `isBelow`: the version from before is there and watches. */
  readonly #isBelow: boolean;
  constructor(place: Place, isBelow = false) { this.#place = place; this.#isBelow = isBelow; }

  /** At every start, before the server. */
  resume(): void {
    const { trial, current, outcome } = this.#place;
    if (trial?.step === 'back') this.back(trial.reason ?? 'The update was cut off');
    // It has passed, and only the rest wasn't written down any more.
    else if (trial?.isWatched && trial.to === current) this.passed();
    else if (trial?.isWatched) { if (!this.#isBelow) this.back('The update was cut off'); }
    // Cut off before the new version was chosen: nothing has changed yet.
    else if (trial && trial.to !== current) this.#place.trial = null;
    // Cut off after it had passed: people have worked with it since, so it never goes back.
    else if (trial && outcome?.ok && outcome.to === trial.to) this.#place.trial = null;
  }
  get isOn(): boolean { return this.#place.trial !== null; }
  /** The two versions that are still needed then. null: there was no trial. */
  passed(): [string, string] | null {
    const { trial } = this.#place;
    if (!trial) return null;
    // With this it is decided.
    if (trial.isWatched) this.#place.current = trial.to;
    this.#place.outcome = { from: trial.from, to: trial.to, ok: true, at: new Date().toISOString() };
    this.#place.trial = null;
    return [trial.to, trial.from];
  }
  /** true: the old version is back. */
  failed(reason: string): boolean {
    if (!this.isOn || ++this.#failures < CHANCES) return false;
    this.back(reason);
    return true;
  }
  back(reason: string): void {
    const place = this.#place;
    const { trial } = place;
    if (!trial) return;
    place.trial = { ...trial, step: 'back' };
    putBack(place.settings.data, trial.copy);
    place.current = trial.from;
    place.outcome = { from: trial.from, to: trial.to, ok: false, at: new Date().toISOString(), reason };
    place.trial = null;
  }
}
