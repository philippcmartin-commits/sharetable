import type { DependencyItem, DependencySide, FieldDependencies, Id } from '@sharetable/shared';

type FieldId = Id<'field'>;
type Must = (who: string, method: string, path: string, body?: unknown) => Promise<any>;
export const asked = (must: Must, baseId: string) => (fieldId: string, who = 'ada'): Promise<FieldDependencies> => must(who, 'GET', `/bases/${baseId}/fields/${fieldId}/dependencies`);

const nameOf = (item: DependencyItem): string => (item.kind === 'sync' ? `${item.side} ${item.field?.name ?? null} in ${item.other?.tableName ?? null}` : item.kind === 'rule' ? `${item.who.type} ${item.whoName}` : item.name);
const saysOf = (item: DependencyItem): string => {
  switch (item.kind) {
    case 'table': return '';
    case 'automation': return `${item.versions}: ${item.spots.map(({ number, role, versions }) => `${number || 'trigger'} ${role}${versions === item.versions ? '' : ` ${versions}`}`).join(', ')}`;
    case 'page': return `${item.versions}: ${item.roles.join(', ')}`;
    case 'rule': return item.access ?? 'records';
    default: return item.roles.join(', ');
  }
};
/** Every line of one half as text: what it is, its name, and what it does. */
export const lines = ({ groups }: DependencySide): string[] => groups.flatMap(({ items }) => items.map((item) => `${item.kind} ${nameOf(item)}: ${saysOf(item)}`));
export const fieldsIn = ({ groups }: DependencySide) => groups.flatMap((group) => (group.kind === 'field' ? group.items : []));
export const grid = (more: object = {}) => ({ type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short', ...more });
export const question = (fieldId: FieldId, more: object = {}) => ({ fieldId, required: false, showIf: null, linkChoices: null, ...more });
export const form = (...fields: object[]) => ({ type: 'form', title: 'Form', intro: '', thanks: '', fields });
