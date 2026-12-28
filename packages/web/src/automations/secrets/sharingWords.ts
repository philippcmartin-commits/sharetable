import { list, t, tCount } from '@sharetable/shared';
import type { PeopleAnswer, SecretSharing, SecretSummary, SecretUse } from '@sharetable/shared';
import { quoted } from '../../parts/quoted.ts';

/** What is chosen in the form. The people stay when somebody looks at another answer. `ids`: "user:usr…" or "group:grp…". */
export interface SharingForm { kind: SecretSharing['with']; ids: readonly string[] }
export const ONLY_MAKER: SharingForm = { kind: 'maker', ids: [] };
const NOBODY: PeopleAnswer = { users: [], groups: [] };
const idsOf = ({ users, groups }: PeopleAnswer): string[] => [...users.map(({ id }) => `user:${id}`), ...groups.map(({ id }) => `group:${id}`)];
export const formOf = ({ sharedWith, chosen }: Pick<SecretSummary, 'sharedWith' | 'chosen'>): SharingForm => ({ kind: sharedWith, ids: idsOf(chosen ?? NOBODY) });
/** null: nobody is chosen yet. */
export function sharingOf({ kind, ids }: SharingForm): SecretSharing | null {
  if (kind !== 'chosen') return { with: kind };
  const of = <T extends string>(type: string): T[] => ids.filter((id) => id.startsWith(`${type}:`)).map((id) => id.slice(type.length + 1) as T);
  return ids.length === 0 ? null : { with: 'chosen', userIds: of('user'), groupIds: of('group') };
}

/** Whoever manages the access without having made it can only take people away. */
export const mayTurnTo = ({ mayChange, sharedWith }: Pick<SecretSummary, 'mayChange' | 'sharedWith'>, kind: SecretSharing['with']): boolean =>
  mayChange === 'all' || (mayChange === 'narrow' && (kind === 'maker' || sharedWith === 'everybody' || sharedWith === kind));
/** Whether there is anything to change. */
export const mayShare = (secret: Pick<SecretSummary, 'mayChange' | 'sharedWith'>): boolean => secret.mayChange === 'all' || (secret.mayChange === 'narrow' && secret.sharedWith !== 'maker');

export function sharedText({ sharedWith, chosen, createdBy }: Pick<SecretSummary, 'sharedWith' | 'chosen' | 'createdBy'>, me: string | undefined): string {
  if (sharedWith === 'everybody') return t('Shared with everybody who may write scripts here');
  const names = [...(chosen?.users ?? []).map(({ name }) => name), ...(chosen?.groups ?? []).map(({ name }) => t('{name} (group)', { name }))];
  if (sharedWith === 'chosen' && chosen === null) return t('Shared with you');
  if (names.length > 0) return t('Shared with {names}', { names: list(names) });
  return createdBy?.id === me ? t('Only you can use it') : createdBy ? t('Only {name} can use it', { name: createdBy.name }) : t('Only somebody whose account is gone can use it');
}
/** What somebody should know about one automation. null: all is well. */
export function oddText({ name, allowed, allowedBy, isStillShared }: SecretUse): string | null {
  if (allowed === 'none') return t('"{name}" names it but may not use it, so its script fails.', { name });
  if (!isStillShared) {
    return allowedBy ? t('"{name}" goes on using it, although {person}, who allowed that, can\'t use it any more.', { name, person: allowedBy.name })
      : t('"{name}" goes on using it, although the account of whoever allowed that is gone.', { name });
  }
  return allowed === 'draft' ? t('"{name}" may use it in its draft, but what runs is another version and may not.', { name }) : null;
}
/** Before it is shared with fewer people. Automations are only named to people who may see them. */
export function goesOnText({ uses, usedBy }: Pick<SecretSummary, 'uses' | 'usedBy'>): string {
  if (usedBy.length === 0) return tCount(uses, 'One automation uses it. What runs goes on until somebody changes the script.', '{count} automations use it. What runs goes on until somebody changes the script.');
  const named = usedBy.map(({ name, allowedBy }) => (allowedBy ? t('"{name}" (allowed by {person})', { name, person: allowedBy.name }) : quoted(name)));
  return t('Used by {names}. What runs goes on until somebody changes the script.', { names: list(named) });
}
