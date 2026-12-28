import { t } from '@sharetable/shared';
import type { AccessNews } from '@sharetable/shared';
import { nameOfRole } from '../access/principals.ts';
import { PERMISSION_TEXTS } from '../admin/permissionTexts.ts';
import { basePlace, interfacePlace } from '../state/place.ts';
import type { Place } from '../state/place.ts';

/** What this person got. The place stands below it. */
export function accessText({ by, role, permission }: Pick<AccessNews, 'by' | 'role' | 'permission'>): string {
  if (role) return by ? t('{name} gave you the role "{role}".', { name: by.name, role: nameOfRole(role) }) : t('You have been given the role "{role}".', { role: nameOfRole(role) });
  const right = permission ? PERMISSION_TEXTS[permission].label : '';
  return by ? t('{name} gave you the right "{right}".', { name: by.name, right }) : t('You have been given the right "{right}".', { right });
}
export function whereOf({ scope, name, baseName }: Pick<AccessNews, 'scope' | 'name' | 'baseName'>): string {
  switch (scope.level) {
    case 'workspace': return t('Workspace: {name}', { name });
    case 'base': return t('Base: {name}', { name });
    case 'table': return t('Table: {name}', { name: baseName === null ? name : `${baseName} / ${name}` }); // no text
    case 'interface': return t('Interface: {name}', { name });
  }
}
export function placeOf({ scope, baseId }: Pick<AccessNews, 'scope' | 'baseId'>): Place {
  if (baseId === null) return { page: 'home' };
  if (scope.level === 'interface') return interfacePlace(baseId, { interfaceId: scope.id });
  return basePlace(baseId, scope.level === 'table' ? { tableId: scope.id } : {});
}
/** null: all of them. */
export const withAccessRead = (access: readonly AccessNews[], id: string | null): AccessNews[] => access.map((one) => (id === null || one.id === id ? { ...one, unread: false } : one));
