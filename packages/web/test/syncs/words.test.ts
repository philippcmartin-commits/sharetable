import type { SyncedTable, SyncReason, SyncView, TableDescription } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import { newsText, withNewsRead } from '../../src/inbox/syncNews.ts';
import type { SyncNews } from '@toastable/shared';
import { isAboutRecord, lastCompared, logText } from '../../src/syncs/logTexts.ts';
import { helpsToTakeOver, pauseOf } from '../../src/syncs/pauses.ts';
import { fieldSign, tableSign, takesOptions, whyFixed, whyKept, whyNoDelete, whyNoNew } from '../../src/syncs/signs.ts';
import { whatIsOpen } from '../../src/syncs/whatIsOpen.ts';
import { eachOnce, progressText, waysText, whoHelps } from '../../src/syncs/words.ts';

const table = (sync?: Partial<SyncedTable>): Pick<TableDescription, 'sync'> => (sync
  ? { sync: { id: 'sncA', state: 'on', from: null, mayCreate: false, mayDelete: false, mayAddOptions: false, names: [], fields: [{ fieldId: 'fldBack', goesBack: true }, { fieldId: 'fldOnly', goesBack: false }], ...sync } as SyncedTable } : {});

describe('the signs in a table', () => {
  it('say the same as the server allows, and nothing about an ordinary table or an own field', () => {
    expect([tableSign(table()), fieldSign(table(), 'fldBack'), whyFixed(table(), 'fldOnly'), whyKept(table(), 'fldOnly'), whyNoNew(table()), whyNoDelete(table())]).toEqual([null, null, undefined, undefined, undefined, undefined]);
    expect([fieldSign(table({}), 'fldOwn'), whyFixed(table({}), 'fldOwn'), whyKept(table({}), 'fldOwn')]).toEqual([null, undefined, undefined]);
    expect(whyFixed(table({}), 'fldBack')).toBeUndefined();
    expect(whyFixed(table({}), 'fldOnly')).toContain('only be changed there');
    expect([whyKept(table({}), 'fldBack'), whyKept(table({}), 'fldOnly')].every((why) => why !== undefined)).toBe(true);
    expect([whyNoNew(table({ mayCreate: true })), whyNoDelete(table({ mayDelete: true }))]).toEqual([undefined, undefined]);
    expect([whyNoNew(table({ mayDelete: true })), whyNoDelete(table({ mayCreate: true }))].every((why) => why !== undefined)).toBe(true);
  });
  it('differ in picture and words between the two ways, and while it is paused', () => {
    const [back, only] = [fieldSign(table({}), 'fldBack'), fieldSign(table({}), 'fldOnly')];
    expect(back?.icon).not.toBe(only?.icon);
    expect(back?.words).not.toBe(only?.words);
    expect(tableSign(table({ state: 'paused' }))?.words).toBe('Comes from another base, paused');
  });
  it('lets options be added only where they may go back', () => {
    expect([takesOptions(table({}), 'fldBack'), takesOptions(table({ mayAddOptions: true }), 'fldOnly'), takesOptions(table({ mayAddOptions: true }), 'fldBack')]).toEqual([false, false, true]);
  });
  it('explain what is open', () => {
    const first = (...ways: boolean[]) => whatIsOpen({ mayCreate: false, mayDelete: false, fields: ways.map((goesBack) => ({ fieldId: 'fldA', goesBack })) })[0];
    expect(first(false, false)).toBe('The fields from there can only be changed there.');
    expect(first(true, true)).toBe('What you change in the fields from there changes there too.');
    expect(first(true, false)).toContain('in some of the fields');
  });
});
describe('a sync that rests', () => {
  const pause = (reason: SyncReason | null, more: Partial<SyncView> = {}) => pauseOf({ reason, isMine: false, missing: [], ...more });
  it('says why and what helps, for each reason', () => {
    expect(pause(null)).toBeNull();
    const all = (['byPerson', 'keeper', 'sourceGone', 'conditions', 'circle', 'problem'] as const).map((reason) => pause(reason));
    expect(new Set(all.map((one) => one?.why)).size).toBe(6);
    expect(new Set(all.map((one) => one?.todo)).size).toBe(6);
  });
  it('speaks to the person whose rights it uses, and offers the others to take it over', () => {
    expect(pause('keeper', { isMine: true, missing: ['sourceEdit'] })?.todo).toContain('Get the missing rights back');
    expect(pause('keeper', { isMine: true })?.todo).toContain('You have them again');
    expect([helpsToTakeOver({ reason: 'keeper', isMine: false }), helpsToTakeOver({ reason: 'keeper', isMine: true }), helpsToTakeOver({ reason: 'byPerson', isMine: false })]).toEqual([true, false, false]);
  });
});
describe('the texts about syncs', () => {
  it('name the ways', () => {
    const ways = (goesBack: boolean, mayCreate = false, mayDelete = false) => waysText({ fields: [{ goesBack }], mayCreate, mayDelete });
    expect(ways(false)).toMatch(/^One way/);
    expect(new Set([ways(true), ways(true, true), ways(true, false, true), ways(true, true, true)]).size).toBe(4);
    expect(ways(false, true)).toMatch(/^Both ways/);
  });
  it('name each missing right once, and who can give it', () => {
    expect(eachOnce(['copyAccess', 'sourceEdit', 'sourceEdit', 'sourceAccess'])).toEqual(['sourceAccess', 'sourceEdit', 'copyAccess']);
    expect(whoHelps(['sourceEdit'])).toContain('in the other base');
    expect(whoHelps(['copyAccess'])).toContain('in the base of the copy');
    expect(whoHelps(['copyAccess', 'sourceEdit'])).toContain('in the two bases');
  });
  it('never count further than there is', () => {
    expect([progressText({ done: 0, total: 0 }), progressText({ done: 7, total: 5 })]).toEqual(['Getting ready', '5 of 5 records']);
    // What somebody gets who can't see how many there are.
    expect([progressText({ share: 0 }), progressText({ share: 0.4 }), progressText({ share: 1 })]).toEqual(['Just begun', 'About 40% done', 'About 100% done']);
  });
  it('tell what happened, also when this person may not know who or which field', () => {
    const entry = { by: null, reason: null, field: null };
    const kinds = ['made', 'changed', 'paused', 'resumed', 'takenOver', 'compared', 'conflict', 'skipped', 'left', 'followed', 'released', 'namesShared', 'namesTaken', 'namesEnded'] as const;
    for (const kind of kinds) expect(logText({ ...entry, kind }), kind).not.toMatch(/undefined|null|""/);
    expect(logText({ ...entry, kind: 'paused', reason: 'conditions' })).toBe('It paused by itself. Its conditions use a field or an option that is gone.');
    expect(kinds.filter((kind) => isAboutRecord({ kind }))).toEqual(['conflict', 'skipped', 'left', 'namesShared', 'namesTaken']);
    expect(lastCompared([{ kind: 'changed', at: '3' }, { kind: 'compared', at: '2' }, { kind: 'compared', at: '1' }])).toBe('2');
    expect(lastCompared([])).toBeNull();
  });
  it('tell it in the inbox, and mark one or all as read', () => {
    const news = { reason: null, count: 1, tableName: 'Projects' };
    expect(newsText({ ...news, kind: 'paused', reason: 'keeper' })).toBe('The sync of "Projects" is paused. A right that it needs is missing.');
    expect(newsText({ ...news, kind: 'left' })).toMatch(/^A record/);
    expect(newsText({ ...news, kind: 'left', count: 3 })).toMatch(/^3 records/);
    const list = [{ id: 'a', unread: true }, { id: 'b', unread: true }] as unknown as SyncNews[];
    expect(withNewsRead(list, 'a').map(({ unread }) => unread)).toEqual([false, true]);
    expect(withNewsRead(list, null).map(({ unread }) => unread)).toEqual([false, false]);
  });
});
