import { DEFAULT_SCRIPT_LIMITS, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { fetcher } from '../../src/automation/scripts/fetch/fetch.ts';
import { ownFile } from '../../src/automation/scripts/fetch/ownFiles.ts';
import { deleteRecords } from '../../src/data/records/write.ts';
import { bytes, fileWorld, sent } from '../attachments/fixture.ts';
import { baseId, gate, p, tables } from '../records/fixture.ts';
import { scriptWorld } from './world.ts';

const SERVER = 'http://localhost:4300';
const actor = (base = baseId) => ({ kind: 'automation', automationId: newId('automation'), baseId: base, runId: newId('run'), depth: 1 }) as never;
async function office(fetches = 50) {
  const w = fileWorld();
  const [record, other] = w.create(tables.projects, {}, {}) as [Id<'record'>, Id<'record'>];
  const file = await w.upload(record, sent('a.png', '\x89PNG\r\n\x1a\nthe picture'));
  const fetchWith = (rights: Parameters<typeof gate>[0]) => {
    const fetch = fetcher({ baseId: 'app1', store: w.store, files: w.context.files, gate: gate({ actor: actor(), ...rights }), address: SERVER, allowed: [], limits: { ...DEFAULT_SCRIPT_LIMITS, fetches }, resolve: () => Promise.reject(new Error('Not looked up')) });
    return (url: string, method = 'GET') => fetch({ url, method, headers: [], bodyBase64: null, redirect: 'follow' }, new AbortController().signal);
  };
  const path = (more: { base?: string; table?: string; record?: string; field?: string; file?: string } = {}) =>
    `/api/v1/bases/${more.base ?? baseId}/tables/${more.table ?? tables.projects}/records/${more.record ?? record}/fields/${more.field ?? p.files}/attachments/${more.file ?? file}`;
  return { w, record, other, file, path, fetchWith, go: fetchWith({}) };
}
const GONE = 'This file does not exist any more, or it is not in this record.';
const SPECIAL = /is this computer, in the local network, or another special address/;

describe('files of records', () => {
  it('come from the disk, with the whole address or without the server', async () => {
    const { go, path } = await office();
    for (const url of [SERVER + path(), path(), `${SERVER}${path()}?download=1`]) {
      const answer = await go(url);
      expect(Buffer.from(answer.bodyBase64, 'base64').equals(bytes('\x89PNG\r\n\x1a\nthe picture'))).toBe(true);
      expect(answer).toMatchObject({ status: 200, redirected: false, headers: [['content-type', 'image/png'], ['content-length', '19']] });
    }
  });
  it('give one answer, whether they are missing, deleted, elsewhere or hidden', async () => {
    const { w, go, path, other, record, fetchWith } = await office();
    for (const url of [path({ file: newId('attachment') }), path({ record: other }), path({ record: newId('record') }), path({ field: p.name }), path({ field: newId('field') }), path({ table: tables.tasks }), path({ base: newId('base') })]) await expect(go(url), url).rejects.toThrow(GONE);
    await expect(fetchWith({ actor: actor(newId('base')) })(path())).rejects.toThrow(GONE);
    await expect(fetchWith({ fields: { [p.files]: 'hidden' } })(path())).rejects.toThrow(GONE);
    deleteRecords(w.store, w.all, { tableId: tables.projects, ids: [record] });
    await expect(go(path())).rejects.toThrow(GONE);
  });
  it('are the only thing of this server that a script reaches', async () => {
    const { go, path } = await office();
    for (const url of [`${SERVER}/api/v1/bases/${baseId}`, `${SERVER}${path()}/more`, `${SERVER}/`, `http://localhost:4301${path()}`, `http://127.0.0.1:4300${path()}`]) await expect(go(url), url).rejects.toThrow(SPECIAL);
    await expect(go(SERVER + path(), 'DELETE')).rejects.toThrow(SPECIAL);
  });
  it('are refused when they are larger than an answer may be', async () => {
    const { w, path } = await office();
    const own = { store: w.store, files: w.context.files, gate: gate({ actor: actor() }), address: SERVER };
    expect(await ownFile(new URL(SERVER + path()), 'GET', own, 19)).toMatchObject({ status: 200 });
    await expect(ownFile(new URL(SERVER + path()), 'GET', own, 18)).rejects.toThrow('the most a script can load at once');
  });
  it('count as a fetch', async () => {
    const { go, path } = await office(1);
    await go(path());
    await expect(go(path())).rejects.toThrow('can use “fetch” 1 times');
  });
});
it('a script gets addresses of files that its own fetch understands', async () => {
  const files = fileWorld();
  const w = scriptWorld({ files: files.context.files });
  const [record] = w.create(tables.projects, {}) as [Id<'record'>];
  const { uploadAttachment } = await import('../../src/data/attachments/upload.ts');
  await uploadAttachment({ ...files.context, store: w.store }, () => w.all, { tableId: tables.projects, recordId: record, fieldId: p.files }, sent(), (id) => `/files/${id}`);
  const run = await w.script(`const [{ cells }] = await select({ tableId: "${tables.projects}", fieldIds: ["${p.files}"] }); const { url } = cells["${p.files}"][0]; output("url", url);
    output("type", (await call("fetch", { url, method: "GET", headers: [], bodyBase64: null, redirect: "follow" })).headers[0][1]);`);
  expect(run).toMatchObject({ error: null, output: { url: expect.stringMatching(/^http:\/\/localhost:4300\/api\/v1\/bases\//), type: 'image/png' } });
});
