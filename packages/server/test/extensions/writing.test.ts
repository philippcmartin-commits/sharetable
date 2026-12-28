import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ExtensionFiles, Id } from '@sharetable/shared';
import { publishExtension, updateExtension } from '../../src/data/extensions/extensions.ts';
import { refused } from '../automationApi/office.ts';
import { filesWith, TASKS, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

let w: Workshop;
beforeEach(async () => { w = await workshop(); });
const plain = filesWith({ tables: [], settings: [] });
const file = (path: string, text = '') => ({ path, text });
const codeIn = ({ files }: { files: ExtensionFiles }) => files.find((one) => one.path === 'App.tsx')?.text;

describe('writing extensions', () => {
  it('begins with something that can be published, and says what has changed since', async () => {
    const made = await w.must('ada', 'POST', w.written, { name: 'Board' });
    expect(made).toMatchObject({ name: 'Board', newest: null, hasChanges: true, usedIn: 0, changedBy: { name: 'Ada' } });
    const first = await w.must('ada', 'POST', `${w.extensionAt(made.id)}/publish`, { ifRevision: made.revision });
    expect(first).toMatchObject({ newest: 1, hasChanges: false });
    expect(await w.saveFiles(made.id, plain)).toMatchObject({ newest: 1, hasChanges: true, files: plain });
    expect((await w.must('ada', 'GET', w.written)).extensions).toMatchObject([{ id: made.id, newest: 1, hasChanges: true }]);
  });
  it('keeps the draft of somebody else: files need the revision that was seen', async () => {
    const id = await w.extension();
    const { revision } = await w.readExtension(id);
    await w.saveFiles(id, plain);
    await refused(w.send('ada', 'PATCH', w.extensionAt(id), { files: plain, ifRevision: revision }), 'conflict');
    await refused(w.send('ada', 'PATCH', w.extensionAt(id), { files: plain }), 'invalidRequest');
    await refused(w.send('ada', 'POST', `${w.extensionAt(id)}/publish`, { ifRevision: revision }), 'conflict');
    await refused(w.send('ada', 'POST', `${w.extensionAt(id)}/versions/1/draft`, { ifRevision: revision }), 'conflict');
    expect(await w.readExtension(id)).toMatchObject({ files: plain, newest: 1 });
  });
  it('a version never changes, and an old one can be the draft again', async () => {
    const id = await w.extension({ tables: [TASKS] }, 'Board', 'const first = 1;');
    await w.release(id, filesWith({}, 'const second = 2;'), 'Better');
    const version = (number: number) => w.must('ada', 'GET', `${w.extensionAt(id)}/versions/${number}`);
    expect(codeIn(await version(1))).toBe('const first = 1;');
    expect((await w.must('ada', 'GET', `${w.extensionAt(id)}/versions`)).versions).toMatchObject([{ version: 2, note: 'Better', publishedBy: { name: 'Ada' } }, { version: 1 }]);
    const { revision } = await w.readExtension(id);
    const back = await w.must('ada', 'POST', `${w.extensionAt(id)}/versions/1/draft`, { ifRevision: revision });
    expect(back).toMatchObject({ newest: 2, hasChanges: true });
    expect(codeIn(back)).toBe('const first = 1;');
    expect(codeIn(await version(2))).toBe('const second = 2;');
    expect(() => w.db.prepare("UPDATE extension_versions SET code = 'other'").run()).toThrow(/never changes/);
    await refused(w.send('ada', 'GET', `${w.extensionAt(id)}/versions/3`), 'notFound');
  });
  it('previews the stored draft, and publishes nothing that cannot be translated', async () => {
    const id = await w.extension();
    expect(await w.must('ada', 'POST', `${w.extensionAt(id)}/preview`)).toMatchObject({ ok: true, manifest: { name: 'Board' } });
    const broken = await w.saveFiles(id, plain.map((one) => (one.path === 'extension.json' ? { ...one, text: '\n{ x' } : one)));
    expect(await w.must('ada', 'POST', `${w.extensionAt(id)}/preview`)).toMatchObject({ ok: false, problems: [{ file: 'extension.json', line: 2 }] });
    await refused(w.send('ada', 'POST', `${w.extensionAt(id)}/publish`, { ifRevision: broken.revision }), 'invalidValue', /extension\.json, line 2/);
    expect(await w.readExtension(id)).toMatchObject({ newest: 1 });
  });
  it('asks again after translating whether the person still may, and whether the draft is still the same', async () => {
    const id = await w.extension();
    const { revision } = await w.saveFiles(id, plain);
    const writing = { db: w.db, now: () => '2026-12-14T09:00:00.000Z', workspaceId: w.workspaceId as Id<'workspace'>, userId: w.db.prepare('SELECT id FROM users WHERE name = ?').get('Ada')?.['id'] as Id<'user'> };
    const publish = (stillMay: () => void) => publishExtension(writing, id, { ifRevision: revision, note: '' }, { stillMay, made: () => undefined });
    await expect(publish(() => { throw new Error('not any more'); })).rejects.toThrow('not any more');
    await expect(publish(() => { updateExtension(writing, id, { files: filesWith({}, 'const other = 1;'), ifRevision: revision }); })).rejects.toMatchObject({ code: 'conflict' });
    expect(await w.readExtension(id)).toMatchObject({ newest: 1 });
  });
  it.each([
    ['a path that leads out', [file('../App.tsx')]], ['an absolute path', [file('/App.tsx')]], ['another ending', [file('run.exe')]], ['a hidden file', [file('.env.json')]], ['a drive', [file('C:\\a.ts')]],
    ['too many', Array.from({ length: 101 }, (_, index) => file(`a${index}.ts`))], ['too much', [file('a.ts', 'ä'.repeat(1_000_001))]], ['two of the same name', [file('A.ts'), file('a.ts')]],
  ])('refuses files with %s', async (_what, files) => {
    const id = await w.extension();
    const { revision } = await w.readExtension(id);
    await refused(w.send('ada', 'PATCH', w.extensionAt(id), { files, ifRevision: revision }), 'invalidRequest');
  });
  it('goes to the trash and comes back with its versions, and in the end is gone for good', async () => {
    const id = await w.extension();
    const place = await w.place(w.use(id));
    await w.must('ada', 'DELETE', w.extensionAt(id));
    expect(await w.must('ada', 'GET', w.written)).toMatchObject({ extensions: [], trash: [{ id, name: 'Board' }] });
    await refused(w.send('ada', 'GET', w.extensionAt(id)), 'notFound');
    expect(await w.look(place)).toMatchObject({ extension: null, problems: [{ path: ['extensionId'] }] });
    await refused(w.send('ada', 'GET', `${w.places}/${place}/code`), 'notFound');
    await w.must('ada', 'POST', `${w.extensionAt(id)}/restore`);
    expect(await w.look(place)).toMatchObject({ extension: { name: 'Board', version: 1 }, problems: [] });
    await refused(w.send('ada', 'POST', `${w.extensionAt(id)}/restore`), 'notFound');
  });
  it('saves one as a file, which arrives elsewhere as a draft', async () => {
    const id = await w.extension();
    const file = await w.must('ada', 'GET', `${w.extensionAt(id)}/file`);
    expect(Object.keys(file).sort()).toEqual(['description', 'files', 'format', 'name', 'version']);
    const other = await w.elsewhere();
    const added = await w.must('ada', 'POST', `/workspaces/${other.workspaceId}/extensions/file`, file);
    expect(added).toMatchObject({ name: 'Board', newest: null, files: file.files });
    expect((await w.must('ada', 'GET', `/bases/${other.baseId}/extensions`)).extensions).toEqual([]);
    await refused(w.send('ada', 'POST', `/bases/${other.baseId}/extension-places`, { name: 'x', use: w.use(added.id, []) }), 'invalidValue');
    await refused(w.send('ada', 'POST', `${w.written}/file`, { ...file, version: 2 }), 'invalidRequest');
  });
});

describe('who writes extensions', () => {
  it('is somebody with the permission on the workspace, and nobody by a role on a base', async () => {
    const id = await w.extension();
    const eve = await w.person('eve', 'owner').then(() => w.people.get('eve'));
    await w.must('ada', 'PUT', `${w.inBase}/permissions`, { principal: { type: 'user', id: eve }, scope: { level: 'base', id: w.base }, permission: 'extension.edit' });
    await w.signIn('eve');
    await refused(w.send('eve', 'GET', w.written), 'notFound');
    await w.inWorkspace('eve', 'creator');
    await w.signIn('eve');
    await refused(w.send('eve', 'GET', w.extensionAt(id)), 'notAllowed');
    await w.must('ada', 'PUT', `/workspaces/${w.workspaceId}/permissions`, { principal: { type: 'user', id: eve }, scope: { level: 'workspace', id: w.workspaceId }, permission: 'extension.edit' });
    await w.signIn('eve');
    expect(await w.readExtension(id, 'eve')).toMatchObject({ id });
  });
  it('is no token, also not one that writes scripts', async () => {
    const id = await w.extension();
    const { secret } = await w.must('ada', 'POST', '/me/tokens', { name: 'Tool', canWrite: true, canWriteScripts: true, baseIds: [w.base] });
    for (const [method, path] of [['GET', w.written], ['GET', w.extensionAt(id)], ['POST', `${w.extensionAt(id)}/preview`], ['GET', `${w.inBase}/extensions`]]) {
      const answer = await fetch(`${w.running.url}/api/v1${path}`, { method: method as string, headers: { authorization: `Bearer ${secret}` } });
      expect(answer.status, path).toBe(403);
    }
    // Not only because these routes take none: it has not got the right at all.
    const base = await fetch(`${w.running.url}/api/v1${w.inBase}`, { headers: { authorization: `Bearer ${secret}` } }).then((answer) => answer.json()) as { permissions: string[] };
    expect(base.permissions).toContain('script.edit');
    expect(base.permissions).not.toContain('extension.edit');
  });
  it('finds nothing of another workspace, whatever the address says', async () => {
    const id = await w.extension();
    const other = await w.elsewhere();
    const there = `/workspaces/${other.workspaceId}/extensions/${id}`;
    const never = `/workspaces/${other.workspaceId}/extensions/${newId('extension')}`;
    const tries = [['GET', ''], ['PATCH', '', { name: 'Mine' }], ['POST', '/preview'], ['POST', '/publish', { ifRevision: '2' }], ['GET', '/versions'], ['GET', '/versions/1'], ['POST', '/versions/1/draft', { ifRevision: '2' }], ['GET', '/file'],
      ['DELETE', ''], ['POST', '/restore']] as [string, string, unknown?][];
    for (const [method, end, body] of tries) {
      const [one, none] = [await w.send('ada', method, there + end, body), await w.send('ada', method, never + end, body)];
      expect({ ...one, body: one.body.error.message }, `${method} ${end}`).toEqual({ ...none, body: none.body.error.message });
      expect(one.status).toBe(404);
    }
    await refused(w.send('ada', 'GET', `/bases/${other.baseId}/extensions/${id}`), 'notFound');
    expect(await w.readExtension(id)).toMatchObject({ name: 'Board', newest: 1 });
  });
});

it('whoever builds in a base sees what is published, without its author and its files', async () => {
  const id = await w.extension();
  await w.must('ada', 'POST', w.written, { name: 'Never published' });
  await w.person('cleo', 'creator');
  await w.person('vera', 'viewer');
  const { extensions } = await w.must('cleo', 'GET', `${w.inBase}/extensions`);
  expect(extensions).toEqual([{ id, name: 'Board', description: '', newest: 1, manifest: expect.objectContaining({ name: 'Board' }) }]);
  const one = await w.must('cleo', 'GET', `${w.inBase}/extensions/${id}`);
  expect(one.versions).toMatchObject([{ version: 1, manifest: { needs: { tables: [{ key: 'tasks' }] } } }]);
  expect(JSON.stringify([extensions, one])).not.toMatch(/Ada|index\.tsx|publishedBy/);
  await refused(w.send('vera', 'GET', `${w.inBase}/extensions`), 'notAllowed');
  await refused(w.send('guest', 'GET', `${w.inBase}/extensions`), 'notFound');
  await w.role('guest', 'interface', w.portal, 'owner');
  await refused(w.send('guest', 'GET', `${w.inBase}/extensions/${id}`), 'notFound');
  // With one table that they can open they can connect it.
  await w.role('guest', 'table', w.tasks, 'viewer');
  expect((await w.must('guest', 'GET', `${w.inBase}/extensions`)).extensions).toHaveLength(1);
  await w.role('guest', 'interface', w.portal, 'viewer');
  await refused(w.send('guest', 'GET', `${w.inBase}/extensions`), 'notFound');
  await w.role('vera', 'interface', w.portal, 'creator');
  expect((await w.must('vera', 'GET', `${w.inBase}/extensions`)).extensions).toHaveLength(1);
});
