import { AppError, newId } from '@sharetable/shared';
import type { Actor, BodyOf, Id, TokenView } from '@sharetable/shared';
import type { TokenContent } from '../data/accounts/tokens.ts';
import { aiUseOf } from './ai.ts';
import { recorded } from './audit.ts';
import { MINUTE, callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller, Own, UserActor } from './context.ts';
import { hashSecret, newSecret } from './secrets.ts';
import { mustSetUpTotp } from './sessions.ts';
import { checkReach, isWider, shownTables, tidyReach } from './tokenReach.ts';

type TokenActor = Extract<Actor, { kind: 'token' }>;
export function listTokens(context: Accounts, own: Own): TokenView[] {
  const ai = aiUseOf(context, own.userId);
  const actor: UserActor = { kind: 'user', userId: own.userId, sessionId: own.sessionId };
  return context.data.tokens.ofUser(own.userId).map(({ id, name, baseIds, tables, canWrite, canWriteScripts, createdAt, expiresAt, lastUsedAt }) =>
    ({ id, name, baseIds, tables: shownTables(context, actor, tables), canWrite, canWriteScripts, createdAt, expiresAt, lastUsedAt, ai: ai.get(id) ?? null }));
}

type NewToken = Pick<BodyOf<'createToken'>, 'name' | 'canWrite'> & Partial<BodyOf<'createToken'>>;
/** `secret` is shown once and never again. */
export function createToken(context: Accounts, caller: Caller, { name, baseIds = [], tables = [], canWrite, canWriteScripts = false, expiresAt }: NewToken): { id: Id<'token'>; secret: string } {
  const id = newId('token');
  return recorded(context, { userId: callerId(caller), action: 'createToken', targetId: id, address: caller.address }, (note) => {
    const content = { name: name.trim(), baseIds, tables, canWrite, canWriteScripts, expiresAt: expiresAt === undefined ? null : timeAt(new Date(expiresAt)) };
    note({ ...content });
    const actor = personIn(context, caller);
    const reach = tidyReach(content);
    checkReach(context, actor, reach);
    mustBeAhead(context, content.expiresAt);
    const secret = newSecret('token');
    context.data.tokens.add({ ...content, ...reach, id, userId: actor.userId, createdAt: timeAt(context.clock()), secretHash: hashSecret(secret) });
    return { id, secret };
  });
}

/** `confirmed`: the password was entered in the last minutes. Without it a token can only get less, which counts from the next request on. */
export function updateToken(context: Accounts, caller: Caller, id: Id<'token'>, changes: BodyOf<'updateToken'>, confirmed: boolean): void {
  recorded(context, { userId: callerId(caller), action: 'updateToken', targetId: id, address: caller.address }, (note) => {
    const actor = personIn(context, caller);
    const before = context.data.tokens.byId(id);
    if (before?.userId !== actor.userId) throw missing();
    const canWrite = changes.canWrite ?? before.canWrite;
    const next: TokenContent = {
      ...tidyReach({
        baseIds: changes.baseIds ?? before.baseIds, tables: changes.tables ?? before.tables, canWrite,
        canWriteScripts: changes.canWriteScripts ?? (before.canWriteScripts && canWrite && (changes.baseIds ?? before.baseIds).length > 0),
      }),
      name: changes.name?.trim() ?? before.name,
      expiresAt: changes.expiresAt === undefined ? before.expiresAt : changes.expiresAt && timeAt(new Date(changes.expiresAt)),
    };
    note({ ...next });
    if (!confirmed && isWider(context, before, next)) throw new AppError('passwordNeeded', 'Please enter your password again');
    checkReach(context, actor, next, before);
    if (next.expiresAt !== before.expiresAt) mustBeAhead(context, next.expiresAt);
    context.data.tokens.change(id, next);
  });
}
function personIn(context: Accounts, { actor }: Caller): UserActor {
  if (actor.kind !== 'user' || actor.viewingAs || context.data.users.byId(actor.userId)?.status !== 'active') throw new AppError('notAllowed', 'You are not allowed to do this.');
  return actor;
}
function mustBeAhead(context: Accounts, expiresAt: string | null): void {
  if (expiresAt !== null && expiresAt <= timeAt(context.clock())) throw new AppError('invalidValue', 'The end date is in the past.', { path: ['expiresAt'] });
}

export function removeToken(context: Accounts, own: Own, tokenId: Id<'token'>): void {
  recorded(context, { userId: own.userId, action: 'removeToken', targetId: tokenId, address: own.address }, () => {
    if (!context.data.tokens.remove(tokenId, own.userId)) throw missing();
  });
}

/** Who is behind this token? null: nobody. The access service cuts the rights of the owner down to what the token holds. */
export function resolveToken(context: Accounts, secret: string): TokenActor | null {
  const token = context.data.tokens.bySecretHash(hashSecret(secret));
  const now = context.clock();
  if (!token || (token.expiresAt !== null && timeAt(now) >= token.expiresAt)) return null;
  const owner = context.data.users.byId(token.userId);
  // Like a session: without the second factor that is required of everyone, nothing works until it is set up.
  if (owner?.status !== 'active' || mustSetUpTotp(context, owner)) return null;
  if (!token.lastUsedAt || now.getTime() - Date.parse(token.lastUsedAt) >= MINUTE) context.data.tokens.touch(token.id, timeAt(now));
  return {
    kind: 'token', userId: token.userId, tokenId: token.id, baseIds: token.baseIds, canWrite: token.canWrite, ...(token.canWriteScripts ? { canWriteScripts: true } : {}),
    ...(token.tables.length > 0 ? { tables: token.tables.map(({ tableId, rights }) => ({ tableId, rights })) } : {}),
  };
}
