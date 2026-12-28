import { newId, readJoinLink } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { browser } from '../app/client.ts';
import { office } from './office.ts';

/** What an admin has entered. Every other address in a mail would come from a request. */
export const APP = 'https://tables.example.com';
/** The secret of the one link in this mail. */
export function secretIn(mail: { text: string } | undefined, page: 'invite' | 'reset'): string {
  const links = [...(mail?.text ?? '').matchAll(/\S+#\S+/g)].map(([link]) => link);
  const joining = page === 'invite' ? readJoinLink(links[0] ?? '') : null;
  if (links.length === 1 && joining?.origin === APP && joining.invite !== null) return joining.invite;
  if (links.length !== 1 || !links[0]?.startsWith(`${APP}/${page}#`)) throw new Error(`Expected one link, got ${JSON.stringify(links)} in ${mail?.text}`);
  return links[0].slice(`${APP}/${page}#`.length);
}
/** The office, and links can be mailed. */
export async function linkOffice(more: Parameters<typeof office>[0] = {}) {
  const o = await office(more);
  await o.turnOn({ appAddress: APP });
  const { accounts, asked, post } = o.running.parts;
  const stranger = () => browser(o.running.url);
  return {
    ...o, accounts, stranger, /** The mail with a link that somebody can't go on without. */ last: () => o.fake.taken.at(-1),
    ask: (email: string) => stranger().send('POST', '/password/forgotten', { email }),
    /** What happens a little after the answer, without the wait. */
    async after() { asked.look(); await post.round(); },
    async forget(email: string) { await stranger().send('POST', '/password/forgotten', { email }); asked.look(); await post.round(); },
    setPassword: (secret: string, password: string) => stranger().send('POST', '/password/reset', { secret, password }),
    signIn: (email: string, password: string) => stranger().send('POST', '/session', { email, password }),
    /** Somebody with an account. */
    async person(name: string, password = PASSWORD): Promise<Id<'user'>> {
      const id = newId('user');
      accounts.data.users.add({ id, email: `${name.toLowerCase()}@example.com`, name, passwordHash: password === '' ? '' : await accounts.passwords.hash(password), createdAt: new Date(o.clock.ms).toISOString() });
      return id;
    },
    audit: (action = 'askNewPassword') => accounts.data.audit.read({ action }, 200).map(({ details, targetId, userId }) => ({ userId, targetId, ...details as { result?: string; reason?: string; way?: string } })),
    /** Everything in the database, as text. */
    stored(): string {
      const { db } = o.running.parts.store;
      return db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(({ name }) => JSON.stringify(db.prepare(`SELECT * FROM "${String(name)}"`).all().map((row) => Object.values(row).map((value) => (value instanceof Uint8Array ? Buffer.from(value).toString('latin1') : value))))).join('\n');
    },
  };
}
