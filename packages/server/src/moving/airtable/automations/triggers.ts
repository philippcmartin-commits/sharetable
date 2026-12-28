import { phrase } from '@sharetable/shared';
import type { DraftTrigger, Id } from '@sharetable/shared';
import type { PlannedTable } from '../plan.ts';
import { idFor } from '../ids.ts';
import { at, listAt, textAt } from '../loose.ts';
import { filterOf } from './conditions.ts';
import { NoCounterpart, tried, WHOLE_TRIGGER } from './names.ts';
import type { Names, Notes } from './names.ts';
import { scheduleOf } from './schedule.ts';
import { fixedIn, idIn } from './values.ts';

/** What starts an automation. What can't be read stays open, so that it has to be chosen before anything can run. */
export function triggerOf(there: unknown, names: Names, notes: Notes, now: string): DraftTrigger {
  const [type, inputs] = [textAt(there, 'type') ?? '', at(there, 'inputs')];
  const table = names.table(idIn(inputs, 'tableId', 'table'));
  names.know('trigger', { gives: 'record', table, step: 'trigger' });
  const tableId = (): Id<'table'> | null => tried(notes, phrase('table|setting'), inputs, () => table?.id ?? lost(phrase('The table isn’t there'))) ?? null;
  const viewId = (): Id<'view'> => names.view(idIn(inputs, 'viewId', 'view')) ?? lost(phrase('The view isn’t there'));
  const scope = { scope: 'all' } as const;
  switch (type) {
    case 'recordCreated': return { type, tableId: tableId() };
    case 'recordUpdated': return {
      type, tableId: tableId(), viewId: idIn(inputs, 'viewId', 'view') === undefined ? null : tried(notes, phrase('view|setting'), inputs, viewId),
      fieldIds: tried(notes, phrase('fields|setting'), inputs, () => watchedIn(inputs, table, names)),
    };
    case 'recordMatchesConditions': return {
      type: 'recordMatches', tableId: tableId(), filter: tried(notes, phrase('conditions|setting'), inputs, () => filterOf(firstOf(inputs, 'filter', 'filters', 'conditions', 'condition'), names)),
    };
    case 'recordEntersView': return { type, tableId: tableId(), viewId: tried(notes, phrase('view|setting'), inputs, viewId) };
    case 'cellValueChanged': {
      const side = (setting: string, ...keys: string[]) => (firstOf(inputs, ...keys) === undefined ? null : tried(notes, setting, inputs, () => filterOf(firstOf(inputs, ...keys), names)));
      const fieldId = tried(notes, phrase('field|setting'), inputs, () => names.field(idIn(inputs, 'fieldId', 'columnId'))?.field.id ?? lost(phrase('The field isn’t there')));
      return { type: 'cellChanged', tableId: tableId(), fieldId, from: side(phrase('from|setting'), 'from', 'fromConditions'), to: side(phrase('to|setting'), 'to', 'toConditions') };
    }
    case 'cron':
      names.know('trigger', { gives: 'values', step: 'trigger' });
      return { type: 'schedule', schedule: tried(notes, phrase('time|setting'), inputs, () => scheduleOf(inputs, { timeZone: names.timeZone, now })), missed: 'skip' };
    case 'rowCommentCreated': return { type: 'commentCreated', tableId: tableId(), ...scope };
    case 'rowCommentReacted': return { type: 'reactionAdded', tableId: tableId(), ...scope, emoji: null };
    case 'formSubmitted': notes.push({ setting: phrase('form|setting'), why: phrase('Forms don’t come along. Build the form again and choose it'), original: inputs }); return { type, tableId: tableId(), formId: null };
    default:
      names.know('trigger', { gives: 'nothing' });
      notes.push({ setting: WHOLE_TRIGGER, why: phrase('Nothing here starts an automation in the way of “{type}”', { type: type.slice(0, 60) || phrase('unknown', {}) }), original: there });
      return { type: null };
  }
}
const lost = (why: string): never => { throw new NoCounterpart(why); };
export const firstOf = (inputs: unknown, ...keys: readonly string[]): unknown => keys.map((key) => at(inputs, key)).find((one) => one !== undefined && one !== null);

function watchedIn(inputs: unknown, table: PlannedTable | null, names: Names): 'all' | Id<'field'>[] {
  const there = fixedIn(firstOf(inputs, 'fieldIds', 'watchedFieldIds', 'columnIds', 'fields'));
  if (there === undefined || there === null || there === 'all') return 'all';
  const ids = Array.isArray(there) ? there : listAt(there, 'fieldIds');
  if (ids.length === 0) return 'all';
  const found = ids.map((id) => names.field(id) && table ? idFor('field', String(id)) : null);
  // Without one of them it would run less often than people expect.
  return found.every((id) => id !== null) ? found : lost(phrase('The field isn’t there'));
}
