import { expect, it } from 'vitest';
import { p, tables } from '../records/fixture.ts';
import { contentSite, formWith } from './contentSite.ts';

const { projects } = tables;
async function start(storageBytes: number) {
  const s = await contentSite();
  Object.assign(s.limits, { fileBytes: 10_000, storageBytes });
  const olga = await s.member('Olga', 'owner');
  const house = s.create(projects, { [p.name]: 'x'.repeat(5000) });
  const upload = (size: number) => olga.send('POST', `${projects}/records/${house}/fields/${p.files}/attachments`, formWith('x'.repeat(size), 'a'));
  const finished = async () => {
    const { id } = (await olga.send('POST', `${projects}/exports`, { viewId: null })).body;
    await s.exports.settled();
    return (await olga.send('GET', `${projects}/exports/${id}/state`)).body as { status: string; problem: string | null };
  };
  const stored = () => Number(s.w.db.prepare('SELECT (SELECT coalesce(sum(size), 0) FROM attachments) + (SELECT coalesce(sum(size), 0) FROM exports) AS n').get()?.['n']);
  return { ...s, olga, house, upload, finished, stored };
}

it('a finished export leaves less room for uploads, and the other way round', async () => {
  const s = await start(12_000);
  expect((await s.finished()).status).toBe('ready');
  expect((await s.upload(8000)).code).toBe('tooLarge');
  expect((await s.upload(5000)).status).toBe(200);
  expect(await s.finished()).toMatchObject({ status: 'failed', problem: 'tooLarge' });
  expect(s.stored()).toBeLessThanOrEqual(12_000);
});
it('an upload under way counts for an export that is being written', async () => {
  const s = await start(12_000);
  const { slots } = s;
  const slot = slots.take(s.w.db, 'someone', 9000, 12_000);
  expect(await s.finished()).toMatchObject({ status: 'failed', problem: 'tooLarge' });
  slot.done(0);
  expect((await s.finished()).status).toBe('ready');
});
it('an export that is being written counts for an upload', async () => {
  const s = await start(12_000);
  const written = Promise.withResolvers<void>();
  const goOn = Promise.withResolvers<void>();
  const { save } = s.exportFiles;
  s.exportFiles.save = async (...args) => { const saved = await save.apply(s.exportFiles, args); written.resolve(); await goOn.promise; return saved; };
  const exporting = s.finished();
  await written.promise;
  expect((await s.upload(8000)).code).toBe('tooLarge');
  goOn.resolve();
  expect((await exporting).status).toBe('ready');
  expect((await s.upload(8000)).code).toBe('tooLarge');
  expect((await s.upload(5000)).status).toBe(200);
});
