import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_BATCH } from '@sharetable/shared';
import type { ImportRow, Target } from '../../src/importing/columns.ts';
import { importBatches } from '../../src/importing/sendBatches.ts';
import type { ImportProgress } from '../../src/importing/sendBatches.ts';
import { senderFor } from '../../src/importing/sendToServer.ts';
import { FakeImportServer } from './fakeImportServer.ts';

let server: FakeImportServer;
const targets: Target[] = [{ column: 0, fieldId: 'fldName' }];
const makeRows = (values: readonly string[]): ImportRow[] => values.map((value, index) => ({ index, values: [value] }));
const send = () => senderFor('appA', 'tblA', targets);
afterEach(() => { vi.unstubAllGlobals(); });

describe('importing rows in batches', () => {
  it('splits a refused batch until it finds the refused rows', async () => {
    server = new FakeImportServer();
    server.refuse = (fields) => (fields['fldName']?.startsWith('bad') === true ? 'This text is not a number' : null);
    const rows = makeRows(['ok1', 'bad1', 'ok2', 'bad2', 'ok3']);
    const askResume = vi.fn(() => Promise.resolve(true));
    const inside: string[] = [];
    const result = await importBatches({ rows, send: send(), runKey: 'run1', askResume, shouldStop: () => false, onCreated: (some) => { inside.push(...some.map(({ values }) => values[0]!)); } });
    expect(inside).toEqual(['ok1', 'ok2', 'ok3']);
    expect(result).toEqual({
      created: 3,
      leftOut: [
        { values: ['bad1'], reason: 'This text is not a number' },
        { values: ['bad2'], reason: 'This text is not a number' },
      ],
      stopped: false,
      total: 5,
    });
    expect(server.rows.map((fields) => fields['fldName'])).toEqual(['ok1', 'ok2', 'ok3']);
    expect(server.requests[0]?.rows).toHaveLength(5);
    expect(server.requests.every(({ key }) => key?.startsWith('run1:') === true)).toBe(true);
    expect(askResume).not.toHaveBeenCalled();
  });

  it('sends at most MAX_BATCH rows in one request, one after the other', async () => {
    server = new FakeImportServer();
    const rows = makeRows(Array.from({ length: 120 }, (_, index) => `v${index}`));
    const askResume = vi.fn(() => Promise.resolve(true));
    const result = await importBatches({ rows, send: send(), runKey: 'run2', askResume, shouldStop: () => false });
    expect(result.created).toBe(120);
    expect(result.leftOut).toEqual([]);
    expect(result.stopped).toBe(false);
    expect(result.total).toBe(120);
    expect(server.requests.map(({ rows: batch }) => batch.length)).toEqual([MAX_BATCH, MAX_BATCH, 20]);
    expect(new Set(server.requests.map(({ key }) => key)).size).toBe(3);
    expect(server.requests.every(({ url, convertText }) => url.endsWith('/api/v1/bases/appA/tables/tblA/records') && convertText)).toBe(true);
    expect(server.rows).toHaveLength(120);
    expect(askResume).not.toHaveBeenCalled();
  });

  it('stops in the middle when asked', async () => {
    server = new FakeImportServer();
    const rows = makeRows(Array.from({ length: 120 }, (_, index) => `v${index}`));
    const askResume = vi.fn(() => Promise.resolve(true));
    const result = await importBatches({
      rows, send: send(), runKey: 'run3', askResume, shouldStop: () => server.rows.length >= MAX_BATCH,
    });
    expect(result.created).toBe(MAX_BATCH);
    expect(result.stopped).toBe(true);
    expect(result.leftOut).toHaveLength(70);
    expect(new Set(result.leftOut.map(({ reason }) => reason))).toEqual(new Set(['The import was stopped before this row was sent.']));
    expect(result.leftOut[0]?.values).toEqual([`v${MAX_BATCH}`]);
    expect(server.rows).toHaveLength(MAX_BATCH);
    expect(server.requests).toHaveLength(1);
    expect(askResume).not.toHaveBeenCalled();
  });

  it('pauses on an error once and goes on with the same key', async () => {
    server = new FakeImportServer();
    server.failBefore = { code: 'serverError', message: 'The server stopped.' };
    const rows = makeRows(['a', 'b', 'c']);
    const messages: string[] = [];
    const askResume = vi.fn((error: unknown) => {
      messages.push(error instanceof Error ? error.message : '');
      return Promise.resolve(true);
    });
    const result = await importBatches({ rows, send: send(), runKey: 'run4', askResume, shouldStop: () => false });
    expect(result).toEqual({ created: 3, leftOut: [], stopped: false, total: 3 });
    expect(messages).toEqual(['The server stopped.']);
    expect(askResume).toHaveBeenCalledOnce();
    expect(server.requests).toHaveLength(2);
    expect(server.requests[0]?.key).toBe(server.requests[1]?.key);
    expect(server.rows.map((fields) => fields['fldName'])).toEqual(['a', 'b', 'c']);
  });

  it('leaves the rest out when stopped while paused', async () => {
    server = new FakeImportServer();
    server.failBefore = { code: 'serverError', message: 'The server stopped.' };
    const rows = makeRows(['a', 'b', 'c']);
    const askResume = vi.fn(() => Promise.resolve(false));
    const result = await importBatches({ rows, send: send(), runKey: 'run5', askResume, shouldStop: () => false });
    expect(result.created).toBe(0);
    expect(result.stopped).toBe(true);
    expect(result.leftOut).toEqual([
      { values: ['a'], reason: 'The import was stopped before this row was sent.' },
      { values: ['b'], reason: 'The import was stopped before this row was sent.' },
      { values: ['c'], reason: 'The import was stopped before this row was sent.' },
    ]);
    expect(server.rows).toEqual([]);
    expect(server.requests).toHaveLength(1);
    expect(askResume).toHaveBeenCalledOnce();
  });

  it('does not import twice when an answer was lost after the server saved it', async () => {
    server = new FakeImportServer();
    server.loseAnswerOnce = true;
    const rows = makeRows(['a', 'b', 'c', 'd']);
    const messages: string[] = [];
    const askResume = vi.fn((error: unknown) => {
      messages.push(error instanceof Error ? error.message : '');
      return Promise.resolve(true);
    });
    const result = await importBatches({ rows, send: send(), runKey: 'run6', askResume, shouldStop: () => false });
    expect(result).toEqual({ created: 4, leftOut: [], stopped: false, total: 4 });
    expect(messages).toEqual(['The server cannot be reached.']);
    expect(server.requests).toHaveLength(2);
    expect(server.requests[0]?.key).toBe(server.requests[1]?.key);
    expect(server.rows.map((fields) => fields['fldName'])).toEqual(['a', 'b', 'c', 'd']);
    expect(server.keys.size).toBe(1);
  });

  it('reports progress and keeps rows left out before the import', async () => {
    server = new FakeImportServer();
    const rows = makeRows(['a', 'b']);
    const before = [{ values: ['long', 'extra'], reason: 'This row has 2 values but the file has 1 columns.' }];
    const progress: ImportProgress[] = [];
    const result = await importBatches({
      rows, before, send: send(), runKey: 'run7',
      askResume: () => Promise.resolve(true), shouldStop: () => false,
      onProgress: (value) => { progress.push(value); },
    });
    expect(result.created).toBe(2);
    expect(result.leftOut).toEqual(before);
    expect(result.total).toBe(3);
    expect(progress[0]).toEqual({ done: 1, created: 0, leftOut: 1, total: 3 });
    expect(progress.at(-1)).toEqual({ done: 3, created: 2, leftOut: 1, total: 3 });
  });

  it('handles no rows to send', async () => {
    server = new FakeImportServer();
    const result = await importBatches({
      rows: [], send: send(), runKey: 'run8',
      askResume: () => Promise.resolve(true), shouldStop: () => false,
    });
    expect(result).toEqual({ created: 0, leftOut: [], stopped: false, total: 0 });
    expect(server.requests).toEqual([]);
  });
});
