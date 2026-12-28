import { t } from '@sharetable/shared';
import type { BaseDescription, PageConfig, TableDescription } from '@sharetable/shared';
import { firstChoices, missingFor } from '../../../structure/viewConfigs.ts';
import type { ListConfig } from '../../../table/viewConfig.ts';

type ListPage = Extract<PageConfig, { type: 'list' }>;
export type Layout = ListPage['layout'];
export const LAYOUTS: readonly (readonly [Layout['as'], string])[] = [['grid', t('Table|how records look')], ['kanban', t('Board')], ['calendar', t('Calendar')], ['gallery', t('Gallery')]];

/** Another layout with the first fields that fit. A text: why this table can't have it. */
export function layoutLike(as: Layout['as'], table: TableDescription, base: BaseDescription): Layout | string {
  const choices = firstChoices(table, base);
  const missing = missingFor(as, choices);
  if (missing !== null) return missing;
  switch (as) {
    case 'grid': return { as, group: [], rowHeight: 'short' };
    case 'gallery': return { as, coverFieldId: choices.cover };
    case 'kanban': return choices.stack ? { as, stackFieldId: choices.stack, coverFieldId: null } : '';
    case 'calendar': return choices.start ? { as, startFieldId: choices.start, endFieldId: choices.end } : '';
  }
}
/** The same as the settings of a view, for the panels that views have. */
export function asViewConfig(layout: Layout): ListConfig {
  const common = { filter: null, sort: [], fields: [], color: null, mayReveal: false };
  const { as, ...rest } = layout;
  return { type: as, ...common, ...rest } as ListConfig;
}
