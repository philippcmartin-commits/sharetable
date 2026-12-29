import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { removeUnusedFiles } from '../../src/data/attachments/cleanUp.ts';
import { pixelsOf } from '../../src/data/looks/pixels.ts';
import { storedBytes } from '../../src/data/files/storage.ts';
import { refused } from '../automationApi/office.ts';
import { studio } from '../pages/studio.ts';
import type { Studio } from '../pages/studio.ts';
import { png, sentPicture } from './picture.ts';

const DAY = 86_400_000;
let s: Studio;
beforeAll(async () => { s = await studio(); }, 60_000);
afterAll(async () => { await s.running.stop(); });
const bring = (who: string, place: string, content?: Uint8Array<ArrayBuffer>, name?: string) => s.send(who, 'POST', `${s.inBase}/pictures?place=${place}`, sentPicture(content, name));
const picture = async (place: string = s.base): Promise<Id<'picture'>> => { const { status, body } = await bring('ada', place); if (status !== 200) throw new Error(JSON.stringify(body)); return body.id; };
const onDisk = (): number => { try { return readdirSync(join(s.folder, 'attachments'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).length; } catch { return 0; } };
const rows = (): string[] => s.db.prepare('SELECT id FROM pictures').all().map((row) => String(row['id']));

describe('what counts as a picture', () => {
  it('reads the size out of every kind', () => {
    const webp = (kind: string, rest: number[]) => Buffer.concat([Buffer.from(`RIFF\0\0\0\0WEBP${kind}\0\0\0\0`, 'latin1'), Buffer.from(rest)]);
    expect(pixelsOf(png(3, 5), 'image/png')).toEqual({ width: 3, height: 5 });
    expect(pixelsOf(Buffer.from('GIF89a\x07\x00\x09\x01', 'latin1'), 'image/gif')).toEqual({ width: 7, height: 265 });
    // With a part before the one that has the size.
    expect(pixelsOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, 1, 0, 0, 200, 3]), 'image/jpeg')).toEqual({ width: 200, height: 256 });
    expect(pixelsOf(webp('VP8X', [0, 0, 0, 0, 99, 0, 0, 49, 0, 0]), 'image/webp')).toEqual({ width: 100, height: 50 });
    expect(pixelsOf(webp('VP8 ', [0, 0, 0, 0x9d, 1, 0x2a, 64, 0, 32, 0]), 'image/webp')).toEqual({ width: 64, height: 32 });
    expect(pixelsOf(webp('VP8L', [0x2f, 0x0f, 0xc0, 0x01, 0]), 'image/webp')).toEqual({ width: 16, height: 8 });
  });
  it('takes nothing for a picture that ends too early or has no size', () => {
    for (const [bytes, type] of [[png().subarray(0, 18), 'image/png'], [Buffer.from('GIF89a'), 'image/gif'], [Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 0]), 'image/jpeg'], [Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg'],
      [Buffer.from('RIFF\0\0\0\0WEBPVP8X'), 'image/webp'], [Buffer.from('RIFF\0\0\0\0WEBPNOPE'), 'image/webp'], [png(1, 1, [0, 0, 0], { width: 0, height: 4 }), 'image/png'], [Buffer.from('%PDF-1.4'), 'application/pdf']] as const) {
      expect(pixelsOf(bytes, type)).toBeNull();
    }
  });
  it('refuses an SVG, another type under the name of a picture, one that is too large in bytes or pixels, and a damaged one', async () => {
    const before = [rows().length, onDisk()];
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await refused(bring('ada', s.base, svg, 'logo.svg'), 'invalidValue', /PNG, JPEG, WebP or GIF/);
    await refused(bring('ada', s.base, svg, 'logo.png'), 'invalidValue', /PNG, JPEG, WebP or GIF/);
    await refused(bring('ada', s.base, Buffer.from('%PDF-1.4 x'), 'logo.png'), 'invalidValue');
    await refused(bring('ada', s.base, Buffer.concat([png(), Buffer.alloc(2 * 1024 * 1024)])), 'tooLarge', /too large/);
    await refused(bring('ada', s.base, png(1, 1, [0, 0, 0], { width: 40_000, height: 40_000 })), 'invalidValue', /4096/);
    await refused(bring('ada', s.base, Buffer.from('\x89PNG\r\n\x1a\nno head at all', 'latin1')), 'invalidValue', /damaged/);
    expect([rows().length, onDisk()]).toEqual(before);
  });
});

