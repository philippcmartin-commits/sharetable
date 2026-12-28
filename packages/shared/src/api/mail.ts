import { z } from 'zod';
import type { Id } from '../model/ids.ts';
import type { NamedUser } from './comments.ts';
import { phrase } from '../language/speech.ts';

/** `tls`: encrypted from the first byte (usually port 465). `startTls`: encrypted before anything is said (587). `none`: only to this computer. */
const encryption = z.enum(['tls', 'startTls', 'none']);
export type MailEncryption = z.infer<typeof encryption>;
/** The only hosts that can be reached without encryption. */
export const THIS_COMPUTER: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '::1']);

/** Letters outside of ASCII, spaces and line breaks have no place in what is said to a mail server. */
const plain = (max: number) => z.string().min(1).max(max).regex(/^[\x21-\x7e]+$/, phrase('Only letters, digits and signs without spaces'));
const host = z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?|[0-9a-f]*:[0-9a-f:.]+)$/, phrase('Expected the name or address of a server'));
const oneLine = z.string().trim().max(120).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, phrase('No line breaks'));
/** Where the app is reached. Only scheme, host and port. */
const appAddress = z.string().max(300).transform((value, ctx) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    ctx.addIssue({ code: 'custom', message: 'Expected an address like https://tables.example.com' });
    return z.NEVER;
  }
  return url.origin;
});

export const updateMailServerSchema = z.strictObject({
  host, port: z.int().min(1).max(65_535), encryption,
  /** null: the server wants no sign-in. */ user: plain(254).nullable(),
  /** Left out: the stored one stays. Needed again when host, port, encryption or user change, so it can never be sent to another server. */
  password: z.string().min(1).max(500).regex(/^\P{Cc}*$/u, phrase('No control characters')).optional(),
  sender: z.strictObject({ address: z.email().max(254), name: oneLine }),
  /** Mails may have the text of comments and of messages from automations. Rights end at a mailbox, so this is off. */ allowText: z.boolean().default(false),
  /** For the links in mails. null: the address of this server. */ appAddress: appAddress.nullable().default(null),
}).refine((mail) => mail.encryption !== 'none' || THIS_COMPUTER.has(mail.host), { message: 'Without encryption only a mail server on this computer is possible', path: ['encryption'] });
export type MailServerInput = z.infer<typeof updateMailServerSchema>;

/** Never has the password. */
export interface MailServer extends Omit<MailServerInput, 'password'> { hasPassword: boolean }
/** null: mails are off. */
export interface MailServerAnswer { server: MailServer | null }

/** Why a mail didn't go out. Never the words of the mail server, which can repeat an address or a text. */
export const MAIL_PROBLEMS = [
  'cannotConnect', 'tooSlow', 'certificateRefused', 'noEncryption', 'signInRefused', 'senderRefused', 'recipientRefused', 'contentRefused', 'notUnderstood', 'stopped',
  /** It got the whole mail and never answered. Perhaps the mail arrives, so it is not sent again. */ 'unconfirmed',
] as const;
export type MailProblem = (typeof MAIL_PROBLEMS)[number];
/** The own address gets it. `code`: the number the mail server answered with. */
export interface TestMailAnswer { sent: boolean; problem: MailProblem | null; code: number | null }

/** Mails about an account. Whoever they are for can't turn them off. `forgotten`: asked for on the page to sign in. */
export type LinkMailKind = 'invite' | 'newPassword' | 'forgotten' | 'passwordChanged';
/** How the mail with a link went. `at`: when it was sent or given up, and while it waits when it was asked for. */
export interface LinkMailState { state: MailLogEntry['state']; at: string; /** Also of the last try while it waits. */ problem: MailProblem | null; code: number | null }

export const listMailLogSchema = z.strictObject({ before: z.string().regex(/^mai[A-Za-z0-9]{14}$/).optional() });
export interface MailLogEntry {
  id: Id<'mail'>; at: string; kind: 'test' | 'atOnce' | 'daily' | 'step' | LinkMailKind;
  /** Who got it. No address. null: somebody without an account, who was invited, or whom an automation writes to. */ to: NamedUser | null;
  /** For `step`: who published the automation, or asked for its email in a test. */ by: NamedUser | null;
  /** `skipped`: nothing was left to tell when its turn came. `unknown`: see `unconfirmed`. Final like all but `waiting`. */ state: 'waiting' | 'sent' | 'failed' | 'skipped' | 'unknown';
  tries: number; problem: MailProblem | null; code: number | null; /** While it waits. */ nextTryAt: string | null;
}
/** Newest first. `next`: there is more, send it as `before`. */
export interface MailLogPage { entries: MailLogEntry[]; next: Id<'mail'> | null }
