import type { BaseDescription, DraftStep, DraftTrigger, Expression, Id, TableDescription } from '@sharetable/shared';
import { leavesOf, t, tCount } from '@sharetable/shared';
import { scheduleText } from '../settings/schedule/scheduleDraft.ts';
import { isPill, piecesOf } from '../values/pieces.ts';
import { pillName, pillText, recordName } from '../values/pillNames.ts';
import type { Scope } from '../values/scope.ts';

const tableIn = (base: BaseDescription, id: Id<'table'> | null | undefined): TableDescription | undefined => base.tables.find((table) => table.id === id);
const some = (names: readonly string[], most = 3): string => (names.length > most ? t('{names} and {number} more', { names: names.slice(0, most).join(', '), number: names.length - most }) : names.join(', '));
const conditions = (count: number): string => tCount(count, '{count} condition', '{count} conditions');
const linesOf = (code: string): string => { const count = code.split('\n').length; return code.trim() === '' ? t('no code yet') : tCount(count, '{count} line', '{count} lines'); };
/** The first line of it, with names for the values. */
const textOf = (value: Expression | null | undefined, scope: Scope): string => piecesOf(value).map((piece) => (isPill(piece) ? pillText(pillName(piece, scope)) : piece)).join('').trim().split('\n')[0] ?? '';
/** What the start is about, in one line. Empty: nothing is chosen yet. */
export function triggerSummary(trigger: DraftTrigger, base: BaseDescription): string {
  if (trigger.type === null) return '';
  if (trigger.type === 'schedule') return trigger.schedule ? scheduleText(trigger.schedule, base.timeZone) : '';
  const table = tableIn(base, trigger.tableId);
  if (!table) return trigger.tableId ? t('The table was deleted') : '';
  const viewId = 'viewId' in trigger ? trigger.viewId : 'formId' in trigger ? trigger.formId : null;
  const view = viewId && (table.views.find(({ id }) => id === viewId)?.name ?? t('a deleted view'));
  const more = trigger.type === 'recordMatches' && trigger.filter ? conditions(leavesOf(trigger.filter).length)
    : trigger.type === 'cellChanged' && trigger.fieldId ? table.fields.find(({ id }) => id === trigger.fieldId)?.name ?? t('a deleted field')
      : trigger.type === 'recordUpdated' && Array.isArray(trigger.fieldIds) ? some(trigger.fieldIds.map((id) => table.fields.find((field) => field.id === id)?.name ?? t('a deleted field'))) : null;
  return [t('in {table}', { table: table.name }), view, more].filter(Boolean).join(' · ');
}
/** What a step is about, in one line. */
export function stepSummary(step: DraftStep, base: BaseDescription, scope: Scope): string {
  const table = 'tableId' in step ? tableIn(base, step.tableId) : undefined;
  const place = 'tableId' in step && step.tableId ? table ? t('in {table}', { table: table.name }) : t('The table was deleted') : null;
  const said = (text: string | null | undefined): string => [place, text].filter(Boolean).join(' · ');
  switch (step.type) {
    case 'createRecord': case 'updateRecord': return said(some(Object.keys(step.fields ?? {}).map((id) => table?.fields.find((field) => field.id === id)?.name ?? t('a deleted field'))));
    case 'deleteRecord': return said(step.recordId && pillText(recordName(step.recordId, scope)));
    case 'findRecords': {
      if (!table) return said(null);
      const { by } = step;
      if (by?.kind === 'view') return said(by.viewId ? table.views.find(({ id }) => id === by.viewId)?.name ?? t('a deleted view') : null);
      const count = by ? leavesOf(by.filter).length : 0;
      return said(count === 0 ? t('every record') : conditions(count));
    }
    case 'sortList': return step.list ? pillText(pillName(step.list, scope)) : '';
    case 'repeat': return step.items ? pillText(pillName(step.items, scope)) : '';
    case 'conditional': return '';
    case 'runScript': return linesOf(step.code ?? '');
    case 'sendEmail': return textOf(step.to, scope);
    case 'notify': return textOf(step.text, scope);
  }
}
