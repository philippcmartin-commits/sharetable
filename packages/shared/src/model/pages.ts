import { z } from 'zod';
import { timeZoneSchema } from './dates.ts';
import { idSchema } from './ids.ts';
import type { Id } from './ids.ts';
import { extensionShape, extensionUseProblems } from './extensionPlaces.ts';
import { fieldsInFilter } from './filters.ts';
import { fieldsInForm, formProblem, formShape } from './forms.ts';
import { decidesNothing, pageSourceSchema, sourceProblems } from './pageSources.ts';
import type { PageSource } from './pageSources.ts';
import { colorRuleSchema, fieldsInColor } from './views.ts';
import { refusal } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

const fieldId = idSchema('field');
/** Does one thing with the record that is open or the row it stands in. */
const pageButtonSchema = z.strictObject({
  id: z.string().min(1).max(40), label: z.string().min(1).max(60),
  /** Its trigger is a button. */ automationId: idSchema('automation').optional(),
  /** Worked out for each record, like a button field. Its fields are in the list of the page. */ address: z.strictObject({ formula: z.string().max(20_000), timeZone: timeZoneSchema }).optional(),
  /** Of the same interface. */ pageId: idSchema('page').optional(),
}).refine(({ automationId, address, pageId }) => [automationId, address, pageId].filter(Boolean).length === 1, phrase('A button starts an automation, opens an address or opens a page, and only one of these'));
const buttons = z.array(pageButtonSchema).max(20);

/** How a list looks. */
const layoutSchema = z.discriminatedUnion('as', [
  z.strictObject({ as: z.literal('grid'), group: z.array(z.strictObject({ fieldId, direction: z.enum(['asc', 'desc']) })).max(3), rowHeight: z.enum(['short', 'medium', 'tall', 'extraTall']) }),
  z.strictObject({ as: z.literal('kanban'), stackFieldId: fieldId, coverFieldId: fieldId.nullable() }),
  z.strictObject({ as: z.literal('calendar'), startFieldId: fieldId, endFieldId: fieldId.nullable() }),
  z.strictObject({ as: z.literal('gallery'), coverFieldId: fieldId.nullable() }),
]);
const looks = { layout: layoutSchema, color: colorRuleSchema.nullable().default(null) };

const measure = z.strictObject({ how: z.enum(['count', 'sum', 'average', 'min', 'max']), fieldId: fieldId.nullable() })
  .refine(({ how, fieldId: of }) => (how === 'count') === (of === null), phrase('Counting needs no field, everything else needs one'));
/** Its place in the list is `Door.item`. The dashboard has 12 columns; on a phone everything stands below each other. */
const place = { title: z.string().max(120), width: z.int().min(2).max(12), height: z.enum(['low', 'medium', 'high']) };
const dashboardItemSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('number'), ...place, source: pageSourceSchema, measure }),
  z.strictObject({
    kind: z.literal('chart'), ...place, source: pageSourceSchema, measure, shape: z.enum(['bar', 'stackedBar', 'line', 'area', 'pie', 'donut']),
    groupBy: fieldId, splitBy: fieldId.nullable(), /** Dates are put together by this, in the time zone that the field shows. null: the groups are no dates. */ interval: z.enum(['day', 'week', 'month', 'quarter', 'year']).nullable(),
    /** `group`: in the order of the options, of time or of the alphabet. */ order: z.enum(['group', 'largest']).default('group'),
  }).refine(({ shape, splitBy }) => splitBy === null || (shape !== 'pie' && shape !== 'donut'), phrase('A pie has one ring, so it cannot be split')),
  z.strictObject({ kind: z.literal('list'), ...place, source: pageSourceSchema, ...looks }),
  z.strictObject({ kind: z.literal('text'), ...place, text: z.string().max(20_000) }),
]);

