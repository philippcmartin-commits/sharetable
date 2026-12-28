import { isObject } from '../messages.ts';

/**
 * A cell as an AI needs it: options as their names, lookups as their values, files without an address, because it can't open one.
 * People and linked records keep their IDs, since names are not unique.
 */
export function shortCell(cell: unknown): unknown {
  if (Array.isArray(cell)) return cell.map(shortCell);
  if (!isObject(cell)) return cell;
  if ('linkedRecordId' in cell) return shortCell(cell['value']);
  if ('color' in cell && 'name' in cell) return cell['name'];
  const { url: _, ...rest } = cell;
  return rest;
}
