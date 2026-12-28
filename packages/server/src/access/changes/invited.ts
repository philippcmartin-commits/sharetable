import { newId } from '@sharetable/shared';
import type { Actor, Id, InvitedTo } from '@sharetable/shared';
import type { RoleRef } from '../../data/access/rows.ts';
import { rightsAt } from '../decide.ts';
import { exceeds } from '../exceeds.ts';
import { createReader, personIn } from '../reader.ts';
import { accountOf, whoIs } from '../who.ts';
import type { Who } from '../who.ts';
import type { ChangeParts, Check } from './check.ts';
import { managesGrants } from './check.ts';
import { roleGrantChanges } from './roleGrants.ts';

/** What an invite brings besides the account. `role` null: one of the groups has it. */
interface Bringing { interfaceId: Id<'interface'>; role: RoleRef | null; groupIds: readonly Id<'group'>[] }

/** The part of an invite that is about an interface. The rest of it belongs to `accounts`, which asks here each time somebody looks at the link. */
export function invitesTo(parts: ChangeParts) {
  const { store } = parts;
  const checkFor = (userId: Id<'user'>): Check => { const reader = createReader(store); return { store, reader, who: accountOf(reader, userId), userId, at: parts.now().toISOString() }; };
  const baseOf = ({ reader }: Check, interfaceId: Id<'interface'>): Id<'base'> | null => reader.livePlace({ level: 'interface', id: interfaceId })?.baseId ?? null;
  return {
    /**
     * May this person still invite somebody to it, and would whoever comes really get in? Asked for somebody who has nothing yet, as they will be. No if the
     * interface is gone, the inviter lost a right, or the group lost the interface. `tooMuch`: the role has a right that the inviter lacks.
     */
    mayBring(inviterId: Id<'user'>, { interfaceId, role, groupIds }: Bringing): 'yes' | 'no' | 'tooMuch' {
      const check = checkFor(inviterId);
      const { reader, who } = check;
      const scope = { level: 'interface', id: interfaceId } as const;
      const baseId = baseOf(check, interfaceId);
      if (!baseId || who.nothing || !managesGrants(check, { level: 'base', id: baseId }) || !managesGrants(check, scope) || (role !== null && !reader.role(role))) return 'no';
      if (role !== null && exceeds(reader, who, [{ kind: 'grant', scope, userOrGroup: newId('user'), to: role }]).length > 0) return 'tooMuch';
      const person = personIn(store, null, groupIds);
      const own = role === null ? [] : [{ id: newId('grant'), principal: { type: 'user', id: newId('user') } as const, scope, role }];
      const coming: Who = { person: { ...person, roleGrants: [...person.roleGrants, ...own] }, fixed: null, nothing: null, readOnly: true, chosen: () => null, limit: () => null, link: null };
      return rightsAt(reader, coming, scope)?.has('record.read') === true ? 'yes' : 'no';
    },
    /** In the name of whoever invited. Call it in the transaction that makes the account. */
    bring(inviterId: Id<'user'>, userId: Id<'user'>, { interfaceId, role }: Pick<Bringing, 'interfaceId' | 'role'>): void {
      const baseId = baseOf(checkFor(inviterId), interfaceId);
      if (role === null || !baseId) return;
      roleGrantChanges(parts).grantRole({ kind: 'user', userId: inviterId, sessionId: newId('session') }, { level: 'base', id: baseId }, { principal: { type: 'user', id: userId }, scope: { level: 'interface', id: interfaceId }, role });
    },
    /** For lists of open invites. null: the interface is in the trash. Its name only for those who can open it. */
    invitedTo(actor: Actor, interfaceId: Id<'interface'>, role: RoleRef | null): InvitedTo | null {
      const reader = createReader(store);
      const scope = { level: 'interface', id: interfaceId } as const;
      const baseId = reader.livePlace(scope)?.baseId;
      if (!baseId) return null;
      return { id: interfaceId, baseId, role, name: rightsAt(reader, whoIs(reader, actor), scope)?.open ? store.nameOf(scope) : null };
    },
    /** For whoever holds the secret of an invite: what it is called, and nothing else. */
    nameForInvited: (interfaceId: Id<'interface'>): string => store.nameOf({ level: 'interface', id: interfaceId }),
  };
}
