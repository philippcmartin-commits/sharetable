import { newId } from '@sharetable/shared';
import type { Id, ReadAttachment } from '@sharetable/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/api/ApiError.ts';
import { behindPage } from '../../src/api/door.ts';
import { enterByLink, leaveLink } from '../../src/api/linkDoor.ts';
import type { FileShown } from '../../src/extensions/frame/files/wireFiles.ts';
import { heldInBase, surroundingsOf } from '../../src/extensions/frame/held.ts';
import { wire } from '../../src/extensions/frame/wiring.ts';
import { renewFor } from '../../src/files/renewed.ts';
import { base, rec } from './fakeBase.ts';
import { place } from './openPlace.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
const drawing = vi.hoisted(() => ({ files: [] as string[], good: '/view/new' }));
// The server knows an address only for some minutes.
vi.mock('../../src/extensions/frame/files/draw.ts', async (load) => ({ ...await load<object>(), drawFile: async ({ url }: ReadAttachment) => {
  drawing.files.push(url);
  if (url !== drawing.good) throw new ApiError(url === '/view/busy' ? 'tooManyRequests' : 'notFound', 'No');
  return 'drawn';
} }));

const plan = (url: string, id: ReadAttachment['id'] = 'attPlan'): ReadAttachment => ({ id, filename: `${id}.png`, type: 'image/png', size: 1000, url });
const pageId = newId('page');
let handle: Id<'base'>;
let onDoubt: ReturnType<typeof vi.fn<() => void>>;
let asked: { url: string; body: Record<string, unknown> }[];
/** What the cell has now. null: the link is over. */
let cell: unknown;
beforeEach(() => {
  [drawing.files, asked, cell, onDoubt] = [[], [], [plan('/view/new'), plan('/view/other', 'attOther')], vi.fn<() => void>()];
  handle = enterByLink({ secret: 'a-secret-that-is-long-enough', pass: null, onDoubt });
  vi.stubGlobal('fetch', async (url: string, { body }: { body: string }) => {
    asked.push({ url, body: JSON.parse(body) as Record<string, unknown> });
    return cell === null ? Response.json({ error: { code: 'notFound', message: 'This link is closed' } }, { status: 404 }) : Response.json({ id: rec('open1'), number: 1, revision: 1, createdAt: '', readAt: 1, fields: { fldTitle: cell } });
  });
});
afterEach(() => { leaveLink(handle); vi.unstubAllGlobals(); });

function start(isByLink = true) {
  const inside = base(['record.read']);
  const id = isByLink ? behindPage({ baseId: handle, interfaceId: handle as string as Id<'interface'>, pageId, item: 2, isDraft: false }) : inside.id;
  // The server says of every field that it can't be changed, whatever was chosen for the page.
  const { tasks } = heldInBase({ ...inside, id }, place({ allowCreate: false, allowDelete: false }, [{ fieldId: 'fldTitle' }]));
  const [shown, opened]: [FileShown[], unknown[]] = [[], []];
  const held = { tasks: { ...tasks!, rules: null } };
  return { held, shown, opened, wiring: wire({ name: 'Board', held: () => held, onOpen: (...given) => { opened.push(given); }, onFile: (file) => { shown.push(file); } }) };
}
const at = (url: string) => ({ record: rec('open1'), fieldId: 'fldTitle', file: plan(url), all: [plan(url)] });
const said = (work: Promise<unknown>): Promise<unknown> => work.catch((error: Error) => error.message);

