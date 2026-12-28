import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { LogEntry } from '../../src/http/ports.ts';
import { LINES_PER_MINUTE, RequestLog } from '../../src/http/requestLog.ts';

let written: LogEntry[];
let log: RequestLog;
const [ada, ben] = [newId('user'), newId('user')];
const line = (userId: typeof ada | null, status = 401, error?: string) => ({ requestId: 'r', route: 'x', status, ms: 1, userId, ...(error ? { error } : {}) });
const times = (count: number, work: () => void): void => { for (let n = 0; n < count; n += 1) work(); };
beforeEach(() => { vi.useFakeTimers(); written = []; log = new RequestLog((entry) => written.push(entry), () => 0); });
afterEach(() => { log.close(); vi.useRealTimers(); });

it('a flood of strangers becomes a number of lines and one that counts the rest', () => {
  times(5000, () => { log.add(line(null, 401)); });
  times(3, () => { log.add(line(null, 429)); });
  expect(written).toHaveLength(LINES_PER_MINUTE.nobody);
  vi.advanceTimersByTime(60_000);
  expect(written).toHaveLength(LINES_PER_MINUTE.nobody + 1);
  expect(written.at(-1)).toMatchObject({ userId: null, notWritten: { 401: 5000 - LINES_PER_MINUTE.nobody, 429: 3 } });
  log.add(line(null));
  expect(written).toHaveLength(LINES_PER_MINUTE.nobody + 2);
  // Nothing was left out in this minute, so there is nothing to say.
  vi.advanceTimersByTime(60_000);
  expect(written).toHaveLength(LINES_PER_MINUTE.nobody + 2);
});
it('a flood of one person or of strangers hides neither the others nor errors', () => {
  times(1000, () => { log.add(line(null)); log.add(line(ada, 200)); });
  written = [];
  log.add(line(ben, 200));
  log.add(line(null, 500, 'Error: stack'));
  log.add(line(ada, 500, 'Error: stack'));
  expect(written.map(({ userId, status }) => [userId, status])).toEqual([[ben, 200], [null, 500], [ada, 500]]);
});
it('the same error again and again is limited too, and what was only counted is written at the end', () => {
  times(500, () => { log.add(line(ada, 500, 'Error: stack')); });
  expect(written).toHaveLength(LINES_PER_MINUTE.errors);
  log.close();
  expect(written.at(-1)).toMatchObject({ notWritten: { 500: 500 - LINES_PER_MINUTE.errors } });
});
