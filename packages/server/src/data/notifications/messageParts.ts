import type { Id } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import { Sight } from '../records/sight.ts';
import type { Place } from './notices.ts';

/** Where a value of a message comes from. Who may not see all of it reads "…" instead. */
export interface Origin {
  /** Records that have to be in sight, each with those of the `fields` that are in its table. */ records: Id<'record'>[]; fields: Id<'field'>[];
  /** Records of which only the name counts, as in a link. */ links: Id<'record'>[];
  /** Fields and tables that are named themselves. */ named: (Id<'field'> | Id<'table'>)[];
  /** The name of whoever did something, which only people who work in the base may know. */ hasPerson: boolean;
  /** More than anybody could check. */ isTooMuch: boolean;
}
export type MessagePart = string | { text: string; origin: Origin };

const HIDDEN = '…';
/** The text for one person at this moment. Rights are asked each time it is read, so what was taken away since is gone here too. */
export function textFor(parts: readonly MessagePart[], place: Place, gate: Gate): string {
  const sight = new Sight(place.stage, gate);
  return parts.map((part) => (typeof part === 'string' ? part : part.text === '' || sees(part.origin, place, gate, sight) ? part.text : HIDDEN)).join('');
}
function sees({ records, fields, links, named, hasPerson, isTooMuch }: Origin, { stage, spots }: Place, gate: Gate, sight: Sight): boolean {
  if (isTooMuch || (hasPerson && !gate.knowsPeople(stage.schema.id))) return false;
  const { schema } = stage;
  const all = fields.map((id) => schema.fields.get(id));
  if (all.some((field) => field === undefined)) return false;
  const mayName = (id: string): boolean => {
    const field = schema.fields.get(id as Id<'field'>);
    return field ? sight.field(field.tableId, field.id) !== 'hidden' : gate.table(id as Id<'table'>).permissions.has('record.read');
  };
  return named.every(mayName)
    && records.every((id) => {
      const record = stage.find(id);
      if (!record || !spots.find(record, null)) return false;
      return all.every((field) => field?.tableId !== record.tableId || spots.find(record, field.id) !== null);
    })
    && links.every((id) => {
      const record = stage.find(id);
      return record !== undefined && ((sight.link(record) && sight.linkNames(record.tableId)) || spots.find(record, stage.schema.tables.get(record.tableId)?.primaryFieldId ?? null) !== null);
    });
}
