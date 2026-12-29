import type { Actor, Cause, Door, Id, TableAccess } from '@toastable/shared';
import type { Gate, LinkSight } from '../data/gate.ts';
import type { AccessStore } from '../data/access/store.ts';
import { linkSight } from './links.ts';
import { knownIn } from './people.ts';
import { createReader } from './reader.ts';
import type { Reader } from './reader.ts';
import { tableAccess } from './table.ts';
import { whoIs } from './who.ts';
import type { Who } from './who.ts';

/** One gate per request. It remembers its answers, so never keep one longer: changed rights count from the next gate on. */
export const createGate = (store: AccessStore, actor: Actor, door: Door, via: Cause['via']): Gate => gateWith(createReader(store), actor, door, via);
/**
 * Gates for many people at one moment, for example everyone who hears of a comment. Each is worked out as if it were alone, but rules, fields and
 * places are read once for all. Only for work without a break: what somebody changes afterwards would not count.
 */
export function createGates(store: AccessStore, door: Door, via: Cause['via']): (actor: Actor) => Gate {
  const reader = createReader(store);
  return (actor) => gateWith(reader, actor, door, via);
}
function gateWith(reader: Reader, actor: Actor, door: Door, via: Cause['via']): Gate {
  const who = whoIs(reader, actor);
  const tables = new Map<Id<'table'>, TableAccess>();
  const links = new Map<Id<'table'>, LinkSight | null>();
  const known = new Map<Id<'base'>, ReturnType<typeof knownIn>>();
  const knownOf = (baseId: Id<'base'>): ReturnType<typeof knownIn> => {
    if (!known.has(baseId)) known.set(baseId, knownIn(reader, who, baseId));
    return known.get(baseId) ?? null;
  };
  const named = new Map<string, boolean>();
  let colleagues: ReadonlySet<Id<'user'>> | null = null;
  return {
    actor, door, through: (other) => gateWith(reader, actor, other, via), readOnly: who.readOnly, cause: causeOf(actor, via),
    userId: who.person?.userId ?? null,
    // Only read when a condition asks for it; a group can have thousands of members.
    get usersInMyGroups() { return (colleagues ??= usersInMyGroups(reader, who)); },
    table(tableId) {
      const access = tables.get(tableId) ?? tableAccess(reader, who, door, tableId);
      tables.set(tableId, access);
      return access;
    },
    mayName(userId, baseId) {
      if (userId === who.person?.userId) return true;
      const key = `${baseId} ${userId}`;
      const before = named.get(key);
      if (before !== undefined) return before;
      const may = knownOf(baseId)?.(userId) ?? false;
      named.set(key, may);
      return may;
    },
    knowsPeople: (baseId) => knownOf(baseId) !== null,
    asLinks(tableId) {
      const before = links.get(tableId);
      if (before !== undefined) return before;
      const sight = linkSight(reader, who, door, tableId);
      links.set(tableId, sight);
      return sight;
    },
  };
}

/** Also suspended colleagues: their records still belong to the group. */
export function usersInMyGroups(reader: Reader, who: Who): ReadonlySet<Id<'user'>> {
  if (!who.person?.userId) return new Set();
  return new Set([who.person.userId, ...[...who.person.groupIds].flatMap((id) => reader.members(id))]);
}

function causeOf(actor: Actor, via: Cause['via']): Cause {
  switch (actor.kind) {
    // The person who is signed in, also while viewing as someone else.
    case 'user': return { userId: actor.userId, via };
    case 'token': return { userId: actor.userId, via, tokenId: actor.tokenId, ...(actor.ai ? { tokenName: actor.ai.tokenName } : {}) };
    case 'automation': return { userId: actor.startedBy, via, automation: { automationId: actor.automationId, runId: actor.runId, depth: actor.depth }, ...(actor.byStranger ? { byStranger: true } : {}) };
    case 'viewLink': return { userId: null, via: 'link', viewLinkId: actor.viewLinkId, byStranger: true };
    default: return { userId: null, via };
  }
}
