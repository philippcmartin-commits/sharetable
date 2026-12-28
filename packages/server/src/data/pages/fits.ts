import { phrase, summariesOf } from '@sharetable/shared';
import type { DashboardItem, Field, FieldType, Id, PageConfig, PageProblem, Said, SummaryShape } from '@sharetable/shared';
import type { Unsaid } from '../../language/said.ts';
import { behaviourOf, shownField } from '../cells/context.ts';

/** `seen`: undefined for a field that is gone or out of reach for whoever it is about. `field`: every field there is, to find out what a lookup shows. */
export interface Look { seen(id: Id<'field'>): Field | undefined; field(id: Id<'field'>): Field | undefined }
type Layout = Extract<PageConfig, { type: 'list' }>['layout'];
type Color = Extract<PageConfig, { type: 'list' }>['color'];
type Chart = Extract<DashboardItem, { kind: 'chart' }>;
export type Measure = Chart['measure'];

const STACKS: readonly FieldType[] = ['singleSelect', 'singleUser', 'link'];
/** Nothing that could be the name of a group. */
const NO_GROUPS: readonly FieldType[] = ['attachment', 'button', 'longText'];
const isDate = (field: Field, look: Pick<Look, 'field'>): boolean => ['date', 'dateTime'].includes(behaviourOf(field, look));
function shapeOf(field: Field, look: Look): SummaryShape {
  const behaviour = behaviourOf(field, look);
  return behaviour === 'number' || behaviour === 'checkbox' ? behaviour : isDate(field, look) ? 'date' : 'other';
}
const makesGroups = (field: Field, look: Look): boolean => { const shown = shownField(field, look); return shown !== undefined && !NO_GROUPS.includes(shown.type); };

/** `path` begins inside the layout, with the name of what doesn't fit. */
export function layoutProblems(layout: Layout, look: Look): Unsaid<PageProblem>[] {
  const check = (name: string, id: Id<'field'> | null, fits: (field: Field) => boolean, message: Said): Unsaid<PageProblem>[] => {
    const field = id && look.seen(id);
    return id && (!field || !fits(field)) ? [{ path: [name], message }] : [];
  };
  const files = (field: Field): boolean => field.type === 'attachment';
  const date = (field: Field): boolean => isDate(field, look);
  switch (layout.as) {
    case 'grid': return layout.group.flatMap(({ fieldId }, index) => (look.seen(fieldId) ? [] : [{ path: ['group', index], message: phrase('A field for groups is missing') }]));
    case 'kanban': return [...check('stackFieldId', layout.stackFieldId, ({ type }) => STACKS.includes(type), phrase('This field cannot make stacks')),
      ...check('coverFieldId', layout.coverFieldId, files, phrase('The cover needs a field with files'))];
    case 'calendar': return [...check('startFieldId', layout.startFieldId, date, phrase('A date field is needed')), ...check('endFieldId', layout.endFieldId, date, phrase('A date field is needed'))];
    case 'gallery': return check('coverFieldId', layout.coverFieldId, files, phrase('The cover needs a field with files'));
  }
}
export const colorFits = (color: Color, look: Look): boolean => color?.by !== 'option' || look.seen(color.fieldId)?.type === 'singleSelect';

export function measureProblem({ how, fieldId }: Measure, look: Look): Unsaid<PageProblem> | null {
  if (fieldId === null) return null;
  const field = look.seen(fieldId);
  if (!field) return { path: ['measure', 'fieldId'], message: phrase('The field to measure is missing') };
  return how === 'count' || summariesOf(shapeOf(field, look)).includes(how) ? null : { path: ['measure', 'fieldId'], message: phrase('This field cannot be measured like that') };
}
export function chartProblems({ measure, groupBy, splitBy, interval }: Chart, look: Look): Unsaid<PageProblem>[] {
  const of = measure.fieldId && look.seen(measure.fieldId);
  // The axis of a chart has numbers.
  const measured = measureProblem(measure, look) ?? (of && isDate(of, look) ? { path: ['measure', 'fieldId'], message: phrase('A chart cannot measure dates') } : null);
  const groups = ([['groupBy', groupBy], ['splitBy', splitBy]] as const).flatMap(([name, id]) => {
    const field = id && look.seen(id);
    if (!id || (field && makesGroups(field, look))) return [];
    return [{ path: [name], message: field ? phrase('This field cannot make groups') : phrase('The field for the groups is missing') }];
  });
  const by = look.seen(groupBy);
  const time = by && isDate(by, look) !== (interval !== null) 
    ? [{ path: ['interval'], message: interval ? phrase('Only dates can be put together by day, week or month') : phrase('Choose whether the dates are put together by day, week or month') }] : [];
  return [...(measured ? [measured] : []), ...groups, ...time];
}
