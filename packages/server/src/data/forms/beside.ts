import { NAMING_TYPES } from '@toastable/shared';
import type { Field, Id, StoredRecord } from '@toastable/shared';
import { cellOf } from '../cells/context.ts';
import { cellText } from '../cells/text.ts';
import type { Gate } from '../gate.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { Sight } from '../records/sight.ts';
import { isReadableInFull, limitsOn, readInFull } from '../structure/reach.ts';
import type { Sources } from '../structure/reach.ts';
import type { Way } from './plan.ts';

/** What can stand beside a name says something by itself. People, files and other records would tell more than the builder sees at a glance. */
export const canStandBeside = ({ type }: Pick<Field, 'type'>): boolean => NAMING_TYPES.has(type) || type === 'singleSelect';

/** The text beside the name of a record to choose. null: this person, or whoever has the link, gets none. */
export function besideFor(stage: Reading, link: LinkField, shows: Id<'field'> | undefined, way: Way): ((record: StoredRecord) => string) | null {
  const field = shows && stage.schema.fields.get(shows);
  if (!field || field.tableId !== link.options.tableId || !canStandBeside(field)) return null;
  const text = (record: StoredRecord): string => cellText(field, cellOf(record, field), stage.context);
  const copied = way.by === 'link' ? way.copy.fields.find(({ id }) => id === field.id) : null;
  // Another kind of field than the one that was published is nobody's decision.
  if (copied !== null) return copied?.type === field.type && isForEveryone(stage, field) ? text : null;
  return way.by === 'person' ? besideForPerson(stage, field, way, text) : null;
}
function besideForPerson(stage: Reading, field: Field, way: Extract<Way, { by: 'person' }>, text: (record: StoredRecord) => string): ((record: StoredRecord) => string) | null {
  if (way.isDecided && isForEveryone(stage, field)) return text;
  const base: Gate = way.gate.through({ via: 'base' });
  if (!isReadableInFull(base, stage.schema, field.id)) return null;
  const sight = new Sight(stage, base);
  return (record) => (sight.row(record) ? text(record) : '');
}
/**
 * Whoever published the form decided to show it, but not against a rule: if one hides the field, what it draws on, or records of a table behind
 * it from anybody, it is only for those who can read it in the base.
 */
function isForEveryone({ schema, db }: Reading, field: Field): boolean {
  const sources: Sources = { fields: new Set(), tables: new Set() };
  readInFull(schema, field.id, sources);
  const { fields, tables } = limitsOn(db, { fields: sources.fields, tables: new Set() });
  return !fields && !tables && ![field.tableId, ...sources.tables].some((id) => prepared(db, 'SELECT 1 FROM record_rules WHERE table_id = ? LIMIT 1').get(id));
}
