import { AppError, saidIn, tokenWrites } from '@sharetable/shared';
import type { Actor, Door, Guard, Id, Route, RouteName, ThroughAi } from '@sharetable/shared';
import { checkThroughPage, splitDoor } from './door.ts';
import type { Ports, SignedIn } from './ports.ts';
import { REQUESTS_PER_MINUTE, limitsFor } from './limits.ts';
import type { Limit, RequestCounter } from './limits.ts';
import { checkParams, notFound, scopeOf } from './params.ts';

/** What the pipeline reads from a request, free of Fastify so that it can be tested alone. */
export interface Incoming {
  authorization: string | undefined; cookie: string | undefined; csrf: string | undefined;
  /** Origin header fits our own address. */ ownOrigin: boolean;
  address: string; params: Record<string, string>; query: unknown; body: unknown;
  /** The request comes from `/mcp`. See `throughAi.ts`. */ ai?: ThroughAi | undefined;
}
export interface Identity {
  actor: Actor | null; signedIn: SignedIn | null; userId: Id<'user'> | null;
  /** The last ID in the path, for the audit log. Set once `checkParams` has accepted it: until then it is any text, maybe a secret in the wrong place. */
  targetId: string | null;
  /** A page of an interface, once `checkRequest` has read it. Until then the base. */ door: Door;
}

/** The only routes that work until a required second factor is set up. */
const WITHOUT_SECOND_FACTOR: ReadonlySet<RouteName> = new Set<RouteName>(['session', 'signOut', 'confirmPassword', 'startTotp', 'finishTotp', 'listTies', 'startSsoConfirm']);
/** Reading, although not GET. "View as this user" may use them; every other change is refused. */
const READS: ReadonlySet<RouteName> = new Set<RouteName>(['queryRecords', 'listRecords', 'checkFormula', 'readItem', 'searchPageChoices', 'searchFormChoices', 'stopViewAs', 'signOut']);

/**
 * Every request takes these steps in this order, and no route can leave one out:
 * not too often (`countRequest`), who is it and may it come from there (`identify`), not too often for this person (`countPerson`),
 * does the object exist here, is it allowed, password again (`checkRequest`), and only now is the body read. Then once more who it is and whether
 * it is allowed, because the body can take minutes, and is the content valid (`checkContent`).
 * The content is checked last, so that nobody learns from error texts what they may not use, and nobody who may not use a route makes the server read much.
 */
export function checkRequest(name: RouteName, route: Route, incoming: Incoming, identity: Identity, ports: Ports): void {
  const { actor, signedIn } = identity;
  if (route.guard.kind !== 'public') {
    if (!actor) throw new AppError('notSignedIn', 'Please sign in');
    if (signedIn?.mustSetUpSecondFactor && !WITHOUT_SECOND_FACTOR.has(name)) throw new AppError('secondFactorNeeded', 'Set up an authenticator app first');
    if (signedIn?.actor.viewingAs && route.method !== 'GET' && !READS.has(name)) throw new AppError('notAllowed', 'Viewing as another user is for reading only');
    const { door } = splitDoor(route, incoming.query);
    checkParams(incoming.params, ports);
    identity.door = door;
    identity.targetId = Object.values(incoming.params).at(-1) ?? null;
    checkGuard(route.guard, actor, incoming.params, door, ports);
    if (route.confirm && !signedIn?.confirmed) throw new AppError('passwordNeeded', 'Please enter your password again');
  }
}
export const checkContent = (route: Route, incoming: Incoming): { query: unknown; body: unknown } => ({ query: valid(route.query, splitDoor(route, incoming.query).rest), body: valid(route.body, incoming.body) });

/** People and tokens by themselves, strangers by their address. Public routes are counted by `countRequest`. */
export function countPerson(route: Route, { actor }: Identity, address: string, ports: Ports, counter: RequestCounter): void {
  if (route.guard.kind !== 'public') refuseTooMany(counter.take(countedAs(actor, address), ports.now()));
}

