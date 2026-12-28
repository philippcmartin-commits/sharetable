import type { DraftTrigger, TriggerType } from '@sharetable/shared';
import { newSchedule } from '../settings/schedule/scheduleDraft.ts';

/** Another way to start. The table stays if the new way has one too, because it is mostly the same. */
export function newTrigger(type: TriggerType, before: DraftTrigger, now: number, timeZone: string): DraftTrigger {
  if (type === before.type) return before;
  const table = 'tableId' in before && before.tableId ? { tableId: before.tableId } : {};
  switch (type) {
    case 'schedule': return { type, schedule: newSchedule('days', null, now, timeZone), missed: 'runOnceLate' };
    case 'recordUpdated': return { type, ...table, viewId: null, fieldIds: 'all' };
    case 'cellChanged': return { type, ...table, from: null, to: null };
    case 'commentCreated': return { type, ...table, scope: 'all' };
    case 'reactionAdded': return { type, ...table, scope: 'all', emoji: null };
    default: return { type, ...table };
  }
}
