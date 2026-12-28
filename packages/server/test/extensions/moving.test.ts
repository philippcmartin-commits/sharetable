import { beforeEach, describe, expect, it } from 'vitest';
import type { Id, MoveState } from '@sharetable/shared';
import { structureOf } from '../../src/data/moving/snapshots/state.ts';
import { purgeTrash } from '../../src/data/structure/purge.ts';
import { wizard } from '../moving/files/importing.ts';
import { workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

let w: Workshop;
let extension: Id<'extension'>;
beforeEach(async () => {
  w = await workshop();
  extension = await w.extension();
});
/** The one page and the one place of a base, for Ada. */
async function inside(baseId: string) {
  const { extensions } = await w.must('ada', 'GET', `/bases/${baseId}`);
  const place = await w.look(extensions[0].id, 'ada', `/bases/${baseId}/extension-places`);
  const { interfaces } = await w.must('ada', 'GET', `/bases/${baseId}/interfaces`);
  const page = await w.must('ada', 'GET', `/bases/${baseId}/interfaces/${interfaces[0].id}/pages/${interfaces[0].pages[0].id}/draft`);
  return { extensions, place, page };
}
const wanted = () => w.use(extension, undefined, { settings: { colour: 'red' } });

describe('a base with extensions', () => {
  beforeEach(async () => {
    await w.page({ ...w.extensionPage(extension), settings: { colour: 'red' } });
    await w.place(wanted(), 'Wall');
  });
  it('comes back from a snapshot with its page and its place, on tables of its own', async () => {
    const copy = await w.restore(await w.take());
    const { place, page, extensions } = await inside(copy);
    const table = await w.tableIn(copy, 'Tasks');
    expect(extensions).toMatchObject([{ name: 'Wall', version: 1 }]);
    for (const use of [place.use, page.config]) {
      expect(use).toMatchObject({ extensionId: extension, version: 1, settings: { colour: 'red' }, sources: [{ key: 'tasks', source: { tableId: table?.id }, fields: { title: [table?.fields[0]?.id] } }] });
    }
    expect([page.isPublished, place.problems, page.problems]).toEqual([true, [], []]);
    expect(place.id).not.toBe((await inside(w.base)).place.id);
  });
  it('comes to another workspace with empty places that keep what was chosen, and says so', async () => {
    const other = await w.elsewhere();
    const { id } = await w.must('ada', 'POST', `${w.inBase}/parcel`, {}) as MoveState;
    await w.settled();
    const answer = await fetch(`${w.running.url}/api/v1/moves/${id}/parcel`, { headers: { cookie: w.cookieOf('ada') } });
    const steps = wizard({ send: (method, path, body) => w.send('ada', method, path, body) }, other.workspaceId);
    const { path } = await steps.begin({ 'base.zip': Buffer.from(await answer.arrayBuffer()) });
    const { baseId } = await steps.start(path);
    const { place, page, extensions } = await inside(baseId!);
    expect(extensions).toMatchObject([{ name: 'Wall', version: null }]);
    for (const use of [place.use, page.config]) expect(use).toMatchObject({ extensionId: null, settings: { colour: 'red' }, sources: [{ key: 'tasks' }] });
    expect([page.isPublished, place.extension, page.extension]).toEqual([false, null, null]);
    expect(place.problems).toMatchObject([{ path: ['extensionId'] }]);
    const { left } = await steps.report(baseId!);
    expect(left.filter(({ why }) => why.startsWith('Its extension is not in this workspace')).map(({ what, where }) => [what, where]).sort()).toEqual([['other', 'Wall'], ['page', 'Portal / Page']]);
    expect(JSON.stringify(place)).not.toContain(extension);
  });
  it('is another state for snapshots when a place has changed', async () => {
    const state = () => structureOf(w.db, w.base as Id<'base'>);
    const before = state();
    await w.must('ada', 'PATCH', `${w.places}/${(await inside(w.base)).place.id}`, { name: 'Board' });
    expect(state()).not.toBe(before);
  });
  it('copies its page with the extension', async () => {
    const { page } = await inside(w.base);
    const copy = await w.must('ada', 'POST', `${w.inPortal}/pages/${page.id}/copy`);
    expect(copy).toMatchObject({ isPublished: false, extension: { version: 1 }, config: { extensionId: extension, sources: [{ key: 'tasks' }] } });
  });
});

describe('what is deleted for good', () => {
  const rows = (table: string): number => Number(w.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.['n']);
  const later = (days: number) => purgeTrash(w.db, w.clock.ms + days * 86_400_000, 30);
  it('takes extensions and places out of the trash after their time, versions with them', async () => {
    await w.must('ada', 'DELETE', `${w.places}/${await w.place(wanted())}`);
    await w.must('ada', 'DELETE', w.extensionAt(extension));
    await later(29);
    expect([rows('extensions'), rows('extension_versions'), rows('extension_places')]).toEqual([1, 1, 1]);
    await later(31);
    expect([rows('extensions'), rows('extension_versions'), rows('extension_places')]).toEqual([0, 0, 0]);
  });
  it('takes everything of a workspace along, and nothing of another one', async () => {
    const other = await w.elsewhere();
    const file = await w.must('ada', 'GET', `${w.extensionAt(extension)}/file`);
    const theirs = `/workspaces/${other.workspaceId}`;
    const added = await w.must('ada', 'POST', `${theirs}/extensions/file`, file);
    await w.must('ada', 'POST', `${theirs}/extensions/${added.id}/publish`, { ifRevision: added.revision });
    await w.must('ada', 'POST', `/bases/${other.baseId}/extension-places`, { name: 'x', use: w.use(added.id, []) });
    await w.must('ada', 'DELETE', theirs);
    expect((await w.send('ada', 'GET', `${theirs}/extensions`)).status).toBe(404);
    await later(31);
    expect(w.db.prepare('SELECT id FROM extensions').all()).toEqual([{ id: extension }]);
    expect([rows('extension_versions'), rows('extension_places')]).toEqual([1, 0]);
    expect(w.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
