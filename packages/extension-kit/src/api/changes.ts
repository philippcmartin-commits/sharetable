import { useMemo } from 'react';
import { FRAME_LIMITS } from '@sharetable/shared';
import { ask, say } from '../frame/port.ts';
import { fieldNamed, tableNamed } from './around.ts';

type Values = Record<string, unknown>;
const partsOf = <T>(list: readonly T[]): T[][] => Array.from({ length: Math.ceil(list.length / FRAME_LIMITS.changed) }, (_, index) => list.slice(index * FRAME_LIMITS.changed, (index + 1) * FRAME_LIMITS.changed));
/** undefined is no JSON: a value that isn't given stays as it is. */
function given(table: string, values: Values): Values {
  const kept = Object.entries(values).filter(([, value]) => value !== undefined);
  for (const [handle] of kept) fieldNamed(table, handle);
  return Object.fromEntries(kept);
}
/** One after the other, so that after a failure it is clear what was done: everything before it. */
async function inParts<T>(list: readonly T[], send: (part: T[]) => Promise<string[]>): Promise<string[]> {
  const ids: string[] = [];
  for (const part of partsOf(list)) ids.push(...await send(part));
  return ids;
}

interface Create { (values: Values): Promise<string>; (values: readonly Values[]): Promise<string[]> }
export function useCreate(table: string): Create {
  return useMemo(() => {
    tableNamed(table);
    return (async (values: Values | readonly Values[]) => {
      const list = (Array.isArray(values) ? values : [values]) as Values[];
      const ids = await inParts(list.map((one) => given(table, one)), (records) => ask({ kind: 'create', table, records }));
      return Array.isArray(values) ? ids : ids[0] ?? '';
    }) as Create;
  }, [table]);
}
interface Update { (id: string, values: Values): Promise<void>; (records: readonly { id: string; fields: Values }[]): Promise<void> }
export function useUpdate(table: string): Update {
  return useMemo(() => {
    tableNamed(table);
    return async (first: string | readonly { id: string; fields: Values }[], values: Values = {}) => {
      const list = typeof first === 'string' ? [{ id: first, fields: values }] : first;
      await inParts(list.map(({ id, fields }) => ({ id, fields: given(table, fields) })), (records) => ask({ kind: 'update', table, records }));
    };
  }, [table]);
}
export function useDelete(table: string): (ids: string | readonly string[]) => Promise<void> {
  return useMemo(() => {
    tableNamed(table);
    return async (ids) => { await inParts(typeof ids === 'string' ? [ids] : ids, (part) => ask({ kind: 'delete', table, ids: part })); };
  }, [table]);
}
/** Opens a record in the app, with everything the person may see of it. */
export function openRecord(table: string, id: string): void { tableNamed(table); say({ kind: 'open', table, record: id }); }
