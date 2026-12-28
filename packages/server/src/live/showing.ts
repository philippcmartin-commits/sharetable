import type { Field, Id } from '@sharetable/shared';
import type { Linking } from '../data/memory/stage.ts';
import { tablesBehind } from '../data/query/eyes.ts';
import type { Eyes } from '../data/query/eyes.ts';
import type { Changes } from './feed.ts';

type RecordId = Id<'record'>;

/**
 * Records that look different to this person although nothing was saved in them: a linked record came into sight, left it, or has
 * another name for them. Such a change has no event, because for everyone else nothing happened. Finds too many rather than too few,
 * so the caller compares. `columns`: the fields the person reads in the tables they watch.
 */
export function recordsShowing(stage: Linking, changes: Changes, eyes: { now: Eyes; before: Eyes }, columns: Iterable<Field>): Map<Id<'table'>, Set<RecordId>> {
  const tables = new Set<Id<'table'>>();
  const fields = new Set<Id<'field'>>();
  for (const field of columns) tablesBehind(stage.schema, field, tables, fields);
  const found = new Map<Id<'table'>, Set<RecordId>>();
  /** `shownIn`: only this field looks different. null: the record itself, wherever it is linked. */
  const work: { tableId: Id<'table'>; shownIn: Id<'field'> | null; ids: Iterable<RecordId> }[] = [];
  for (const tableId of tables) {
    const ids = [...changes.touched.get(tableId) ?? []].filter((id) => looksDifferent(eyes, tableId, id));
    if (ids.length > 0) work.push({ tableId, shownIn: null, ids });
  }
  if (work.length === 0) return found;

  const readBy = [...fields].flatMap((id) => stage.schema.fields.get(id) ?? []);
  const done = new Map<Id<'field'>, Set<RecordId>>();
  const spread = (field: Field, link: Field | undefined, ids: Iterable<RecordId>): void => {
    if (link?.type !== 'link') return;
    const known = done.get(field.id) ?? new Set();
    done.set(field.id, known);
    const fresh = [...stage.linking(link, ids)].filter((id) => !known.has(id));
    if (fresh.length === 0) return;
    const inTable = found.get(field.tableId) ?? new Set();
    found.set(field.tableId, inTable);
    for (const id of fresh) { known.add(id); inTable.add(id); }
    work.push({ tableId: field.tableId, shownIn: field.id, ids: fresh });
  };
  for (let next = work.pop(); next; next = work.pop()) {
    const { tableId, shownIn, ids } = next;
    const isName = shownIn === null || stage.schema.tables.get(tableId)?.primaryFieldId === shownIn;
    for (const field of readBy) {
      if (field.type === 'link' && field.options.tableId === tableId && isName) spread(field, field, ids);
      if (field.type !== 'lookup' || (shownIn !== null && field.options.targetFieldId !== shownIn)) continue;
      const link = stage.schema.fields.get(field.options.linkFieldId);
      if (link?.type === 'link' && link.options.tableId === tableId) spread(field, link, ids);
    }
  }
  return found;
}

/** Only for records that were there and still are. When one comes or goes, the cells with links to it change, and that is saved. */
function looksDifferent({ now, before }: { now: Eyes; before: Eyes }, tableId: Id<'table'>, id: RecordId): boolean {
  if (!now.stage.record(tableId, id) || !before.stage.record(tableId, id)) return false;
  return now.linked(tableId, id) !== before.linked(tableId, id) || now.context.linkName(id) !== before.context.linkName(id);
}
