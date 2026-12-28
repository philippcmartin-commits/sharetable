import type { Id } from '@sharetable/shared';
import type { RoleRef } from '../data/access/rows.ts';
import { rightsAt } from './decide.ts';
import type { Reader } from './reader.ts';
import { accountOf, plannedWho } from './who.ts';
import type { Who } from './who.ts';

/** Somebody with a role on an interface: a group by itself, so that it counts for whoever joins later, a person, or an open invite with a role of its own. */
export interface Client {
  key: string; kind: 'group' | 'person' | 'invite'; id: Id<'group'> | Id<'user'> | null; name: string | null; interfaceId: Id<'interface'>; who: Who;
  /** Of a person. */ groupIds: readonly Id<'group'>[]; /** People in the group. */ members: number;
  /** They can open neither the base nor one of its tables, so they know nothing of it but the interface. */ isOutside: boolean;
}

/** Everybody who can read an interface of this base through a role on that interface. Whoever is in one group and has nothing else is what the group is, so they are left out. */
export function clientsOf(reader: Reader, baseId: Id<'base'>, now: string): Client[] {
  const { store } = reader;
  const interfaces = store.interfacesOf(baseId).filter((id) => reader.livePlace({ level: 'interface', id }));
  const granted = interfaces.map((id) => ({ id, grants: store.roleGrantsAt({ level: 'interface', id }) })).filter(({ id, grants }) => grants.length > 0 || store.invitedTo(id, now).length > 0);
  if (granted.length === 0) return [];
  const names = { group: new Map(store.namedGroups().map(({ id, name }) => [id, name])), user: new Map(store.namedUsers().map(({ id, name }) => [id, name])) };
  const outside = new Map<string, boolean>();
  const add = (interfaceId: Id<'interface'>, kind: Client['kind'], id: string, who: Who, more: Pick<Client, 'id' | 'name' | 'groupIds' | 'members'>): Client[] => {
    if (rightsAt(reader, who, { level: 'interface', id: interfaceId })?.has('record.read') !== true) return [];
    const isOutside = outside.get(`${kind} ${id}`) ?? !opensBase(reader, who, baseId); // no text
    outside.set(`${kind} ${id}`, isOutside); // no text
    return [{ key: `${interfaceId} ${kind} ${id}`, kind, interfaceId, who, isOutside, ...more }]; // no text
  };
  return granted.flatMap(({ id: interfaceId, grants }) => {
    const planned = (role: RoleRef, groupId: Id<'group'> | null): Who => plannedWho(reader, { interfaceId, role, groupId, limits: [] });
    const groups = grants.flatMap(({ principal, role }) => (principal.type === 'group' ? [{ id: principal.id, role }] : []));
    const people = new Set([...grants.flatMap(({ principal }) => (principal.type === 'user' ? [principal.id] : [])), ...groups.flatMap(({ id }) => store.membersWithMore(id))]);
    return [
      ...groups.flatMap(({ id, role }) => add(interfaceId, 'group', id, planned(role, id), { id, name: names.group.get(id) ?? '', groupIds: [], members: reader.members(id).length })),
      ...[...people].flatMap((id) => add(interfaceId, 'person', id, accountOf(reader, id), { id, name: names.user.get(id) ?? '', groupIds: [...reader.person(id).groupIds], members: 1 })),
      ...store.invitedTo(interfaceId, now).flatMap(({ id, role }) => add(interfaceId, 'invite', id, planned(role, null), { id: null, name: null, groupIds: [], members: 1 })),
    ];
  });
}
export function opensBase(reader: Reader, who: Who, baseId: Id<'base'>): boolean {
  return [{ level: 'base', id: baseId } as const, ...reader.store.tablesOf(baseId).map((id) => ({ level: 'table', id }) as const)].some((scope) => rightsAt(reader, who, scope)?.open === true);
}
