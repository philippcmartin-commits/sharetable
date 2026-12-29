import type { Field, Id, SyncHow } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { BaseSchema, LinkField } from '../memory/schema.ts';
import { mayNarrow } from '../structure/convert.ts';
import { workingBeside } from './rows.ts';
import type { Sync, SyncField } from './rows.ts';
import { shapeOf } from './shapes.ts';
import type { Shape } from './shapes.ts';

/** The sync of the table that this link of the source leads to, if there is one beside. The one it leads to already comes first. */
export function targetOf(syncs: readonly Sync[], schema: BaseSchema, from: LinkField, to: Field | undefined): Sync | undefined {
  const all = syncs.filter((one) => one.source.tableId === from.options.tableId && schema.tables.has(one.copy.tableId));
  return all.find((one) => to?.type === 'link' && to.options.tableId === one.copy.tableId) ?? all[0];
}
const names = (schema: BaseSchema, field: Field): boolean => schema.tables.get(field.tableId)?.primaryFieldId === field.id;
const contentOf = ({ type, options }: Pick<Field, 'type' | 'options'> | Shape): string => JSON.stringify([type, options]);

/** What has to become of one field of the copy, because the source or a sync beside is different now. */
export type Change =
  | { do: 'release' } | /** The type or the options. `anew`: with all values. */ { do: 'write'; shape: Shape; anew: boolean }
  | /** Names become links, or links lead to another table. */ { do: 'link'; target: Sync } | /** Two links become the two ends of one. */ { do: 'pair'; other: Field; target: Sync } | { do: 'single'; single: boolean };

/** `syncs`: this one and those beside it that are on. */
export function changeOf(field: SyncField, source: BaseSchema, copy: BaseSchema, syncs: readonly Sync[]): Change | null {
  const [from, to] = [source.fields.get(field.sourceId), copy.fields.get(field.copyId)];
  if (!from) return { do: 'release' };
  // With its table in the trash, or with that of the other end. It is settled when it comes back.
  if (!to) return null;
  if (from.type === 'link') {
    const led = to.type === 'link' ? syncs.find((one) => one.copy.tableId === to.options.tableId) : undefined;
    // The sync it leads to rests. Both ends change together, so this one waits too.
    if (field.how === 'link' && to.type === 'link' && !led) return null;
    // The link of the source leads to another table than before.
    const isElsewhere = led !== undefined && led.source.tableId !== from.options.tableId;
    const target = targetOf(syncs, copy, from, to);
    if (target && !names(copy, to)) {
      if (field.how !== 'link' || to.type !== 'link' || isElsewhere) return { do: 'link', target };
      const other = to.options.reverseFieldId === null ? otherEnd(from, to, target, copy) : undefined;
      if (other) return { do: 'pair', other, target };
      return to.options.single === from.options.single ? null : { do: 'single', single: from.options.single };
    }
    if (field.how === 'link' && !isElsewhere) return null;
  }
  const shape = shapeOf(source, from, { mustName: names(copy, to), zone: field.zone });
  if (!shape) return { do: 'release' };
  if (field.how === shape.how && contentOf(shape) === contentOf(to)) return null;
  return { do: 'write', shape, anew: field.how !== shape.how || to.type !== shape.type || mayNarrow(to, { ...to, ...shape } as Field) };
}
function otherEnd(from: LinkField, to: Field, target: Sync, copy: BaseSchema): Field | undefined {
  const synced = target.fields.find((one) => one.sourceId === from.options.reverseFieldId);
  const other = synced && copy.fields.get(synced.copyId);
  if (!other || other.id === to.id || names(copy, other)) return undefined;
  // Two copies of one table: the other end leads to the first of them, or has its own already.
  return other.type === 'link' && (other.options.tableId !== to.tableId || other.options.reverseFieldId !== null) ? undefined : other;
}

export const needsSettling = (db: Database, sync: Sync, source: BaseSchema, copy: BaseSchema): boolean => {
  const syncs = workingBeside(db, sync);
  return sync.fields.some((field) => changeOf(field, source, copy, syncs) !== null);
};

/**
 * How each field goes along once everything is settled, by its slot. Its keeper needs the rights for that before anything is settled: names have to be seen in
 * full where a link didn't, and so has a result where a text was. One that is released is left out. `syncs`: this one and those beside it that are on by then.
 */
export function comingHows(sync: Sync, source: BaseSchema, copy: BaseSchema, syncs: readonly Sync[]): ReadonlyMap<number, SyncHow> {
  return new Map(sync.fields.flatMap((field) => {
    const change = changeOf(field, source, copy, syncs);
    if (change?.do === 'release') return [];
    return [[field.slot, change === null ? field.how : change.do === 'write' ? change.shape.how : 'link'] as const];
  }));
}
