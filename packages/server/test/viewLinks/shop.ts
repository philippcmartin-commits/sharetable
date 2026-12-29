import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { PASSWORD } from '../accounts/world.ts';
import type { Reply } from '../app/client.ts';
import { meant } from '../pages/meant.ts';
import { list, source, studio, when } from '../pages/studio.ts';

export type Shop = Awaited<ReturnType<typeof shop>>;
type Answer = Reply & { text: string };
type Rights = { mayChange?: boolean; mayDelete?: boolean };
const rightsIn = ({ mayChange, mayDelete }: Rights): Rights => ({ ...(mayChange === undefined ? {} : { mayChange }), ...(mayDelete === undefined ? {} : { mayDelete }) });
type Page = string | { pageId: string; extension: boolean };
/** In every name and value that nobody may learn by link. */
export const HIDDEN = 'Backroom';
const select = (...names: string[]) => ({ options: names.map((name) => ({ id: newId('option'), name, color: 'blue' })) });

/** A server with an interface for clients. Its list shows the jobs of "Harbour" with three fields; everything else about the base is hidden. */
export async function shop(more: Parameters<typeof studio>[0] = {}) {
  const s = await studio(more);
  const setting = (name: string, value: unknown): void => { s.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(name, JSON.stringify(value)); };
  setting('viewLinks', true);
  const clients = (await s.must('ada', 'POST', `${s.inBase}/tables`, { name: `${HIDDEN} clients`, fields: [{ name: 'Name', type: 'text', options: {} }, { name: `${HIDDEN} budget`, type: 'number', options: { precision: 0 } }] })).id as Id<'table'>;
  const [client, budget] = s.db.prepare('SELECT id FROM fields WHERE table_id = ? ORDER BY position').all(clients).map((row) => row['id']) as [Id<'field'>, Id<'field'>];
  const add = (name: string, type: string, options: object = {}) => s.field(s.tasks, name, type, options);
  const stage = await add('Stage', 'singleSelect', select('Drawing', 'Building', `${HIDDEN} lost to a rival`));
  const owner = await add(`${HIDDEN} client`, 'link', { tableId: clients });
  const files = await add('Files', 'attachment');
  const secretFiles = await add(`${HIDDEN} files`, 'attachment');
  const price = await add(`${HIDDEN} price`, 'number', { precision: 0 });
  const total = await add('Total', 'formula', { formula: `{${price}} * 2` });
  const upload = async (record: string, field: string, name: string): Promise<string> => {
    const form = new FormData();
    form.append('file', new Blob([`inside ${name}`]), name);
    const { id } = await s.must('ada', 'POST', `${s.records(s.tasks)}/${record}/fields/${field}/attachments`, form);
    await s.change(record, { [field]: [id] });
    return id;
  };
  const [harbour, tower] = [await s.add(clients, { [client]: 'Harbour', [budget]: 7770777 }), await s.add(clients, { [client]: `${HIDDEN} Tower`, [budget]: 8880888 })];
  const options = Object.fromEntries((JSON.parse(String(s.db.prepare('SELECT options FROM fields WHERE id = ?').get(stage)?.['options'])) as { options: { id: string; name: string }[] }).options.map(({ id, name }) => [name, id]));
  const job = (name: string, of: string, more: object = {}) => s.add(s.tasks, { [s.name]: name, [s.notes]: `${HIDDEN} note on ${name}`, [owner]: [of], [stage]: options['Drawing'], [price]: 21, ...more });
  const [roof, door] = [await job('Roof', harbour), await job('Door', harbour, { [stage]: options['Building'], [price]: 34 })];
  const other = await job(`${HIDDEN} job`, tower, { [stage]: options[`${HIDDEN} lost to a rival`] });
  const [plan, secretPlan, otherPlan] = [await upload(roof, files, 'plan.txt'), await upload(roof, secretFiles, `${HIDDEN}.txt`), await upload(other, files, `${HIDDEN} other.txt`)];
  const ofHarbour = when(owner, 'hasAnyOf', [harbour]);
  const shown = [s.name, stage, files, total];
  /** What the filter needs is in the list of fields, but isn't shown. */
  const jobs = (more: object = {}) => source(s.tasks, [...shown, { fieldId: owner, shown: false }], { filter: ofHarbour, ...more });
  const page = await s.page(list(jobs()), 'Jobs');
  const linksAt = `${s.inPortal}/view-links`;
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}): Promise<Answer> => {
    const answer = await fetch(`${s.running.url}/api/v1${path}`, { method: 'POST', body: JSON.stringify(body), headers: { origin: s.running.url, 'content-type': 'application/json', ...headers } });
    const text = await answer.text();
    const parsed = text ? JSON.parse(text) : undefined;
    return { status: answer.status, code: parsed?.error?.code, body: parsed, text };
  };
  const confirm = (who = 'ada') => s.must(who, 'POST', '/session/confirm', { password: PASSWORD });
  /** With what the window sends back after somebody has looked at these pages. A page that can't be looked at gets a version all the same, so that the server has to refuse it. */
  const seen = async (pages: Page[], who = 'ada', rights: Rights = {}) => {
    const wanted = pages.map((one) => (typeof one === 'string' ? { pageId: one } : one));
    const { body } = await s.send(who, 'POST', `${linksAt}/preview`, { pages: wanted, ...rights });
    return wanted.map((one) => ({ ...one, version: body?.versions?.find(({ pageId }: { pageId: string }) => pageId === one.pageId)?.version ?? 'none' }));
  };
  const make = async (pages: Page[] = [page], more: object = {}, who = 'ada') => {
    await confirm(who);
    return s.send(who, 'POST', linksAt, { name: `${HIDDEN} name of the link`, expiresAt: null, pages: await seen(pages, who, rightsIn(more)), ...more });
  };
  return {
    ...s, setting, clients, client, budget, stage, owner, files, secretFiles, price, total, harbour, tower, roof, door, other, plan, secretPlan, otherPlan, options, jobs, jobsPage: page, shown, linksAt, post, confirm, make, seen, upload,
    async linkTo(pages?: Parameters<typeof make>[0], more?: object): Promise<{ id: string; secret: string }> {
      const made = await make(pages, more);
      if (made.status !== 200) throw new Error(JSON.stringify(made.body));
      return made.body;
    },
    /** As somebody who manages access takes them away, so that what this means for links happens too. */
    async dropRules(): Promise<void> {
      for (const { id } of s.db.prepare('SELECT id FROM field_rules UNION SELECT id FROM record_rules').all()) {
        const { status } = await meant(({ open }) => s.send('ada', 'DELETE', `${s.inBase}/rules/${String(id)}${open ? `?open=${open.join(',')}` : ''}`));
        if (status !== 200) throw new Error('A rule stays');
      }
    },
    /** Then nobody has the interface and nothing else, and no change opens a table to such a person (`together.test.ts` is about that). */
    async withoutGuest(): Promise<void> { await s.must('ada', 'DELETE', `${s.inBase}/access/${String(s.db.prepare('SELECT id FROM role_grants WHERE principal_id = ?').get(s.people.get('guest') ?? '')?.['id'])}`); },
    links: async () => (await s.must('ada', 'GET', linksAt)).links,
    async update(id: string, changes: object, who = 'ada') { await confirm(who); return s.send(who, 'PATCH', `${linksAt}/${id}`, changes); },
    open: (secret: string, more: object = {}) => post('/view/open', { secret, ...more }),
    look: (secret: string, pageId: string = page, more: object = {}) => post('/view/page', { secret, pageId, ...more }),
    records: (secret: string, asked: object = {}, more: object = {}) => post('/view/records', { secret, pageId: page, tableId: s.tasks, asked, ...more }),
    record: (secret: string, recordId: string, more: object = {}) => post('/view/record', { secret, pageId: page, tableId: s.tasks, recordId, ...more }),
    async file(address: string) { const answer = await fetch(new URL(address, s.running.url)); return { status: answer.status, text: await answer.text(), headers: answer.headers }; },
  };
}
