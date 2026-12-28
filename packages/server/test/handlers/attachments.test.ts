import { request } from 'node:http';
import { expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import { baseId, p, tables } from '../records/fixture.ts';
import { PNG } from '../attachments/fixture.ts';
import { contentSite, formWith } from './contentSite.ts';
import type { ContentSite, Member } from './contentSite.ts';

const { projects } = tables;
async function start(): Promise<ContentSite & { ben: Member; house: string; files: string }> {
  const s = await contentSite();
  const house = s.create(projects, { [p.name]: 'House' });
  return { ...s, ben: await s.member('Bert', 'editor'), house, files: `${projects}/records/${house}/fields/${p.files}/attachments` };
}

it('a file goes up and comes back as a download through the address in the answer', async () => {
  const { ben, files } = await start();
  const up = await ben.send('POST', files, formWith(PNG, 'Übersicht (1).png', 'text/html'));
  expect(up).toMatchObject({ status: 200, body: { filename: 'Übersicht (1).png', type: 'image/png', size: PNG.length, url: `/api/v1/bases/${baseId}/tables/${files}/${up.body.id}` } });
  const down = await ben.send('GET', up.body.url);
  expect([down.status, down.text]).toEqual([200, PNG]);
  expect(Object.fromEntries(down.headers)).toMatchObject({
    'content-type': 'image/png', 'content-length': String(PNG.length), 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin',
    'content-disposition': `attachment; filename="_bersicht (1).png"; filename*=UTF-8''%C3%9Cbersicht%20%281%29.png`, 'content-security-policy': expect.stringMatching(/default-src 'none'.*sandbox/),
  });
});
it('HTML and SVG called .png come back as unknown data', async () => {
  const { ben, files } = await start();
  for (const content of ['<html><script>alert(1)</script>', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>']) {
    const { body } = await ben.send('POST', files, formWith(content, 'photo.png'));
    const down = await ben.send('GET', body.url);
    expect([down.headers.get('content-type'), down.headers.get('content-disposition')]).toEqual(['application/octet-stream', expect.stringMatching(/^attachment;/)]);
  }
});
it('a copied record has a file that opens at once, and asking twice with one key makes one copy', async () => {
  const { ben, files, house, onDisk } = await start();
  await ben.send('POST', files, formWith(PNG, 'plan.png'));
  const again = { ...ben.headers, 'content-type': 'application/json', 'idempotency-key': 'copy-1' };
  const ask = async (): Promise<any> => (await fetch(`${ben.headers['origin']}/api/v1/bases/${baseId}/tables/${projects}/records/duplicate`, { method: 'POST', headers: again, body: JSON.stringify({ ids: [house] }) })).json();
  const [first, second] = [await ask(), await ask()];
  expect(second.records).toEqual(first.records);
  const [file] = first.records[0].fields[p.files];
  expect((await ben.send('GET', file.url)).text).toBe(PNG);
  expect(onDisk()).toHaveLength(2);
});
it('a file may have the full size and not one byte more, and a much larger one still gets its answer', async () => {
  const { ben, files, onDisk } = await start();
  expect((await ben.send('POST', files, formWith('x'.repeat(1000), 'a'))).status).toBe(200);
  expect((await ben.send('POST', files, formWith('x'.repeat(1001), 'a'))).code).toBe('tooLarge');
  expect((await ben.send('POST', files, formWith('x'.repeat(5_000_000), 'a'))).code).toBe('tooLarge');
  expect(onDisk()).toHaveLength(1);
});
it('an upload larger than the rest of the storage gets its answer too', async () => {
  const { ben, files, limits, onDisk } = await start();
  Object.assign(limits, { fileBytes: 10_000_000, storageBytes: 50_000 });
  expect((await ben.send('POST', files, formWith('x'.repeat(5_000_000), 'a'))).code).toBe('tooLarge');
  expect((await ben.send('POST', files, formWith('x', 'a'))).status).toBe(200);
  expect(onDisk()).toHaveLength(1);
});
it('a request without a file is refused', async () => {
  const { ben, files } = await start();
  expect((await ben.send('POST', files, {})).code).toBe('invalidRequest');
  expect((await ben.send('POST', files, new FormData())).code).toBe('invalidRequest');
});
it('viewers read files, strangers find nothing', async () => {
  const { ben, files, member } = await start();
  const { url } = (await ben.send('POST', files, formWith(PNG, 'a.png'))).body;
  const [viewer, stranger] = [await member('Vera', 'viewer'), await member('Sam', null)];
  expect((await viewer.send('GET', url)).text).toBe(PNG);
  expect((await viewer.send('POST', files, formWith(PNG, 'a.png'))).code).toBe('notAllowed');
  expect((await stranger.send('GET', url)).code).toBe('notFound');
  expect((await stranger.send('POST', files, formWith(PNG, 'a.png'))).code).toBe('notFound');
});
it('a rule that hides the field works from the next request on', async () => {
  const { ben, files, w } = await start();
  const { url } = (await ben.send('POST', files, formWith(PNG, 'a.png'))).body;
  w.db.prepare("INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, 'user', ?, ?, 'hidden')").run(newId('rule'), ben.id, p.files);
  expect((await ben.send('GET', url)).code).toBe('notFound');
  expect((await ben.send('POST', files, formWith(PNG, 'a.png'))).code).toBe('notFound');
});

/** Sends the beginning of an upload and leaves the rest to the test. */
function slowUpload(port: number, ben: Member, files: string) {
  const answer = Promise.withResolvers<number | string>();
  const sending = request({ port, host: '127.0.0.1', method: 'POST', path: `/api/v1/bases/${baseId}/tables/${files}`, headers: { ...ben.headers, 'content-type': 'multipart/form-data; boundary=b', 'transfer-encoding': 'chunked' } }, (reply) => { reply.resume(); answer.resolve(reply.statusCode ?? 0); });
  sending.on('error', (error) => { answer.resolve(error.message); });
  sending.write('--b\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n\r\nthe beginning');
  return { sending, answer: answer.promise, end: () => sending.end(' and the end\r\n--b--\r\n') };
}
it('a connection that breaks leaves no file and no row', async () => {
  const { ben, files, port, onDisk, w, logs } = await start();
  const { sending } = slowUpload(port, ben, files);
  await vi.waitFor(() => { expect(onDisk()).toEqual([expect.stringMatching(/\.part$/)]); }, { timeout: 10_000 });
  sending.destroy();
  await vi.waitFor(() => { expect(onDisk()).toEqual([]); expect(logs).toHaveLength(1); }, { timeout: 10_000 });
  expect(w.db.prepare('SELECT count(*) AS n FROM attachments').get()).toEqual({ n: 0 });
  expect((await ben.send('POST', files, formWith(PNG, 'a.png'))).status).toBe(200);
});
it.each([
  ['the role is taken away', 'DELETE FROM role_grants WHERE principal_id = ?', 404], ['the account is suspended', "UPDATE users SET status = 'suspended' WHERE id = ?", 401],
  ['the person may only read', "UPDATE role_grants SET role = 'viewer' WHERE principal_id = ?", 403],
])('an upload is thrown away when %s while it runs', async (_, sql, status) => {
  const { ben, files, port, onDisk, w } = await start();
  const upload = slowUpload(port, ben, files);
  await vi.waitFor(() => { expect(onDisk()).toHaveLength(1); }, { timeout: 10_000 });
  w.db.prepare(sql).run(ben.id);
  upload.end();
  expect(await upload.answer).toBe(status);
  expect(onDisk()).toEqual([]);
});
