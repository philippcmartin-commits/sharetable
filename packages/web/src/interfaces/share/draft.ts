import type { BodyOf, CoveredTable, FilterGroup, Id, SharingAnswer } from '@toastable/shared';
import { grantPrincipalFromOption } from '../../access/principals.ts';

/** What a client is to see of a table. '' and missing: nobody has said it yet. */
export type Choice = '' | 'some' | 'none' | 'all';
export interface Limit { sees: Choice; filter: FilterGroup | null }
/** What is entered in the window. */
export interface Draft {
  /** `NEW`, or an option of a person or group. */ who: string; email: string; /** Of the account that is set up now. null: they make it themselves. */ name: string | null; byMail: boolean; role: Sent['role'];
  isClient: boolean; /** '': a new one, called `groupName`. */ groupId: string; groupName: string; limits: Record<string, Limit>;
}
export const NEW = 'new';
export const EMPTY: Draft = { who: NEW, email: '', name: null, byMail: true, role: 'viewer', isClient: false, groupId: '', groupName: '', limits: {} };
type Plan = BodyOf<'planSharing'>;
type Sent = BodyOf<'shareInterface'>;

export const limitOf = (draft: Draft, tableId: string): Limit => draft.limits[tableId] ?? { sees: '', filter: null };
/** A table for which the group has a rule already, or for which the person can't make one, has no choice but to be open or not. */
export const choicesOf = ({ fixed, sees }: CoveredTable): readonly Choice[] => (!fixed ? ['', 'some', 'none', 'all'] : sees === 'all' ? ['', 'all'] : []);

/** For the server, with what is complete. `placeholder`: the name of a new group that has none yet, because the calculation doesn't need one. */
export function planOf(draft: Draft, placeholder: string): Plan {
  if (!draft.isClient) return { role: draft.role };
  const limits = Object.entries(draft.limits).flatMap(([tableId, { sees, filter }]) => {
    const records = sees === 'none' ? 'none' as const : sees === 'some' && filter && filter.items.length > 0 ? filter : null;
    return records === null ? [] : [{ tableId: tableId as Id<'table'>, records }];
  });
  return { role: draft.role, client: { group: draft.groupId ? { id: draft.groupId as Id<'group'> } : { name: draft.groupName.trim() || placeholder }, limits } };
}
export type Gap = 'who' | 'name' | 'group' | 'choice' | 'condition' | 'stillOpen';
/** What is still missing before it can be shared. A table for which "some" or "none" was chosen but that is open all the same counts: nobody may take it for limited. */
export function gapOf(draft: Draft, tables: readonly CoveredTable[] | null): Gap | null {
  if (draft.who === NEW ? !draft.email.includes('@') : !grantPrincipalFromOption(draft.who)) return 'who';
  if (draft.who === NEW && draft.name?.trim() === '') return 'name';
  if (!draft.isClient) return null;
  if (!draft.groupId && !draft.groupName.trim()) return 'group';
  if (!tables) return 'choice';
  for (const table of tables) {
    const { sees, filter } = limitOf(draft, table.tableId);
    if (choicesOf(table).length > 0 && sees === '') return 'choice';
    if (!table.fixed && sees === 'some' && !filter) return 'condition';
    if (table.sees === 'all' && sees !== 'all') return 'stillOpen';
  }
  return null;
}
export function shareBody(draft: Draft, tables: readonly CoveredTable[] | null, canMail: boolean): Sent | null {
  const chosen = draft.who === NEW ? null : grantPrincipalFromOption(draft.who);
  if (chosen?.type === 'group' || gapOf(draft, tables) !== null) return null;
  const open = draft.isClient ? (tables ?? []).filter(({ tableId }) => limitOf(draft, tableId).sees === 'all').map(({ tableId }) => tableId) : [];
  return { ...planOf(draft, ''), to: chosen ? { userId: chosen.id } : { email: draft.email.trim(), ...(draft.name === null ? {} : { name: draft.name.trim() }) }, byMail: chosen === null && canMail && draft.byMail, open };
}
/** A group that has the interface already keeps its role: that of the draft would be refused. */
export function withGroup(draft: Draft, groupId: string, { grants }: Pick<SharingAnswer, 'grants'>): Draft {
  const has = grants.find(({ principal }) => principal.type === 'group' && principal.id === groupId);
  return { ...draft, groupId, limits: {}, ...(has ? { role: has.role as Sent['role'] } : {}) };
}
