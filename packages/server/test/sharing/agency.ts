import type { Id } from '@sharetable/shared';
import { OTHER_PASSWORD } from '../accounts/world.ts';
import { browser } from '../app/client.ts';
import type { Browser, Reply } from '../app/client.ts';
import { list, source, studio, when } from '../pages/studio.ts';

export type Agency = Awaited<ReturnType<typeof agency>>;
export const is = (fieldId: Id<'field'>, value: string) => when(fieldId, 'is', value);

/**
 * An invented agency with two clients, Acme and Bolt, who have projects, invoices for them, and a portal. Ada owns everything. Olga owns the base and
 * manages no people. Mona manages people and has nothing here.
 */
export async function agency() {
  const s = await studio();
  const text = (name: string) => ({ name, type: 'text', options: {} });
  const table = async (name: string, fields: object[]) => {
    const { id } = await s.must('ada', 'POST', `${s.inBase}/tables`, { name, fields });
    const ids = s.db.prepare('SELECT id FROM fields WHERE table_id = ? ORDER BY position').all(id).map((row) => row['id'] as Id<'field'>);
    return { id: id as Id<'table'>, fields: ids };
  };
  const projects = await table('Projects', [text('Title'), text('Client'), text('Notes'), { name: 'Files', type: 'attachment', options: {} }]);
  const invoices = await table('Invoices', [text('Number'), text('For'), { name: 'Sum', type: 'number', options: { precision: 0 } }]);
  const [title, client, notes, files] = projects.fields as [Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>];
  const [number, owner, sum] = invoices.fields as [Id<'field'>, Id<'field'>, Id<'field'>];
  const bills = await s.link(projects.id, invoices.id, 'Bills');
  await s.person('olga', 'owner');
  await s.person('mona', null);
  await s.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: s.people.get('mona') }, permission: 'users.manage' });
  await s.signIn('mona');
  const clients = new Map<string, Browser>();
  const sharing = `${s.inPortal}/sharing`;
  const share = (who: string, body: object): Promise<Reply> => s.send(who, 'POST', sharing, body);
  /** Whoever got this secret makes the account, and is then known by this name. */
  const accept = async (name: string, secret: string): Promise<Reply> => {
    const own = browser(s.running.url);
    const reply = await own.send('POST', '/invites/accept', { secret, name, password: OTHER_PASSWORD });
    if (reply.status === 200) clients.set(name, own);
    return reply;
  };
  const as = (name: string): Browser => { const own = clients.get(name); if (!own) throw new Error(`Nobody accepted as ${name}`); return own; };
  return {
    ...s, table, projects: projects.id, invoices: invoices.id, title, client, notes, files, number, owner, sum, bills, sharing, share, accept, as, clients,
    /** The page that everybody has: projects with files and the names of their invoices. */
    projectPage: (more: object = {}) => s.page(list(source(projects.id, [title, client, { fieldId: files, editable: true }, bills], { allowComments: true, ...more })), 'Projects'),
    asClient: (group: string, limits: object[] = [{ tableId: projects.id, records: is(client, group) }, { tableId: invoices.id, records: is(owner, group) }]) => ({ group: { name: group }, limits }),
    async invite(body: object, who = 'ada'): Promise<string> {
      const { status, body: got } = await share(who, body);
      if (status !== 200 || !got.invite) throw new Error(JSON.stringify(got));
      return got.invite.secret as string;
    },
    look: (secret: string): Promise<Reply> => browser(s.running.url).send('POST', '/invites/look', { secret }),
    rows: (sql: string): Record<string, unknown>[] => s.db.prepare(sql).all(),
  };
}
