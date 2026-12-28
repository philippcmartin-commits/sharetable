/** A key to somebody's data in Airtable. It lives in memory and nowhere else: it can't be printed or saved by accident, and it is gone as soon as the work is over. */
export class Token {
  #value: string | null;
  constructor(value: string) { this.#value = value; }
  forget(): void { this.#value = null; }
  headers(): Readonly<Record<string, string>> {
    if (this.#value === null) throw new Error('This key was forgotten already');
    // no text
    return { authorization: `Bearer ${this.#value}` };
  }
  toJSON(): string { return '[key]'; }
  toString(): string { return '[key]'; }
}
