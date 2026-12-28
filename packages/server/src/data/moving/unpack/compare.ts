import { isId } from '@sharetable/shared';
import type { ArrivalReport, ComparedField, Field, Id, ParcelRecord } from '@sharetable/shared';
import { lookOf, shownField } from '../../cells/context.ts';
import type { CellContext } from '../../cells/context.ts';
import type { Reading } from '../../memory/stage.ts';
import type { RecordStore } from '../../records/store.ts';
import { Breaks } from '../pace.ts';
import { plainOf } from '../parcel/plain.ts';
import type { Renewal } from '../parcel/renew.ts';
import { numberIn, numbersAlike } from './numbersAlike.ts';
import type { ArrivingTable } from './structure.ts';
import { recordFrom } from './records.ts';
import type { Unpacking } from './records.ts';

const MOST_EXAMPLES = 10;
const LONGEST_EXAMPLE = 500;
type Likeness = 'same' | 'rounded' | 'otherForm' | 'different';

/** Third pass: what the other program showed against what was worked out here. */
export async function compareResults(around: Unpacking, store: RecordStore, table: ArrivingTable): Promise<ArrivalReport['compared']> {
  const { baseId, source, renewal, progress } = around;
  const found = store.lookAtBase(baseId);
  if (!found) return [];
  try {
    const fields = [...table.fields].flatMap(([old, { there, isText, field: { id } }]) => {
      const field = found.stage.schema.fields.get(id);
      if (!there.compare || isText || !field) return [];
      const result: ComparedField = { tableId: table.id, fieldId: id, where: `${table.name} / ${field.name}`, records: 0, different: 0, rounded: 0, otherForm: 0, examples: [] };
      return [{ old, field, digits: digitsOf(field, found.stage.context), showsRecords: shownField(field, found.stage.context)?.type === 'link', result }];
    });
    if (fields.length === 0) return [];
    const breaks = new Breaks();
    for await (const lines of source.lines(table.there.id)) for (const line of lines) {
      progress.check();
      await breaks.maybe();
      progress.add(1);
      const there = recordFrom(line);
      if (!('why' in there) && there.shown) for (const one of fields) compareCell(found.stage, there, renewal, one);
    }
    return fields.map(({ result }) => result);
  } finally { found.release(); }
}

interface Compared { old: string; field: Field; /** Digits that the field shows after the point. */ digits: number | undefined; showsRecords: boolean; result: ComparedField }
function compareCell(stage: Reading, there: ParcelRecord, renewal: Renewal, { old, field, digits, showsRecords, result }: Compared): void {
  const recordId = renewal.id('record', there.id);
  const record = stage.record(field.tableId, recordId);
  if (!record) return;
  const here = plainOf(field, record.cells[field.id] ?? null, stage.context);
  // One that is missing was empty there.
  const given = there.shown && Object.hasOwn(there.shown, old) ? there.shown[old] : null;
  const shown = showsRecords ? [given].flat(3).map((one) => (isId('record', one) ? stage.context.linkName(renewal.id('record', one)) : one)) : given;
  result.records += 1;
  const likeness = likenessOf(shown, here, digits);
  if (likeness === 'same') return;
  result[likeness] += 1;
  if (likeness === 'different' && result.examples.length < MOST_EXAMPLES) result.examples.push({ recordId, there: textOf(shown), here: textOf(here) });
}
function digitsOf(field: Field, context: CellContext): number | undefined {
  const look = lookOf(field, context);
  switch (look?.type) {
    case 'number': case 'currency': return look.options.precision;
    case 'percent': return look.options.precision + 2;
    default: return undefined;
  }
}
const partsOf = (value: unknown): string[] => [value].flat(3).filter((one) => one !== null && one !== undefined && one !== '').map((one) => (typeof one === 'object' ? JSON.stringify(one) : String(one)));
const textOf = (value: unknown): string => partsOf(value).join(', ').slice(0, LONGEST_EXAMPLE);

/** A list can also have been shown as one text. `digits`: how many the field shows after the point, if it says so. */
export function likenessOf(there: unknown, here: string | string[] | null, digits?: number): Likeness {
  const [one, other] = [partsOf(there), partsOf(here)];
  if (one.join(', ') === other.join(', ')) return 'same';
  if (one.length !== other.length) return isNothing(one) && isNothing(other) ? 'otherForm' : 'different';
  let worst: Likeness = 'same';
  for (const [index, part] of one.entries()) {
    const likeness = likenessOfParts(part, other[index] ?? '', digits);
    if (likeness === 'different') return 'different';
    if (likeness !== 'same') worst = likeness;
  }
  return worst;
}
/** Some programs show a box that isn't ticked as "false" and others not at all. A 0 is a number, and no number is something else. */
const isNothing = (parts: readonly string[]): boolean => parts.length === 0 || (parts.length === 1 && /^false$/i.test(parts[0]!));
const isNo = (text: string): boolean => /^(false|0|no)$/i.test(text);
const isYes = (text: string): boolean => /^(true|1|yes|checked)$/i.test(text);

function likenessOfParts(there: string, here: string, digits: number | undefined): Likeness {
  if (there === here) return 'same';
  const numbers = [numberIn(there), numberIn(here)] as const;
  if (numbers[0] && numbers[1]) return numbersAlike(numbers[0], numbers[1], digits);
  if ((isYes(there) && isYes(here)) || (isNo(there) && isNo(here))) return 'otherForm';
  const dates = [there, here].map((text) => (/^\d{4}-\d\d-\d\d/.test(text) ? Date.parse(text) : Number.NaN));
  return !Number.isNaN(dates[0]) && dates[0] === dates[1] ? 'otherForm' : 'different';
}
