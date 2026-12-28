import type { AccessService, Actor, Cause, Door } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import type { Gate } from '../data/gate.ts';
import { decide, decideInTrash, grantRightsIn } from './decide.ts';
import { exceeds } from './exceeds.ts';
import { explain } from './explain.ts';
import type { RecordMatches } from './explain.ts';
import { createGate, createGates } from './gate.ts';
import { createReader } from './reader.ts';
import { tableAccess } from './table.ts';
import { whoIs } from './who.ts';

interface Gates {
  createGate(actor: Actor, door: Door, via: Cause['via']): Gate;
  /** For many people at one moment. They share what they read, so never keep them. */ createGates(door: Door, via: Cause['via']): (actor: Actor) => Gate;
}
interface AccessServiceParts { store: AccessStore; /** For `explain` with a record. */ recordMatches: RecordMatches }

/** Every call reads the current state. Where one request needs many answers, use one gate for it. */
export function createAccessService({ store, recordMatches }: AccessServiceParts): AccessService & Gates {
  return {
    can(actor, permission, scope) { const reader = createReader(store); return decide(reader, whoIs(reader, actor), permission, scope); },
    table(actor, door, tableId) { const reader = createReader(store); return tableAccess(reader, whoIs(reader, actor), door, tableId); },
    canInTrash(actor, permission, scope) { const reader = createReader(store); return decideInTrash(reader, whoIs(reader, actor), permission, scope); },
    canGrant(actor, scope) {
      const reader = createReader(store);
      const place = reader.livePlace(scope);
      return place !== null && grantRightsIn(reader, whoIs(reader, actor), place).manages;
    },
    exceeds(actor, change) { const reader = createReader(store); return exceeds(reader, whoIs(reader, actor), 'kind' in change ? [change] : change); },
    explain: (admin, asUser, target) => explain(createReader(store), admin, asUser, target, recordMatches),
    createGate: (actor, door, via) => createGate(store, actor, door, via),
    createGates: (door, via) => createGates(store, door, via),
  };
}
