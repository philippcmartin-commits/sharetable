import { describe, expect, it } from 'vitest';
import { endingOf, shownAs, sizeText } from '../../src/files/fileKinds.ts';
import { whenText } from '../../src/parts/When.tsx';
import { cameAndWent, entryText } from '../../src/record/historyTexts.ts';

describe('whenText', () => {
  const now = Date.parse('2026-05-20T12:00:00Z');
  it.each([['2026-05-20T11:59:30Z', 'just now'], ['2026-05-20T12:00:20Z', 'just now'], ['2026-05-20T11:58:01Z', '1 minute ago'], ['2026-05-20T10:00:00Z', '2 hours ago'],
    ['2026-05-19T11:00:00Z', 'yesterday'], ['2026-05-14T12:00:00Z', '6 days ago'], ['nonsense', '']])('%s', (at, text) => { expect(whenText(at, now)).toBe(text); });
  it('names the day after a week, and the year only if it is another one', () => {
    expect(whenText('2026-05-01T12:00:00Z', now)).not.toMatch(/2026|ago/);
    expect(whenText('2025-05-01T12:00:00Z', now)).toMatch(/2025/);
  });
});
describe('entryText', () => {
  it('names the cause of every change', () => {
    expect(entryText({ kind: 'recordUpdated', by: { id: 'usr1', name: 'Ada' }, via: 'app' })).toEqual({ who: 'Ada', what: 'changed' });
    expect(entryText({ kind: 'recordCreated', by: { id: 'usr1', name: 'Ada' }, via: 'import' })).toEqual({ who: 'Ada', what: 'created this record in an import' });
    expect(entryText({ kind: 'recordUpdated', by: { id: 'usr1', name: 'Ada' }, via: 'ai', tokenName: 'Helper' })).toEqual({ who: 'Ada', what: 'changed through an AI (token “Helper”)' });
    expect(entryText({ kind: 'recordUpdated', by: { id: 'usr1', name: 'Ada' }, via: 'ai', tokenName: 'Helper' }, 'Status').what).toBe('changed Status through an AI (token “Helper”)');
    expect(entryText({ kind: 'recordUpdated', by: null, via: 'automation' })).toEqual({ who: 'An automation', what: 'changed' });
    expect(entryText({ kind: 'recordUpdated', by: null, via: 'link', viewLink: 'For Harbour' }, 'Status')).toEqual({ who: 'Somebody with the link “For Harbour”', what: 'changed Status' });
    // Whoever isn't in the base doesn't hear which link it was.
    expect(entryText({ kind: 'recordCreated', by: null, via: 'link' })).toEqual({ who: 'Someone', what: 'created this record' });
  });
});
describe('cameAndWent', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, name: id, color: 'red' }));
  it('compares lists by what is in them', () => {
    expect(cameAndWent({ from: [a, b], to: [b, c] } as never)).toEqual({ added: [c], removed: [a] });
    expect(cameAndWent({ from: null, to: [a] } as never)).toEqual({ added: [a], removed: [] });
    expect(cameAndWent({ from: [a, b], to: [b, a] } as never)).toEqual({ added: [], removed: [] });
  });
  it.each([[{ from: 'x', to: null }], [{ from: null, to: 5 }], [{ from: a, to: b }], [{ from: null, to: null }], [{ tooLong: true }]])('leaves %j', (change) => { expect(cameAndWent(change as never)).toBe(change); });
});
describe('files', () => {
  it('never shows what can run a script', () => {
    for (const type of ['text/html', 'image/svg+xml', 'application/octet-stream', 'application/xhtml+xml']) expect(shownAs({ type, size: 10 })).toBe(null);
    expect([shownAs({ type: 'image/png', size: 10 }), shownAs({ type: 'application/pdf', size: 10 }), shownAs({ type: 'text/csv', size: 10 }), shownAs({ type: 'text/csv', size: 5_000_000 })]).toEqual(['picture', 'pdf', 'text', null]);
  });
  it('writes sizes', () => { expect([0, 999, 1500, 23_400_000].map(sizeText)).toEqual(['0 B', '999 B', '1.5 kB', '23 MB']); expect([endingOf('a.b.pdf'), endingOf('none')]).toEqual(['PDF', '']); });
});
