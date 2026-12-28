import { randomUUID } from 'node:crypto';
import { newId } from '@sharetable/shared';
import type { FilterGroup, FormConfig, FormField, FormView, Id, Operand, Operator } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import type { Reply } from '../app/client.ts';
import { office } from '../automationApi/office.ts';

export type House = Awaited<ReturnType<typeof house>>;
export type Kind = 'view' | 'page';
type FieldId = Id<'field'>;
type Values = Record<string, unknown>;

export const ask = (fieldId: FieldId, more: Partial<FormField> = {}): FormField => ({ fieldId, required: false, help: '', showIf: null, asked: true, linkChoices: null, ...more });
export const when = (fieldId: FieldId, operator: Operator, value?: Operand): FilterGroup => ({ match: 'all', items: [value === undefined ? { fieldId, operator } : { fieldId, operator, value }] });
const NONE = { title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false };
/** In names that nobody may learn by link. */
export const SECRET_WORD = 'Backstage';

/** A whole server with a base for forms: tasks that belong to projects. Strangers fill in forms from outside. */
export async function house() {
  const o = await office();
  const table = `${o.inBase}/tables/${o.tasks}`;
  const field = async (name: string, type: string, options: object = {}, tableId: string = o.tasks): Promise<FieldId> =>
    (await o.must('ada', 'POST', `${o.inBase}/tables/${tableId}/fields`, { name: `${SECRET_WORD} ${name}`, type, options })).id;
  const projects = (await o.must('ada', 'POST', `${o.inBase}/tables`, { name: `${SECRET_WORD} projects`, fields: [{ name: 'Title', type: 'text', options: {} }, { name: 'Stage', type: 'text', options: {} }] })).id as Id<'table'>;
  const [title, stage] = o.db.prepare('SELECT id FROM fields WHERE table_id = ? ORDER BY position').all(projects).map((row) => row['id']) as [FieldId, FieldId];
  const [red, green] = [newId('option'), newId('option')];
  const fields = {
    project: await field('project', 'link', { tableId: projects }), files: await field('files', 'attachment'), owner: await field('owner', 'singleUser'),
    done: await field('done', 'checkbox'), tags: await field('tags', 'multiSelect', { options: [{ id: red, name: 'Red', color: 'red' }, { id: green, name: 'Green', color: 'green' }] }),
    due: await field('due', 'date', { format: 'iso' }), stars: await field('stars', 'rating', { max: 5 }), number: await field('number', 'autonumber'),
  };
  const options = Object.fromEntries((JSON.parse(String(o.db.prepare('SELECT options FROM fields WHERE id = ?').get(o.status)?.['options'])) as { options: { id: string; name: string }[] }).options.map(({ id, name }) => [name, id])) as { Open: string; Done: string };
  const interfaceId = newId('interface');
  o.db.prepare("INSERT INTO interfaces (id, base_id, name, position, created_at) VALUES (?, ?, 'Portal', 1, 't')").run(interfaceId, o.base);
  const url = () => o.running.url;
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}): Promise<Reply & { text: string }> => {
    const isForm = body instanceof FormData;
    const answer = await fetch(`${url()}/api/v1${path}`, { method: 'POST', body: isForm ? body : typeof body === 'string' ? body : JSON.stringify(body), headers: { origin: url(), ...(isForm ? {} : { 'content-type': 'application/json' }), ...headers } });
    const text = await answer.text();
    const parsed = text ? JSON.parse(text) : undefined;
    return { status: answer.status, code: parsed?.error?.code, body: parsed, text };
  };
  const open = (secret: string) => post('/forms/open', { secret });
  const formOf = (id: string) => `${o.inBase}/forms/${id}`;
  const setting = (name: string, value: unknown): void => { o.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(name, JSON.stringify(value)); };
  // All strangers here have one address, and most tests are not about that.
  setting('formAnswersPerAddress', 100_000);
  const viewConfig = (questions: FormField[]) => ({ type: 'form', ...NONE, fields: questions });
  return {
    ...o, ...fields, viewConfig, setting, projects, title, stage, red, green, options, interfaceId, table, formOf, post, open,
    async form(kind: Kind, questions: FormField[], more: Partial<FormConfig> = {}): Promise<Id<'view'> | Id<'page'>> {
      const config = { type: 'form', ...NONE, ...more, fields: questions };
      if (kind === 'view') return (await o.must('ada', 'POST', `${table}/views`, { name: `${SECRET_WORD} form`, config })).id;
      const id = newId('page');
      const page = JSON.stringify({ ...config, tableId: o.tasks });
      o.db.prepare("INSERT INTO pages (id, interface_id, name, position, draft, published, created_at) VALUES (?, ?, 'Form', 1, ?, ?, 't')").run(id, interfaceId, page, page);
      return id;
    },
    /** As the builder saves it. For a page: its draft and what is published. */
    async change(id: string, questions: FormField[], more: Partial<FormConfig> = {}): Promise<void> {
      const config = { type: 'form', ...NONE, ...more, fields: questions };
      if (id.startsWith('viw')) { await o.must('ada', 'PUT', `${table}/views/${id}`, { config }); return; }
      const page = JSON.stringify({ ...config, tableId: o.tasks });
      o.db.prepare('UPDATE pages SET draft = ?, published = ? WHERE id = ?').run(page, page, id);
    },
    /** A role on the interface, and nothing in the base. */
    guest(userId: string, role: string): void {
      o.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'interface', ?, ?, 't')").run(newId('grant'), userId, interfaceId, role);
    },
    async publish(id: string, more: object = {}): Promise<{ id: string; secret: string }> {
      await o.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
      return o.must('ada', 'POST', `${formOf(id)}/links`, { name: 'Fair', ...more });
    },
    link: (id: string, linkId: string, changes: object) => o.must('ada', 'PATCH', `${formOf(id)}/links/${linkId}`, changes),
    links: async (id: string) => (await o.must('ada', 'GET', `${formOf(id)}/links`)).links,
    submit: (who: string, id: string, values: Values, key: string = randomUUID()) => o.send(who, 'POST', formOf(id), { key, values }),
    /** Opens the form, takes the time of a person, and sends it. */
    async fill(secret: string, values: Values, more: Record<string, unknown> = {}) {
      const { startedAt } = (await open(secret)).body;
      o.clock.ms += 20_000;
      return post('/forms/send', { secret, values, key: randomUUID(), startedAt, ...more });
    },
    async search(secret: string, fieldId: string, search: string) {
      const { startedAt } = (await open(secret)).body;
      return post('/forms/choices', { secret, fieldId, search, startedAt });
    },
    upload(secret: string, fieldId: string, content: string | Uint8Array<ArrayBuffer> = 'hello', name = 'note.txt') {
      return post(`/forms/files/${fieldId}`, fileForm(content, name), { 'x-form-secret': secret });
    },
    /** The cells of all tasks, oldest first. */
    cells: (): Values[] => o.db.prepare('SELECT cells FROM records WHERE table_id = ? AND deleted_at IS NULL ORDER BY number').all(o.tasks).map((row) => JSON.parse(String(row['cells']))),
    questionsOf: (view: FormView): string[] => view.questions.map((question) => question.fieldId),
    async makeProject(name: string, inStage = ''): Promise<Id<'record'>> { return o.add(projects, { [title]: name, [stage]: inStage }); },
  };
}
export function fileForm(content: string | Uint8Array<ArrayBuffer>, name = 'note.txt'): FormData {
  const form = new FormData();
  form.append('file', new Blob([content]), name);
  return form;
}
