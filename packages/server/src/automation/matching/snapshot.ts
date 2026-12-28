import type { Id, ReadCell, TriggerData } from '@sharetable/shared';
import { actingUser, commentAt } from '../../data/automations/eventDetails.ts';
import type { WaitingEvent } from '../../data/automations/waiting.ts';
import { readCell } from '../../data/cells/read.ts';
import type { Reading } from '../../data/memory/stage.ts';
import { fileUrl } from '../../data/query/answer.ts';
import type { Moment } from './moments.ts';

/** What a run gets of the record that started it, as the record was at that moment. `event`: null if only the time went on. */
export function snapshotOf(stage: Reading, address: string, moment: Moment, event: Pick<WaitingEvent, 'kind' | 'at' | 'subject' | 'cause'> | null): TriggerData {
  const { schema, db } = stage;
  const context = { ...stage.context, linkName: moment.linkName };
  const cells: Record<Id<'field'>, ReadCell> = {};
  for (const field of schema.tables.get(moment.tableId)?.fields ?? []) cells[field.id] = readCell(field, moment.cell(field), context, (id) => fileUrl(schema.id, moment, field, id));
  const comment = event && commentAt(db, event);
  const emoji = event?.kind === 'reactionAdded' ? event.subject?.emoji : undefined;
  return {
    id: moment.id, url: `${address}/${schema.id}/${moment.tableId}/${moment.id}`, cells, actingUser: actingUser(db, event?.cause.userId ?? null),
    ...(comment ? { comment } : {}), ...(emoji === undefined ? {} : { reaction: { emoji } }),
  };
}