describe('a preview for somebody who has only a link', () => {
  it('is drawn with the address of the list as long as that is good', async () => {
    expect(await said(start().wiring.picture('tasks', at('/view/new')))).toBe('drawn');
    expect([drawing.files, asked]).toEqual([['/view/new'], []]);
  });
  it('gets a new address, for the same file at the same place, if the old one is over', async () => {
    expect(await said(start().wiring.picture('tasks', at('/view/old')))).toBe('drawn');
    expect(drawing.files).toEqual(['/view/old', '/view/new']);
    expect(asked).toEqual([{ url: '/api/v1/view/record', body: { secret: 'a-secret-that-is-long-enough', pageId, item: 2, tableId: 'tblTasks', recordId: rec('open1') } }]);
  });
  it('is asked for once more and not for ever', async () => {
    cell = [plan('/view/also-old')];
    expect(await said(start().wiring.picture('tasks', at('/view/old')))).not.toBe('drawn');
    expect(drawing.files).toEqual(['/view/old', '/view/also-old']);
  });
  it('is not there if the file has left its cell, and the link gets a doubt if nothing answers any more', async () => {
    cell = [plan('/view/new', 'attOther')];
    expect(await said(start().wiring.picture('tasks', at('/view/old')))).not.toBe('drawn');
    expect([drawing.files, onDoubt.mock.calls.length]).toEqual([['/view/old'], 0]);
    cell = null;
    expect(await said(start().wiring.picture('tasks', at('/view/old')))).not.toBe('drawn');
    expect([drawing.files, onDoubt.mock.calls.length]).toEqual([['/view/old', '/view/old'], 1]);
  });
  it('asks for no other address when something else went wrong, or for somebody with an account', async () => {
    expect(await said(start().wiring.picture('tasks', at('/view/busy')))).not.toBe('drawn');
    expect(await said(start(false).wiring.picture('tasks', at('/view/old')))).not.toBe('drawn');
    expect([drawing.files, asked]).toEqual([['/view/busy', '/view/old'], []]);
  });
});

describe('a file that is opened by link', () => {
  it('comes to the viewer with a way to a new address, and with an account it doesn\'t', async () => {
    const { wiring, shown } = start();
    wiring.openFile('tasks', at('/view/old'));
    await vi.waitFor(() => { expect(shown).toHaveLength(1); });
    expect(await shown[0]?.renew?.('attOther')).toMatchObject({ id: 'attOther', url: '/view/other' });
    const own = start(false);
    own.wiring.openFile('tasks', at('/plan'));
    await vi.waitFor(() => { expect(own.shown).toHaveLength(1); });
    expect(own.shown[0]?.renew).toBeUndefined();
  });
  it('says so if it isn\'t there any more', async () => {
    const renew = renewFor({ baseId: handle, tableId: 'tblTasks', recordId: rec('open1'), fieldId: 'fldTitle' });
    await expect(renew?.('attGone')).rejects.toThrow('This file can\'t be opened any more.');
    // As if the field were hidden now.
    await expect(renewFor({ baseId: handle, tableId: 'tblTasks', recordId: rec('open1'), fieldId: 'fldState' })?.('attPlan')).rejects.toThrow('This file can\'t be opened any more.');
  });
  it('is also found in a lookup', async () => {
    cell = [{ linkedRecordId: rec('ann'), value: [plan('/view/new')] }];
    expect(await renewFor({ baseId: handle, tableId: 'tblTasks', recordId: rec('open1'), fieldId: 'fldTitle' })?.('attPlan')).toMatchObject({ url: '/view/new' });
  });
});

it('an extension can find out beforehand that it may only read, and whatever it tries is refused without asking the server', async () => {
  const { held, wiring } = start();
  const manifest = { name: 'Board', description: '', needs: { settings: [], tables: [{ key: 'tasks', label: 'Tasks', may: ['create', 'update', 'delete'], fields: [] }] } } as unknown as Parameters<typeof surroundingsOf>[1];
  const told = surroundingsOf(held, manifest, { settings: {}, person: { id: '', name: '' }, theme: 'light', timeZone: 'UTC' });
  expect(told.tables['tasks']).toMatchObject({ may: [], fields: { title: [{ editable: false }] } });
  expect(await said(wiring.create('tasks', [{ fldTitle: 'x' }]))).toMatch(/can not be done here/);
  expect(await said(wiring.update('tasks', [{ id: rec('open1'), fields: { fldTitle: 'x' } }]))).toMatch(/can not be done here/);
  expect(await said(wiring.remove('tasks', [rec('open1')]))).toMatch(/can not be done here/);
  expect(asked).toEqual([]);
});
