import type { Actor, Door, Id, IdKind } from '@sharetable/shared';
import type { Gate } from '../data/gate.ts';
import type { RecordStore } from '../data/records/store.ts';
import type { HandlerInput } from '../http/server.ts';

/** What every handler for records, comments, files and structure gets. */
export interface ContentContext {
  store: RecordStore;
  /** From the access service. Ask once per request and pass the gate on, because it remembers its answers. */
  createGate(actor: Actor, door: Door, via: 'app' | 'api' | 'ai'): Gate;
}

/** The gate of one request, through the door that the pipeline has let it in by. */
export const gateFor = (context: ContentContext, { actor, door }: Pick<HandlerInput, 'actor' | 'door'>): Gate =>
  context.createGate(actor, door, actor.kind !== 'token' ? 'app' : actor.ai ? 'ai' : 'api');

/** An ID from the path. The pipeline has checked its kind, and that the table belongs to the base. */
export function pathId<K extends IdKind>({ params }: { params: Record<string, string> }, name: `${K}Id`): Id<K> {
  const value = params[name];
  if (value === undefined) throw new Error(`The path has no ${name}`);
  return value as Id<K>;
}
