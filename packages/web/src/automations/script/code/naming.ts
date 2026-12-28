import { destinationOf } from './destination.ts';
import type { Destination } from './destination.ts';
import { keyOf } from './nodes.ts';
import type { Node } from './nodes.ts';
import type { Reading } from './Reading.ts';
import type { Table } from './world.ts';

/** What a text names. `table`: whose field or view it is, null where that isn't clear. */
export type Naming = { of: 'table' | 'secret' | 'output' } | { of: 'view'; table: Table | null } | { of: 'field'; table: Table | null; /** The script writes to it. */ writes: boolean };

const FIELD = (destination: Destination, writes = false): Naming => ({ of: 'field', table: destination.table, writes });
const READS = /^(Table|View)\./;
/** "function argument path" of every text that is a name. */
function namedBy(destination: Destination): Naming | null {
  const { owner, member, index, path } = destination;
  const place = `${owner}.${member.name} ${[index, ...path].join(' ')}`;
  if (READS.test(place)) {
    const read = place.replace(READS, '');
    if (read === 'selectRecordsAsync 0 fields []' || read === 'selectRecordAsync 1 fields []' || read === 'selectRecordsAsync 0 sorts [] field') return FIELD(destination);
  }
  switch (place) {
    case 'Base.getTable 0': return { of: 'table' };
    case 'Table.getView 0': return { of: 'view', table: destination.table };
    case 'Table.getField 0': case 'Record.getCellValue 0': case 'Record.getCellValueAsString 0': return FIELD(destination);
    case 'Table.createRecordAsync 0 {}': case 'Table.updateRecordAsync 1 {}':
    case 'Table.createRecordsAsync 0 [] fields {}': case 'Table.updateRecordsAsync 0 [] fields {}': return FIELD(destination, true);
    case 'Input.secret 0': return { of: 'secret' };
    case 'Output.set 0': return { of: 'output' };
    default: return null;
  }
}
/** What the text in this place names: an argument, an entry of a list, or a value in the options. null: just a text. */
export function namingAt(reading: Reading, node: Node, path: readonly string[] = []): Naming | null {
  const destination = destinationOf(reading, node, path);
  return destination && namedBy(destination);
}
/** What the names of the properties in this object are. `isGuess`: it is called "fields", but it isn't clear where it goes. */
export function namingOfKeys(reading: Reading, object: Node): { naming: Naming; isGuess: boolean } | null {
  const naming = namingAt(reading, object, ['{}']);
  if (naming) return { naming, isGuess: false };
  const isFields = object.parent?.name === 'Property' && keyOf(reading.code, object.parent) === 'fields';
  return isFields && destinationOf(reading, object, []) === null ? { naming: { of: 'field', table: null, writes: true }, isGuess: true } : null;
}
