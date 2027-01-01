import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClickState, Id } from '@toastable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { Clicks, STAYS_MS } from '../../src/clicks/Clicks.ts';

const place = { baseId: 'appA', tableId: 'tblA', recordId: 'recA', fieldId: 'fldA' } as { baseId: Id<'base'>; tableId: Id<'table'>; recordId: Id<'record'>; fieldId: Id<'field'> };
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
function open(refusal: Error | null, ...answers: (ClickState['status'] | Error)[]) {
  const sent: string[] = [];
  const told: string[] = [];
  const clicks = new Clicks({
    click: ({ recordId }) => { sent.push(recordId); return refusal ? Promise.reject(refusal) : Promise.resolve('run1' as Id<'run'>); },
    read: () => { const next = answers.shift() ?? 'done'; return next instanceof Error ? Promise.reject(next) : Promise.resolve({ status: next }); },
  }, (message) => { told.push(message); });
  const seen: (string | undefined)[] = [];
  clicks.shown.subscribe(() => { seen.push(clicks.shown.get().get('recA fldA')); });
  return { clicks, sent, told, seen };
}
describe('a clicked button', () => {
  it('shows waiting, running and done, and then its own text again', async () => {
    const { clicks, seen } = open(null, 'waiting', 'running', 'done');
    await clicks.click(place);
    await vi.runAllTimersAsync();
    expect(seen).toEqual(['sent', 'waiting', 'waiting', 'running', 'done', undefined]);
  });
  it('is sent once, however often somebody clicks while it runs', async () => {
    const { clicks, sent } = open(null, 'running', 'running');
    const first = clicks.click(place);
    void clicks.click(place);
    await first;
    await clicks.click(place);
    expect(sent).toEqual(['recA']);
    await clicks.click({ ...place, recordId: 'recB' as Id<'record'> });
    expect(sent).toEqual(['recA', 'recB']);
  });
  it('is done at once when the server says there is nothing to wait for', async () => {
    const read = vi.fn();
    const clicks = new Clicks({ click: () => Promise.resolve(null), read }, () => {});
    await clicks.click(place);
    expect(clicks.shown.get().get('recA fldA')).toBe('done');
    await vi.advanceTimersByTimeAsync(STAYS_MS);
    expect([clicks.shown.get().get('recA fldA'), read.mock.calls.length]).toEqual([undefined, 0]);
  });
  it('says when it is already running, without a message', async () => {
    const { clicks, seen, told } = open(new ApiError('alreadyRunning', 'This is still running'));
    await clicks.click(place);
    expect([seen.at(-1), told]).toEqual(['already', []]);
    await vi.advanceTimersByTimeAsync(STAYS_MS);
    expect(seen.at(-1)).toBeUndefined();
  });
  it('says why when it was refused', async () => {
    const { clicks, seen, told } = open(new ApiError('conflict', 'The automation of this button is switched off'));
    await clicks.click(place);
    expect([seen, told]).toEqual([['sent', undefined], ['The automation of this button is switched off']]);
  });
  it('goes on asking while the server is away, and gives up when the click is unknown', async () => {
    const away = open(null, new ApiError('offline', 'No answer'), 'done');
    await away.clicks.click(place);
    await vi.advanceTimersByTimeAsync(2000);
    expect(away.seen.at(-1)).toBe('done');
    const gone = open(null, new ApiError('notFound', 'This click does not exist'));
    await gone.clicks.click(place);
    await vi.advanceTimersByTimeAsync(300);
    expect(gone.seen.at(-1)).toBe('failed');
  });
});
