import { AppError } from '@sharetable/shared';
import type { MailLogPage, MailServer, MailServerAnswer, MailServerInput } from '@sharetable/shared';
import { callerId } from '../accounts/context.ts';
import type { Accounts, Caller } from '../accounts/context.ts';
import { decrypt, encrypt } from '../accounts/encryption.ts';
import { recorded } from '../accounts/audit.ts';
import { requirePermission } from '../accounts/permissions.ts';
import { mailLog } from '../data/mail/outbox.ts';
import { forgetMailServer, storeMailServer, storedMailServer } from '../data/mail/server.ts';
import type { StoredMailServer } from '../data/mail/server.ts';
import type { RecordStore } from '../data/records/store.ts';
import type { SmtpServer } from './smtp.ts';

export interface MailContext { store: Pick<RecordStore, 'db'>; accounts: Accounts }

/** The password only opens for the server it was entered for. Whoever changes the row in the database can't make us send it somewhere else. */
const purposeOf = ({ host, port, encryption, user }: Pick<StoredMailServer, 'host' | 'port' | 'encryption' | 'user'>): string => `mail:${JSON.stringify([host, port, encryption, user])}`;

const shown = ({ passwordEncrypted, since: _, ...server }: StoredMailServer): MailServer => ({ ...server, hasPassword: passwordEncrypted !== null });
const answer = ({ store }: MailContext): MailServerAnswer => { const stored = storedMailServer(store.db); return { server: stored && shown(stored) }; };

export function readMailServer(context: MailContext, caller: Caller): MailServerAnswer {
  requirePermission(context.accounts, caller, 'settings.manage');
  return answer(context);
}
export function readMailLog(context: MailContext, caller: Caller, before?: string): MailLogPage {
  requirePermission(context.accounts, caller, 'settings.manage');
  return mailLog(context.store.db, before);
}

/** Links for accounts go through this server, so whoever chooses it, or where the links lead, can open the accounts of ordinary people. That needs both permissions. */
const reach = (server: Pick<StoredMailServer, 'host' | 'port' | 'encryption' | 'user' | 'appAddress'>): string => JSON.stringify([purposeOf(server), server.appAddress]);

/** `accounts` in the context is the one that tells the HTTP layer of its audit entry. */
export function setMailServer(context: MailContext, caller: Caller, { password, ...input }: MailServerInput): MailServerAnswer {
  const { accounts, store: { db } } = context;
  return recorded(accounts, { userId: callerId(caller), action: 'setMailServer', address: caller.address }, (note) => {
    requirePermission(accounts, caller, 'settings.manage');
    const before = storedMailServer(db);
    if (!before || reach(before) !== reach(input)) requirePermission(accounts, caller, 'users.manage');
    const purpose = purposeOf(input);
    let passwordEncrypted: string | null = null;
    if (input.user !== null) {
      // Otherwise someone could read the stored password by letting us sign in at a server of their own.
      if (password === undefined && (!before?.passwordEncrypted || purposeOf(before) !== purpose)) throw new AppError('invalidValue', 'Enter the password for this server', { path: ['password'] });
      passwordEncrypted = password === undefined ? before?.passwordEncrypted ?? null : encrypt(accounts.encryptionKey, purpose, password);
    }
    const now = accounts.clock().toISOString();
    // A later time comes from a clock that ran ahead.
    storeMailServer(db, { ...input, passwordEncrypted, since: before && before.since < now ? before.since : now });
    const { host, port, encryption, user, sender, allowText, appAddress } = input;
    note({ host, port, encryption, user, sender: sender.address, allowText, appAddress, newSignIn: password !== undefined });
    return answer(context);
  });
}
export function removeMailServer({ accounts, store: { db } }: MailContext, caller: Caller): void {
  recorded(accounts, { userId: callerId(caller), action: 'removeMailServer', address: caller.address }, () => {
    requirePermission(accounts, caller, 'settings.manage');
    forgetMailServer(db);
  });
}

/** For the server itself: with the password. null: mails are off. */
export function mailServerNow({ store, accounts }: MailContext): { smtp: SmtpServer; about: StoredMailServer } | null {
  const about = storedMailServer(store.db);
  if (!about) return null;
  const { host, port, encryption, user, passwordEncrypted } = about;
  return { about, smtp: { host, port, encryption, user, password: passwordEncrypted === null ? null : decrypt(accounts.encryptionKey, purposeOf(about), passwordEncrypted) } };
}
