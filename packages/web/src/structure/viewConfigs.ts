import { t } from '@sharetable/shared';
import type { BaseDescription, Id, TableDescription, ViewConfig } from '@sharetable/shared';
import { firstFields } from '../boards/cards/cardFields.ts';
import { coverFields, dateFields, stackFields } from '../boards/fits.ts';
import { newForm } from '../forms/build/questions.ts';

export type NewViewType = ViewConfig['type'];
/** The fields a view can't do without, or can use. null: none chosen. */
export interface ViewChoices { stack: Id<'field'> | null; start: Id<'field'> | null; end: Id<'field'> | null; cover: Id<'field'> | null }

type Base = Pick<BaseDescription, 'timeZone' | 'tables'>;
/** Fields on a new card, and in the line of a new bar. Everybody can show more of them later. */
const ON_CARDS = 5;
const ON_BARS = 2;

/** What is chosen when the dialog opens: the first fields that fit, and two different ones for start and end if there are two. */
export function firstChoices(table: Pick<TableDescription, 'fields'>, base: Base): ViewChoices {
  const [stacks, dates, covers] = [stackFields(table), dateFields(table, base), coverFields(table)];
  const typed = dates.filter(({ type }) => type === 'date' || type === 'dateTime');
  const [start, end] = typed.length > 0 ? typed : dates;
  return { stack: (stacks.find(({ type }) => type === 'singleSelect') ?? stacks[0])?.id ?? null, start: start?.id ?? null, end: end?.id ?? null, cover: covers[0]?.id ?? null };
}
/** Why a view of this type can't be made with these choices. null: it can. */
export function missingFor(type: NewViewType, { stack, start, end }: ViewChoices): string | null {
  if (type === 'kanban' && !stack) return t('A board needs a field for its stacks: a single choice, a person, or a link to one record. Add one to the table first.');
  if (type === 'calendar' && !start) return t('A calendar needs a field with a date. Add one to the table first.');
  if (type === 'timeline' && (!start || !end)) return t('A timeline needs a field with a date for the start and one for the end. Add them to the table first.');
  return null;
}
/** The settings of a new view. null: a choice is missing. */
export function newViewConfig(type: NewViewType, { stack, start, end, cover }: ViewChoices, table: Pick<TableDescription, 'fields' | 'primaryFieldId'>): ViewConfig | null {
  if (type === 'form') return { type, ...newForm(table) };
  const fields = { grid: () => [], kanban: () => firstFields(table, [], ON_CARDS, [stack, cover]), gallery: () => firstFields(table, [], ON_CARDS, [cover]),
    calendar: () => firstFields(table, [], ON_BARS, [start, end]), timeline: () => firstFields(table, [], ON_BARS, [start, end]) }[type]();
  const common = { filter: null, sort: [], fields, color: null, mayReveal: false };
  switch (type) {
    case 'grid': return { type, ...common, group: [], rowHeight: 'short' };
    case 'gallery': return { type, ...common, coverFieldId: cover };
    case 'kanban': return stack && { type, ...common, stackFieldId: stack, coverFieldId: cover };
    case 'calendar': return start && { type, ...common, startFieldId: start, endFieldId: end };
    case 'timeline': return start && end && { type, ...common, group: [], startFieldId: start, endFieldId: end };
  }
}
