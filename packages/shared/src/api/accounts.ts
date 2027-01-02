import type { Language } from '../language/languages.ts';
import type { Id } from '../model/ids.ts';
import type { AiUse } from './ai.ts';
import type { LinkMailState } from './mail.ts';
import type { ChosenTableView } from './tokens.ts';
import type { InstalledVersion } from './updates.ts';

/** What the routes for accounts, sessions, users and tokens answer. */
export interface SessionInfo {
  user: { id: Id<'user'>; email: string; name: string; /** null: never chosen, so the browser decides. */ language: Language | null };
  secondFactor: boolean; /** Only the setup of an authenticator app is open. */ mustSetUpTotp: boolean; recoveryCodesLeft: number;
  /** Until then no password is asked for before a sensitive change. */ confirmedUntil: string | null;
  /** `name`: of the person whose rights count. `userId` null: somebody who isn't there yet, on this interface, without a name. */
  viewingAs: { userId: Id<'user'> | null; baseId: Id<'base'>; interfaceId?: Id<'interface'>; name: string } | null; canManageUsers: boolean; canManageSettings: boolean;
  /** Came from a backup and waits for a decision. Only said to who can make it: `canManageSettings`. */ isRestoredCopy: boolean;
  /** null: the person has nothing but interfaces, or nothing at all, and is told nothing about the installation. */ installed: InstalledVersion | null;
}
export interface SessionView { id: Id<'session'>; createdAt: string; lastUsedAt: string; expiresAt: string; address: string | null; device: string | null; current: boolean }
/** The app sends it back with every change. A new session has a new one. */
export interface CsrfToken { csrfToken: string }

export interface UserView { id: Id<'user'>; email: string; name: string; status: 'active' | 'suspended'; createdAt: string; secondFactor: boolean; groupIds: Id<'group'>[];
  /** The account was set up for them, and they haven't come in yet. */ waits: boolean }
export interface GroupView { id: Id<'group'>; name: string; createdAt: string; userIds: Id<'user'>[]; /** Send it back as `ifRevision`. */ revision: string }
export interface InviteView { id: Id<'invite'>; email: string; /** That was set up for the person. Withdrawing the invite leaves it. */ account: { id: Id<'user'>; name: string } | null;
  groupIds: Id<'group'>[]; createdBy: Id<'user'> | null; expiresAt: string; /** null: it was not sent by mail. */ mail: LinkMailState | null;
  /** Where the person lands, and the role they get there. null: they only get an account. */ interface: InvitedTo | null }
/** `role` null: the group brings it. `name` null: whoever asks can't see it. */
export interface InvitedTo { id: Id<'interface'>; baseId: Id<'base'>; name: string | null; role: string | null }
/** `canMail`: a mail server and the address of the app are entered, so that links can be sent. */
export interface InvitesAnswer { invites: InviteView[]; canMail: boolean; /** Whether people can come from another computer now. */ canJoin: boolean }
/** `secret` goes behind the "#" of a link, so it reaches no server log. */
export interface NewLink { secret: string; expiresAt: string }
/** `joinLink`: brings the person here from any computer and has the secret in it. null: nobody can come from another one now. */
export interface NewInvite extends NewLink { joinLink: string | null }
export interface TokenView {
  id: Id<'token'>; name: string; /** With all tables. */ baseIds: Id<'base'>[]; tables: ChosenTableView[]; /** Both count in `baseIds`. */ canWrite: boolean; canWriteScripts: boolean;
  createdAt: string; expiresAt: string | null; lastUsedAt: string | null;
  /** Whether a program with an AI used it in the last 30 days. */ ai: AiUse | null;
}

export interface AuditRow { seq: number; at: string; userId: Id<'user'> | null; action: string; targetId: string | null; address: string | null; details: Record<string, unknown> }
/** Newest first. `next`: there is more, send it as `before`. */
export interface AuditPage { entries: AuditRow[]; next: number | null }
