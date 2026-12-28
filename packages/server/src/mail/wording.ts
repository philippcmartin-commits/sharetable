import { pageAddress, phrase, spoken, t, tCount, withNames } from '@sharetable/shared';
import type { AutomationMessage, InboxEntry, InboxRecord, Said, ServerWarning } from '@sharetable/shared';

interface Wording { /** Address of the app, without a slash at the end. */ app: string; /** An admin has allowed the text of comments and of what automations tell. */ allowText: boolean }

/**
 * What a mail says: who did what, and where to look. It never has the name of a record, a value, or the name of a base, table or field, because rights end at a mailbox.
 * The text of comments and of automations only comes along if an admin has allowed it. In the language that is spoken right now: whoever sends it says which.
 */
export function notificationMail(records: readonly InboxRecord[], messages: readonly AutomationMessage[], kind: 'atOnce' | 'daily', { app, allowText }: Wording): { subject: string; text: string } {
  const count = records.reduce((sum, { total }) => sum + total, 0) + messages.length;
  const only = count === 1 ? records[0]?.entries[0] : undefined;
  const subject = only ? sentence(only) : count === 1 ? t('An automation has a message for you') : kind === 'daily' || messages.length > 0 ? tCount(count, '{count} notification in ShareTable', '{count} notifications in ShareTable')
    : records.length === 1 ? tCount(count, '{count} notification about a record', '{count} notifications about a record') : t('{count} notifications about {records} records', { count, records: records.length });
  const address = ({ baseId, tableId, recordId, page }: Pick<InboxRecord, 'baseId' | 'tableId' | 'recordId' | 'page'>): string => `${app}${page ? pageAddress({ baseId, recordId, ...page }) : `/${baseId}/${tableId}/${recordId}`}`;
  const blocks = records.map((record) => {
    const lines = record.entries.flatMap((entry) => [`- ${sentence(entry)}`, ...(allowText && entry.comment ? quoted(entry.comment) : [])]);
    if (record.total > record.entries.length) lines.push(`- ${tCount(record.total - record.entries.length, 'and {count} more', 'and {count} more')}`);
    return [...lines, `  ${address(record)}`].join('\n');
  });
  for (const { baseId, record, text } of messages) {
    blocks.push([`- ${t('An automation has a message for you')}`, ...(allowText ? text.split(/\r?\n/).map((line) => `  > ${line}`) : []), `  ${record ? address({ baseId, ...record }) : `${app}/${baseId}`}`].join('\n'));
  }
  return { subject, text: `${blocks.join('\n\n')}\n\n--\n${t('You can turn off these emails in your account: {address}', { address: `${app}/account` })}\n` };
}
export const testMail = (app: string): { subject: string; text: string } => ({ subject: t('Test from ShareTable'), text: `${t('The mail server works. Emails from ShareTable will come from this address.')}\n${app}/\n` });

const WARNINGS: Record<ServerWarning['kind'], Said> = {
  noCopy: phrase('There has been no good backup for more than 3 days'),
  folderBehind: phrase('One of the folders for backups has had no good copy for more than 3 days'),
  lowSpace: phrase('A disk that ShareTable uses has less than 5 GB of free space'),
};
/** Without paths: a mail lies in places that ShareTable doesn't know. */
export function warningMail(warnings: readonly Pick<ServerWarning, 'kind'>[], app: string): { subject: string; text: string } {
  const kinds = [...new Set(warnings.map(({ kind }) => spoken(WARNINGS[kind])))];
  const why = t('You get this because you manage the settings. You can turn off these emails in your account: {address}', { address: `${app}/account` });
  return { subject: kinds.length === 1 ? kinds[0] ?? '' : t('ShareTable needs somebody to look after it'), text: `${kinds.map((one) => `- ${one}.`).join('\n')}\n\n  ${app}/\n\n--\n${why}\n` };
}

const LONGEST_NAME = 60;
/**
 * People choose their names, and mails come from the address of the company. So a name must not become a link in a mail program: every sign that
 * holds an address together gets a space after it. "J.R. Lee" becomes "J. R. Lee". Nor can it begin a line of its own, or turn the direction of what follows.
 */
export function nameInMail(name: string): string {
  const line = name.replace(/[\p{Cc}\p{Zl}\p{Zp}\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim();
  const letters = [...line];
  const short = letters.length > LONGEST_NAME ? `${letters.slice(0, LONGEST_NAME).join('')}…` : line;
  return short.replace(/[.:/\\@\u2024\u3002\uff0e\uff61](?=\S)/g, '$& ');
}
function sentence({ reason, by }: InboxEntry): string {
  const who = by ? nameInMail(by.name) : t('Someone');
  switch (reason) {
    case 'mention': return t('{who} mentioned you in a comment', { who });
    case 'reply': return t('{who} replied to your comment', { who });
    case 'comment': return t('{who} wrote a comment', { who });
    case 'assigned': return by ? t('{who} assigned a record to you', { who }) : t('A record was assigned to you');
  }
}
function quoted({ text, mentions }: NonNullable<InboxEntry['comment']>): string[] {
  const names = new Map<string, string>(mentions.map(({ id, name }) => [id, nameInMail(name)]));
  return withNames(text, (id) => names.get(id) ?? null).split(/\r?\n/).map((line) => `  > ${line}`);
}
