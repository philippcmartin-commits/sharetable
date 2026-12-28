import { AppError } from '@sharetable/shared';
import type { AccessService, Actor, Id } from '@sharetable/shared';
import type { AccessChanges } from '../access/changes/index.ts';
import type { Powers } from '../access/powers.ts';
import type { AccountData } from '../data/accounts/store.ts';
import type { PasswordHasher } from './passwordHash.ts';

/** What every function here gets as its first argument. */
export interface Accounts {
  data: AccountData;
  access: AccessService;
  /** Giving and taking roles, for invites that lead into an interface. */ changes: AccessChanges;
  /**
   * Runs a change and refuses it if a workspace lost its last active Owner or nobody can manage users or settings any more.
   * Needs a transaction. Comes from `keepingHolders` in the access folder.
   */
  keepHolders(change: () => void): void;
  /** Comes from `powersOf` in the access folder. */ powers(userId: Id<'user'>): Powers;
  passwords: PasswordHasher;
  /** 32 random bytes from the key file. Encrypts the secrets of authenticator apps. */ encryptionKey: Buffer;
  clock: () => Date;
}
export type UserActor = Extract<Actor, { kind: 'user' }>;
/** Someone who acts on others. `address` is written into the audit log. */
export interface Caller { actor: Actor; address: string | null }
/** Who to name in the audit log. Links and the system have no user. */
export const callerId = ({ actor }: Caller): Id<'user'> | null => (actor.kind === 'user' || actor.kind === 'token' ? actor.userId : null);
/** Someone who acts on their own account. Also exists for a session that may only set up a second factor. */
export interface Own { userId: Id<'user'>; sessionId: Id<'session'>; address: string | null }

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** All times are stored like this, so they can be compared as text. */
export const timeAt = (now: Date, offsetMs = 0): string => new Date(now.getTime() + offsetMs).toISOString();

export const missing = (): AppError => new AppError('notFound', 'Not found.');
export const signInNeeded = (): AppError => new AppError('notSignedIn', 'Sign in to continue.');
