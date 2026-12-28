import type { FieldType } from '../model/fields.ts';
import { DECIMAL_TYPES, FINE_TIME, readable } from './writing.ts';
import type { Writing } from './writing.ts';
import { phrase } from '../language/speech.ts';

/** One way in which values of a column are different once they are here. */
export interface ColumnChange { why: string; count: number; /** The first few as they were in the file. */ examples: { row: number; value: string }[] }
interface ColumnParts { type: FieldType; writing: Writing; /** For times that name none. */ timeZone: string; /** Those that the field has already. */ choices?: readonly string[] }

const [EXAMPLES, LONGEST] = [5, 200];
const ONE_LINE: ReadonlySet<FieldType> = new Set(['text', 'email', 'url', 'phone']);
const WHY = {
  digits: phrase('A number keeps about 15 digits, so the last digits of these are different'),
  zeros: phrase('Numbers have no zeros at the front, so those are gone'),
  fraction: phrase('Times are kept to the thousandth of a second. What was smaller is cut off'),
  breaks: phrase('Text of one line has no line breaks, so they became spaces'),
  skipped: phrase('The clocks were put forward over these times, so they don’t exist in the time zone of the field. They were moved forward by as much'),
  twice: phrase('The clocks were put back, so these times exist twice in the time zone of the field. The first one was taken'),
  capitals: phrase('These differ from another choice only in capitals, so they became that one'),
  empty: phrase('These cells were empty while others say no. A checkbox looks the same for both'),
} as const;
type Kind = keyof typeof WHY;

/** Goes along with the values of a column that a field has taken, and collects what isn't as it was. What a field refused doesn't belong here. */
export class ColumnChanges {
  readonly #parts: ColumnParts;
  readonly #found = new Map<Kind, ColumnChange>();
  /** The first way in which each choice was written, by its name in small letters. */ readonly #choices = new Map<string, string>();
  readonly #exact: ReadonlySet<string>;
  #empty = 0;
  #hasNo = false;
  constructor(parts: ColumnParts) {
    this.#parts = parts;
    this.#exact = new Set(parts.choices);
    for (const name of parts.choices ?? []) this.#choice(name);
  }

  /** `row`: of the file, for the examples. */
  add(raw: string, row: number): void {
    const { type, writing } = this.#parts;
    const text = raw.trim();
    if (type === 'checkbox') { if (text === '') this.#empty += 1; else if (/^(?:false|no|unchecked|0)$/i.test(text)) this.#hasNo = true; }
    if (text === '') return;
    if (ONE_LINE.has(type)) { if (/[\r\n]/.test(raw)) this.#note('breaks', row, raw); return; }
    if (type === 'singleSelect') {
      const taken = this.#exact.has(text) ? text : this.#choice(text);
      if (taken !== text) this.#note('capitals', row, `${text} → ${taken}`);
    } else if (DECIMAL_TYPES.has(type)) {
      const digits = /\d[\d.]*|\.\d+/.exec(readable(type, raw, writing))?.[0] ?? '';
      if (/^0\d/.test(digits)) this.#note('zeros', row, raw);
      if (!keepsDigits(digits)) this.#note('digits', row, raw);
    } else if (type === 'dateTime') {
      if (/[1-9]/.test(FINE_TIME.exec(text)?.[2] ?? '')) this.#note('fraction', row, raw);
      const clocks = clocksAt(readable(type, raw, writing), this.#parts.timeZone);
      if (clocks) this.#note(clocks, row, raw);
    }
  }
  get found(): ColumnChange[] {
    return [...this.#found.values(), ...(this.#hasNo && this.#empty > 0 ? [{ why: WHY.empty, count: this.#empty, examples: [] }] : [])];
  }

  #choice(name: string): string {
    const key = name.toLowerCase();
    const known = this.#choices.get(key) ?? name;
    this.#choices.set(key, known);
    return known;
  }
  #note(kind: Kind, row: number, value: string): void {
    const change = this.#found.get(kind) ?? { why: WHY[kind], count: 0, examples: [] };
    change.count += 1;
    if (change.examples.length < EXAMPLES) change.examples.push({ row, value: value.length > LONGEST ? `${value.slice(0, LONGEST)}…` : value });
    this.#found.set(kind, change);
  }
}

/** Whether a number has the same digits after it was read. */
function keepsDigits(text: string): boolean {
  const digits = text.replace('.', '').replace(/^0+/, '').replace(/0+$/, '');
  if (digits.length <= 15) return true;
  return (Number(text).toExponential().split('e')[0] ?? '').replace('.', '') === digits;
}
/** Whether the clocks of the zone skip this time, or show it twice. null: neither, or the text names its zone itself. */
function clocksAt(text: string, timeZone: string): 'skipped' | 'twice' | null {
  const found = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2})(:\d{2}(?::\d{2}(?:\.\d{1,3})?)?))?$/.exec(text.trim());
  if (!found) return null;
  try {
    const time = Temporal.PlainDateTime.from(`${found[1]}T${(found[2] ?? '00').padStart(2, '0')}${found[3] ?? ':00'}`);
    const [earlier, later] = (['earlier', 'later'] as const).map((disambiguation) => time.toZonedDateTime(timeZone, { disambiguation }));
    if (!earlier || !later || earlier.epochMilliseconds === later.epochMilliseconds) return null;
    return earlier.toPlainDateTime().equals(time) ? 'twice' : 'skipped';
  } catch { return null; }
}
