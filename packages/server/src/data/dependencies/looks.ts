import { hasRecords, isId } from '@toastable/shared';
import type { ExtensionRole, ExtensionUse, FormConfig, FormRole, LookRole, PageConfig, PageRole, PageSource, ViewConfig } from '@toastable/shared';
import { Roles } from './roles.ts';

type ViewRole = LookRole | FormRole;
/** For the settings of a view. A column that is merely shown is no use: every new field is one, in every view. */
export function rolesInView(config: ViewConfig): Roles<ViewRole> {
  const roles = new Roles<ViewRole>();
  if (config.type === 'form') return inForm(roles, config);
  roles.filter('condition', config.filter).add('sort', ...config.sort.map(({ fieldId }) => fieldId));
  for (const { showIf } of config.fields) roles.filter('showing', showIf);
  inColor(roles, config.color);
  if (config.type === 'grid' || config.type === 'timeline') roles.add('group', ...config.group.map(({ fieldId }) => fieldId));
  if (config.type === 'kanban') roles.add('stack', config.stackFieldId);
  if (config.type === 'kanban' || config.type === 'gallery') roles.add('cover', config.coverFieldId);
  if (config.type === 'calendar' || config.type === 'timeline') roles.add('start', config.startFieldId).add('end', config.endFieldId);
  return roles;
}
function inForm<R extends string>(roles: Roles<R | FormRole>, { fields }: Pick<FormConfig, 'fields'>): Roles<R | FormRole> {
  for (const { fieldId, asked, showIf, linkChoices, linkShows } of fields) {
    roles.add(asked ? 'question' : 'filledIn', fieldId).filter('questionCondition', showIf).filter('choices', linkChoices).add('choices', ...(linkShows ? [linkShows] : []));
  }
  return roles;
}
function inColor(roles: Roles<PageRole> | Roles<ViewRole>, color: Extract<ViewConfig, { type: 'grid' }>['color']): void {
  if (color?.by === 'option') roles.add('color', color.fieldId);
  if (color?.by === 'conditions') for (const { filter } of color.rules) roles.filter('color', filter);
}

export function rolesInPage(page: PageConfig): Roles<PageRole> {
  const roles = new Roles<PageRole>();
  switch (page.type) {
    case 'overview': break;
    case 'form': inForm(roles, page); break;
    case 'record': inSource(roles, page.source); inButtons(roles, page.buttons); break;
    case 'list': inSource(roles, page.source); inLooks(roles, page); inButtons(roles, page.buttons); roles.add('userFilter', ...page.userFilters); break;
    case 'extension': for (const { source, fields } of page.sources) { inSource(roles, source); roles.add('extension', ...Object.values(fields).flat()); } break;
    case 'dashboard':
      for (const item of page.items) {
        if (!hasRecords(item)) continue;
        inSource(roles, item.source);
        if (item.kind === 'list') inLooks(roles, item); else roles.add('measure', item.measure.fieldId);
        if (item.kind === 'chart') roles.add('chartGroup', item.groupBy).add('chartSplit', item.splitBy);
      }
  }
  return roles.drop('unseen', () => true).drop('shown', (others) => others.has('extension'));
}
function inSource(roles: Roles<PageRole>, { filter, sort, fields }: PageSource): void {
  roles.filter('condition', filter).add('sort', ...sort.map(({ fieldId }) => fieldId));
  for (const { fieldId, shown, linkChoices, showIf } of fields) roles.add(shown ? 'shown' : 'unseen', fieldId).filter('choices', linkChoices).filter('showing', showIf);
}
function inButtons(roles: Roles<PageRole>, buttons: Extract<PageConfig, { type: 'list' }>['buttons']): void {
  for (const { address, set = [], showIf } of buttons) roles.filter('showing', showIf).add('button', ...set.map(({ fieldId }) => fieldId), ...(address?.formula.match(/fld\w+/g) ?? []).flatMap((id) => (isId('field', id) ? [id] : [])));
}
function inLooks(roles: Roles<PageRole>, { layout, color }: Pick<Extract<PageConfig, { type: 'list' }>, 'layout' | 'color'>): void {
  inColor(roles, color);
  if (layout.as === 'grid') roles.add('group', ...layout.group.map(({ fieldId }) => fieldId));
  if (layout.as === 'kanban') roles.add('stack', layout.stackFieldId);
  if (layout.as === 'kanban' || layout.as === 'gallery') roles.add('cover', layout.coverFieldId);
  if (layout.as === 'calendar') roles.add('start', layout.startFieldId).add('end', layout.endFieldId);
}

export function rolesInExtension({ sources }: Pick<ExtensionUse, 'sources'>): Roles<ExtensionRole> {
  const roles = new Roles<ExtensionRole>();
  for (const { source, fields } of sources) {
    roles.add('field', ...Object.values(fields).flat()).filter('condition', source.filter).add('sort', ...source.sort.map(({ fieldId }) => fieldId));
    // Conditions for showing are refused on saving. If one is there all the same, it is named.
    for (const { linkChoices, showIf } of source.fields) roles.filter('condition', linkChoices).filter('condition', showIf);
    // It is in the list, even if nothing says yet what for.
    roles.add('field', ...source.fields.map(({ fieldId }) => fieldId).filter((id) => roles.of(id).length === 0));
  }
  return roles;
}
