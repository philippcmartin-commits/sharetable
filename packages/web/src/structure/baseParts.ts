import { t } from '@toastable/shared';
import type { BaseDescription } from '@toastable/shared';
import type { IconName } from '../parts/Icon.tsx';
import { may, mayOpenScriptsMenu, mayUseSnapshots } from './rights.ts';

type Part = 'automations' | 'access' | 'syncs' | 'api' | 'snapshots' | 'trash';
/** The pages of a base beside its tables, as far as this person may open them. */
export const baseParts = (base: BaseDescription): { part: Part; icon: IconName; label: string }[] => [
  ...(may(base, 'automation.edit') || mayOpenScriptsMenu(base) ? [{ part: 'automations', icon: 'bolt', label: t('Automations') } as const] : []),
  ...(base.permissions.includes('access.manage') ? [{ part: 'access', icon: 'shield', label: t('Access') } as const] : []),
  ...(may(base, 'access.manage') ? [{ part: 'syncs', icon: 'repeat', label: t('Syncs') } as const] : []),
  { part: 'api', icon: 'code', label: t('API') },
  ...(mayUseSnapshots(base) ? [{ part: 'snapshots', icon: 'history', label: t('Snapshots') } as const] : []),
  { part: 'trash', icon: 'trash', label: t('Trash') },
];
