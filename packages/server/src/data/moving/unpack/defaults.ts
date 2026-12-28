import { AppError, fieldDefaultSchema, phrase } from '@sharetable/shared';
import type { Field, FieldDefault, Id, Said } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { asValue } from '../../../language/said.ts';
import type { BaseSchema } from '../../memory/schema.ts';
import { isSameDefault, settleDefault } from '../../structure/defaults.ts';
import { standingDefault } from '../../records/defaults.ts';
import { Pace } from '../pace.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Renewal } from '../parcel/renew.ts';
import type { Candidate } from './settleAll.ts';

/** The rest are values of their own, in which an ID would only be a text. */
const WITH_IDS: ReadonlySet<Field['type']> = new Set(['singleSelect', 'multiSelect', 'singleUser', 'multiUser']);

/** Default values of the fields that arrived, checked like those of a request. What doesn't fit is said, and then the field has none. */
export async function arrivingDefaults(db: Database, { fields, tables }: BaseSchema, candidates: readonly Candidate[], renewal: Renewal, left: Leftovers): Promise<Map<Id<'field'>, FieldDefault>> {
  const found = new Map<Id<'field'>, FieldDefault>();
  const look = ({ id, type, begins }: Candidate): void => {
    const field = fields.get(id);
    if (!field || begins === undefined || begins === null) return;
    const say = (why: Said): void => { left.add({ where: `${tables.get(field.tableId)?.name ?? ''} / ${field.name}`, what: 'field', how: 'changed', why, original: { default: begins } }); };
    if (field.type !== type) { say(phrase('The field has another type here, so new records begin without its default value')); return; }
    const parsed = fieldDefaultSchema.safeParse(WITH_IDS.has(field.type) ? renewal.inside(begins) : begins);
    if (!parsed.success) { say(phrase('Its default value cannot be read, so new records begin without one')); return; }
    try {
      // Everybody whom the parcel names is known by now, and those without an account are only a name.
      const settled = settleDefault(field, parsed.data, () => true) ?? undefined;
      const here = standingDefault(db, field, settled);
      if (!isSameDefault(settled, here)) say(phrase('Its default value names people who have no account here. New records begin without them'));
      if (here) found.set(id, here);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      say(phrase('Its default value does not fit, so new records begin without one. {problem}', { problem: asValue(error.said) }));
    }
  };
  const pace = new Pace(20, 2000);
  for (let at = 0; at < candidates.length;) at += await pace.piece((size) => { const some = candidates.slice(at, at + size); some.forEach(look); return some.length; });
  return found;
}