/** Above every page: what it is for. */
const about = { description: z.string().max(5000).default('') };
const pageShape = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), ...about, source: pageSourceSchema, ...looks, /** In the fields that are shown. */ search: z.boolean().default(true), userFilters: z.array(fieldId).max(20), buttons }),
  z.strictObject({ type: z.literal('dashboard'), ...about, items: z.array(dashboardItemSchema).max(40) }),
  z.strictObject({ type: z.literal('record'), ...about, source: pageSourceSchema, buttons }),
  z.strictObject({ type: z.literal('form'), ...about, tableId: idSchema('table'), ...formShape }),
  z.strictObject({ type: z.literal('overview'), ...about, text: z.string().max(20_000), pageIds: z.array(idSchema('page')).max(60) }),
  z.strictObject({ type: z.literal('extension'), ...about, ...extensionShape }),
]);
type Looks = { layout: z.infer<typeof layoutSchema>; color: z.infer<typeof colorRuleSchema> | null };

/** A cover, a stack or a date that is not shown would show it all the same. */
function seenInLayout(layout: Looks['layout']): (Id<'field'> | null)[] {
  switch (layout.as) {
    case 'grid': return layout.group.map((level) => level.fieldId);
    case 'kanban': return [layout.stackFieldId, layout.coverFieldId];
    case 'calendar': return [layout.startFieldId, layout.endFieldId];
    case 'gallery': return [layout.coverFieldId];
  }
}

export const pageConfigSchema = pageShape.superRefine((page, ctx) => {
  const say = (problem: Said): void => { ctx.addIssue({ code: 'custom', ...refusal(problem) }); };
  const need = (...asked: Parameters<typeof sourceProblems>): void => { for (const problem of sourceProblems(...asked)) say(problem); };
  if (page.type === 'record') need(page.source, []);
  // Trying out values in a filter would reveal a field that is not shown.
  if (page.type === 'list') need(page.source, fieldsInColor(page.color), [...seenInLayout(page.layout), ...page.userFilters]);
  if (page.type === 'form') { const problem = formProblem(page.fields); if (problem) say(problem); }
  if (page.type === 'extension') for (const problem of extensionUseProblems(page)) say(problem);
  if (page.type !== 'dashboard') return;
  for (const item of page.items) {
    if (item.kind === 'number' || item.kind === 'chart') for (const problem of decidesNothing(item.source)) say(problem);
    if (item.kind === 'number') need(item.source, [item.measure.fieldId]);
    if (item.kind === 'chart') need(item.source, [item.measure.fieldId, item.groupBy, item.splitBy]);
    if (item.kind === 'list') need(item.source, fieldsInColor(item.color), seenInLayout(item.layout));
  }
});
export type PageConfig = z.infer<typeof pageConfigSchema>;
export type DashboardItem = z.infer<typeof dashboardItemSchema>;

/** The parts of a page that draw on records, each with its place on a dashboard or among the tables of an extension. Forms only take records in. */
export function sourcesIn(page: PageConfig): { item: number | null; source: PageSource }[] {
  if (page.type === 'extension') return page.sources.map(({ source }, item) => ({ item, source }));
  if (page.type === 'list' || page.type === 'record') return [{ item: null, source: page.source }];
  return page.type === 'dashboard' ? page.items.flatMap((one, item) => (one.kind === 'text' ? [] : [{ item, source: one.source }])) : [];
}
/** Per table, every field a page reads. Whoever saves the page must be able to read all of them. */
export function fieldsInPage(page: PageConfig): { tableId: Id<'table'>; fields: Set<Id<'field'>>; linked: Map<Id<'field'>, Set<Id<'field'>>> }[] {
  if (page.type === 'form') { const used = fieldsInForm(page.fields); return [{ tableId: page.tableId, fields: used.own, linked: used.linked }]; }
  return sourcesIn(page).map(({ source }) => ({
    tableId: source.tableId,
    fields: new Set(source.fields.map((field) => field.fieldId)),
    linked: new Map(source.fields.flatMap((field) => (field.linkChoices ? [[field.fieldId, fieldsInFilter(field.linkChoices)] as const] : []))),
  }));
}
