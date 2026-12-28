import type { Id, ScriptCalls, ScriptTable } from '../../../../shared/src/index.ts';
import { askRecords } from '../calls.ts';
import { most } from '../host.ts';
import { known } from '../names.ts';
import type { Directory } from '../names.ts';
import { entriesOf, isObject } from '../world/kinds.ts';
import { Field } from './field.ts';
import { QueryResult, Record } from './query.ts';

type Ask = ScriptCalls['selectRecords']['ask'];
/** The records of a table, or of a view in it. */
export interface Source { table: ScriptTable; fields: Directory<Field>; viewId?: Id<'view'> }
/** `recordColorMode` stands in many scripts and would change nothing here. */
const KNOWN_OPTIONS = ['fields', 'sorts', 'recordIds', 'recordColorMode'];

const listIn = (options: { [key: string]: unknown }, name: string): unknown[] | null => {
  const list = options[name];
  if (list === undefined || list === null) return null;
  if (!Array.isArray(list)) throw new TypeError(`"${name}" needs a list`);
  return entriesOf(list);
};
/** An ID, or anything with one: a record, or a linked record from a cell. */
export function recordIdOf(asked: unknown): Id<'record'> {
  const id = isObject(asked) ? asked['id'] : asked;
  if (typeof id !== 'string' || id === '') throw new TypeError('A record or its ID is needed here');
  return id as Id<'record'>;
}

function askOf({ table, fields, viewId }: Source, given: unknown, allowed: readonly string[]): Ask {
  if (given !== undefined && given !== null && !isObject(given)) throw new TypeError('The options need to be an object, like { fields: ["Name"] }');
  const options = isObject(given) ? given : {};
  for (const name of Object.keys(options)) {
    if (!allowed.includes(name)) throw new TypeError(`There is no option "${known(name)}" for reading records. Filter with JavaScript after reading: query.records.filter(…)`);
  }
  // Not `field.id`: the script can put anything over it.
  const idOf = (asked: unknown): Id<'field'> => Field.source(fields.get(asked, `The table "${table.name}" has no field`)).id;
  const recordIds = listIn(options, 'recordIds')?.map(recordIdOf);
  if (recordIds && recordIds.length > most.recordIds) throw new RangeError(`"recordIds" takes at most ${most.recordIds} at once, these are ${recordIds.length}`);
  const sorts = listIn(options, 'sorts')?.map((sort) => {
    if (!isObject(sort) || (sort['direction'] !== undefined && sort['direction'] !== 'asc' && sort['direction'] !== 'desc')) {
      throw new TypeError('"sorts" needs entries like { field: "Name", direction: "asc" }, and the direction is "asc" or "desc"');
    }
    return { fieldId: idOf(sort['field']), direction: sort['direction'] === 'desc' ? 'desc' as const : 'asc' as const };
  });
  return {
    tableId: table.id, ...(viewId ? { viewId } : {}), fieldIds: [...new Set(listIn(options, 'fields')?.map(idOf) ?? table.fields.map((field) => field.id))],
    ...(recordIds ? { recordIds } : {}), ...(sorts && sorts.length > 0 ? { sorts } : {}),
  };
}
const questionOf = ({ table, fields }: Source, { fieldIds }: Ask) => ({ tableName: table.name, fields, selected: new Set<string>(fieldIds) });

export async function selectRecords(source: Source, options: unknown): Promise<QueryResult> {
  const asked = askOf(source, options, KNOWN_OPTIONS);
  return new QueryResult(await askRecords(asked), questionOf(source, asked));
}
/** null when the record isn't there, or not in the view. */
export async function selectRecord(source: Source, recordId: unknown, options: unknown): Promise<Record | null> {
  const asked: Ask = { ...askOf(source, options, ['fields', 'recordColorMode']), recordIds: [recordIdOf(recordId)] };
  const [found] = await askRecords(asked);
  return found ? new Record(found, questionOf(source, asked)) : null;
}
