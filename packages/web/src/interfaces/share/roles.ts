import { t } from '@sharetable/shared';
import type { InterfaceSummary, RoleSummary } from '@sharetable/shared';

export const hasPublished = ({ pages }: Pick<InterfaceSummary, 'pages'>): boolean => pages.some(({ building }) => building?.isPublished !== false);
/** What a role is good for on an interface. What a page allows is always needed as well. */
export function roleWords(role: RoleSummary | undefined): string {
  const has = (permission: RoleSummary['permissions'][number]): boolean => role?.permissions.includes(permission) ?? false;
  if (!has('record.read')) return t('With this role they can\'t open it.');
  const changes = has('record.create') || has('record.update') || has('record.delete');
  const first = changes ? t('They can read the pages and change what a page allows.') : has('comment.create') ? t('They can read the pages, and comment where a page allows it.')
    : t('They can only read the pages.');
  return has('interface.edit') ? `${first} ${t('To build pages somebody also needs a role on the base.')}` : first;
}