/** Before anything of the body is read, so that broken and huge requests count too. `kind` "public" or "often" in addition for the public routes. */
export function countRequest(kind: 'all' | 'public' | 'often', address: string, ports: Ports, counter: RequestCounter): void {
  refuseTooMany(counter.take(limitsFor(kind, address), ports.now()));
}

/** On its own so that a refusal later on can still be logged with the person. `before`: what it said when this request began. */
export function identify(route: Pick<Route, 'method' | 'guard' | 'tokens'>, incoming: Incoming, ports: Ports, before: Identity | null = null): Identity {
  const nobody: Identity = { actor: null, signedIn: null, userId: null, targetId: null, door: { via: 'base' } };
  const changes = route.method !== 'GET';
  if (incoming.authorization !== undefined) {
    // A token never works together with a cookie, and only where the route says so.
    const secret = /^Bearer (\S{20,200})$/i.exec(incoming.authorization)?.[1];
    const actor = secret ? ports.token(secret) : null;
    if (!actor) throw new AppError('notSignedIn', 'This token is not valid');
    if (!route.tokens) throw new AppError('notAllowed', 'API tokens cannot be used here');
    if (route.tokens === 'write' && !tokenWrites(actor)) throw new AppError('notAllowed', 'This token can only read');
    return { ...nobody, actor: incoming.ai ? { ...actor, ai: incoming.ai } : actor, userId: actor.userId };
  }
  if (route.guard.kind === 'public') {
    if (changes && !incoming.ownOrigin) throw new AppError('wrongCsrfToken', 'This request did not come from the app');
    return nobody;
  }
  if (before?.signedIn) {
    const now = ports.sessionAgain(before.signedIn.actor.sessionId);
    return now ? { ...nobody, actor: now.actor, signedIn: now, userId: now.actor.userId } : nobody;
  }
  const signedIn = incoming.cookie ? ports.session(incoming.cookie) : null;
  if (!signedIn || !incoming.cookie) return nobody;
  if (changes && (!incoming.ownOrigin || !incoming.csrf || !ports.csrfMatches(incoming.cookie, incoming.csrf))) {
    throw new AppError('wrongCsrfToken', 'This request did not come from the app. Reload the page.');
  }
  return { ...nobody, actor: signedIn.actor, signedIn, userId: signedIn.actor.userId };
}
function refuseTooMany(wait: number | null): void {
  if (wait !== null) throw new AppError('tooManyRequests', 'Too many requests. Try again later.', { retryAfter: wait });
}
function countedAs(actor: Actor | null, address: string): Limit[] {
  if (actor?.kind === 'token') return [{ key: `user ${actor.userId} token`, perMinute: REQUESTS_PER_MINUTE.token }]; // no text
  if (actor?.kind === 'user') return [{ key: `user ${actor.userId}`, perMinute: REQUESTS_PER_MINUTE.session }]; // no text
  return limitsFor('public', address);
}
function checkGuard(guard: Guard, actor: Actor, params: Record<string, string>, door: Door, ports: Ports): void {
  if (guard.kind !== 'permission') return;
  if (door.via === 'page') { checkThroughPage(door, params['tableId'], guard.permissions, actor, ports.access); return; }
  const scope = scopeOf(guard.scope, params);
  if (guard.grants && scope && ports.access.canGrant(actor, scope)) return;
  if (guard.or && ports.access.can(actor, guard.or, guard.or === 'access.manage' ? scope : null).allowed) return;
  const missing = guard.permissions.some((permission) => !ports.access.can(actor, permission, scope).allowed);
  if (!missing) return;
  // Whoever can't even read there must not learn that it exists.
  if (scope && !ports.access.can(actor, 'record.read', scope).allowed) throw notFound();
  throw new AppError('notAllowed', 'You do not have the permission for this');
}
function valid(schema: Route['body'], value: unknown): unknown {
  if (!schema) return undefined;
  const parsed = schema.safeParse(value ?? {});
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new AppError('invalidRequest', (issue && saidIn(issue)) ?? 'This request is not valid', { path: (issue?.path ?? []).filter((part) => typeof part !== 'symbol') });
}