describe('who may bring one, and who sees it', () => {
  it('follows the right to change the look there', async () => {
    for (const [who, role] of [['maker', 'creator'], ['writer', 'editor'], ['reader', 'viewer']] as const) await s.person(who, role);
    const answers = async (who: string): Promise<unknown[]> => { const all = []; for (const place of [s.base, s.portal, s.tasks]) all.push((await bring(who, place)).code ?? 'yes'); return all; };
    expect(await answers('maker')).toEqual(['yes', 'yes', 'yes']);
    // A view of their own, also a form, is something that everybody may make who reads the table.
    expect(await answers('writer')).toEqual(['notAllowed', 'notAllowed', 'yes']);
    expect(await answers('reader')).toEqual(['notAllowed', 'notAllowed', 'yes']);
    expect(await answers('guest')).toEqual(['notFound', 'notAllowed', 'notFound']);
    for (const place of ['appAAAAAAAAAAAAAA', 'itfAAAAAAAAAAAAAA', 'tblAAAAAAAAAAAAAA']) await refused(bring('ada', place), 'notFound');
  });
  it('gives people with an interface only what its looks show, and the name of the base to nobody new', async () => {
    const [ofBase, ofInterface, inForm] = [await picture(), await picture(s.portal), await picture(s.portal)];
    await s.must('ada', 'PATCH', s.inBase, { look: { accent: '#0a7d4b', logo: ofBase, icon: 'chart' } });
    await s.must('ada', 'PATCH', s.inPortal, { look: { banner: ofInterface } });
    const form = await s.draft({ type: 'form', tableId: s.tasks, title: '', intro: '', thanks: '', look: { logo: inForm }, fields: [{ fieldId: s.name, required: false, showIf: null, linkChoices: null }] });
    const get = async (who: string, id: string): Promise<string> => {
      const answer = await fetch(`${s.running.url}/api/v1${s.inBase}/pictures/${id}`, { headers: { cookie: s.cookieOf(who) } });
      const text = await answer.text();
      return answer.status === 200 ? 'yes' : JSON.parse(text).error.code;
    };
    expect(await get('reader', ofBase)).toBe('yes');
    expect(await get('guest', ofInterface)).toBe('yes');
    // Nobody published the page yet.
    for (const id of [ofBase, inForm, 'picAAAAAAAAAAAAAA']) expect(await get('guest', id)).toBe('notFound');
    await s.publish(form);
    expect(await get('guest', inForm)).toBe('yes');
    expect((await s.must('ada', 'GET', '/workspaces')).workspaces[0].bases[0].look).toEqual({ accent: '#0a7d4b', logo: ofBase, icon: 'chart' });
    expect(JSON.stringify(await s.must('guest', 'GET', '/workspaces'))).not.toContain(ofBase);
  });
  it('refuses a look with a picture that is not there, or of another base', async () => {
    const other = (await s.must('ada', 'POST', `/workspaces/${s.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
    const foreign = (await s.must('ada', 'POST', `/bases/${other}/pictures?place=${other}`, sentPicture())).id;
    for (const logo of [foreign, 'picAAAAAAAAAAAAAA']) {
      await refused(s.send('ada', 'PATCH', s.inBase, { look: { logo } }), 'invalidValue');
      await refused(s.send('ada', 'PATCH', s.inPortal, { look: { logo } }), 'invalidValue');
      const config = { type: 'form', title: '', intro: '', thanks: '', look: { logo }, fields: [] };
      await refused(s.send('ada', 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: 'Form', config }), 'invalidValue');
      await refused(s.send('ada', 'POST', `${s.inPortal}/pages`, { name: 'Form', draft: { ...config, tableId: s.tasks } }), 'invalidValue');
    }
  });
  it('refuses a colour that is none, and an address in place of a picture', async () => {
    for (const look of [{ accent: 'red' }, { accent: '#12345' }, { accent: '#123456; background: url(//x)' }, { background: 'url(//x)' }, { logo: 'https://example.com/a.png' }, { css: 'x' }]) {
      await refused(s.send('ada', 'PATCH', s.inPortal, { look }), 'invalidRequest');
    }
    await s.must('ada', 'PATCH', s.inPortal, { look: { accent: '#AABBCC', background: 'soft', corners: 'round', scheme: 'dark' }, navigation: 'top' });
    expect((await s.must('guest', 'GET', `${s.inBase}/interfaces`)).interfaces[0]).toMatchObject({ look: { background: 'soft', corners: 'round', scheme: 'dark' }, navigation: 'top' });
    await s.must('ada', 'PATCH', s.inPortal, { look: null, navigation: null });
    const [plain] = (await s.must('guest', 'GET', `${s.inBase}/interfaces`)).interfaces;
    expect([plain.look, plain.navigation]).toEqual([undefined, undefined]);
  });
});

it('takes a hundred of one person in a day, whether a look has them or not', async () => {
  const w = await studio();
  const at = `${w.inBase}/pictures?place=${w.base}`;
  const { id } = await w.must('ada', 'POST', at, sentPicture());
  await w.must('ada', 'PATCH', w.inBase, { look: { logo: id } });
  const row = w.db.prepare('SELECT * FROM pictures WHERE id = ?').get(id) as Record<string, string | number | null>;
  const names = Object.keys(row);
  const copy = w.db.prepare(`INSERT INTO pictures (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`);
  for (let i = 0; i < 99; i += 1) copy.run(...names.map((name) => (name === 'id' ? newId('picture') : name === 'storage_name' ? `${String(row[name])}${i}` : name === 'was_used' ? 1 : row[name] ?? null)));
  const { status, body } = await w.send('ada', 'POST', at, sentPicture());
  expect([status >= 400, body.error.message]).toEqual([true, expect.stringContaining('You have uploaded many pictures today')]);
  w.clock.ms += DAY + 1;
  await w.signIn('ada');
  await w.must('ada', 'POST', at, sentPicture());
  await w.running.stop();
}, 60_000);

it('counts in the storage, stays as long as a look has it, also in the trash, and goes a while after the last one', async () => {
  const w = await studio();
  const clean = () => removeUnusedFiles({ db: w.db, files: w.running.parts.files, nowMs: w.clock.ms, keepDays: 30 });
  const left = () => w.db.prepare('SELECT id FROM pictures ORDER BY id').all().map((row) => row['id']);
  const upload = async (place: string): Promise<string> => (await w.must('ada', 'POST', `${w.inBase}/pictures?place=${place}`, sentPicture())).id;
  const later = async (ms: number) => { w.clock.ms += ms; await clean(); await w.signIn('ada'); };
  expect(storedBytes(w.db)).toBe(0);
  const [inBase, inView, never] = [await upload(w.base), await upload(w.tasks), await upload(w.base)];
  expect(storedBytes(w.db)).toBe(3 * png().length);
  await w.must('ada', 'PATCH', w.inBase, { look: { logo: inBase } });
  const view = (await w.must('ada', 'POST', `${w.inBase}/tables/${w.tasks}/views`, { name: 'Form', config: { type: 'form', title: '', intro: '', thanks: '', look: { banner: inView }, fields: [] } })).id;
  await later(DAY + 1);
  expect(left()).toEqual([inBase, inView].sort());
  expect(left()).not.toContain(never);
  await w.must('ada', 'DELETE', `${w.inBase}/tables/${w.tasks}/views/${view}`);
  await w.must('ada', 'PATCH', w.inBase, { look: null });
  await later(0);
  await later(29 * DAY);
  expect(left()).toHaveLength(2);
  await later(2 * DAY);
  expect(left()).toEqual([inView]);
  w.db.prepare('DELETE FROM views WHERE id = ?').run(view);
  await later(0);
  await later(31 * DAY);
  expect([left(), storedBytes(w.db)]).toEqual([[], 0]);
  await w.running.stop();
}, 60_000);
