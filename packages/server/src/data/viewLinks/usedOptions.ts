import type { Field, Id, PageView } from '@sharetable/shared';
import { itemsOf, shownField } from '../cells/context.ts';
import type { PageRequest } from '../pages/building.ts';
import { Eyes } from '../query/eyes.ts';
import { questionTurns } from '../query/turns.ts';

const hasOptions = (field: Field | undefined): boolean => field?.type === 'singleSelect' || field?.type === 'multiSelect';

/** Options that records on the page have. A choice that no record here has can be the name of another client. */
export async function usedOptions({ store, gateAt }: PageRequest, page: PageView): Promise<Map<number | null, Map<Id<'field'>, Set<string>>>> {
  const found = new Map<number | null, Map<Id<'field'>, Set<string>>>();
  for (const { item, table: { id: tableId, fields } } of page.parts) {
    if (!fields.some((field) => hasOptions(field) || hasOptions(field.shows))) continue;
    await store.memory.ready(tableId);
    const gate = gateAt({ via: 'page', pageId: page.id, draft: false, ...(item === null ? {} : { item }) });
    const { stage, release } = store.look(tableId);
    try {
      const eyes = new Eyes(stage, gate);
      const chosen = fields.flatMap(({ id }) => { const field = stage.schema.fields.get(id); return field && hasOptions(shownField(field, stage.context) ?? field) ? [{ field, used: new Set<string>() }] : []; });
      const turns = questionTurns(gate.actor);
      for (const record of [...stage.records(tableId)]) {
        if (eyes.row(record)) for (const { field, used } of chosen) for (const id of itemsOf(field, eyes.see(record, field))) used.add(String(id));
        if (turns.due()) await turns.next();
      }
      found.set(item, new Map(chosen.map(({ field, used }) => [field.id, used])));
    } finally { release(); }
  }
  return found;
}
