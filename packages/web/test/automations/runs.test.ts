import { describe, expect, it } from 'vitest';
import type { AutomationDefinition, DraftStep, RunStep, RunView } from '@sharetable/shared';
import { NO_NAMES } from '../../src/automations/readable/cells.ts';
import { againWords } from '../../src/automations/history/againWords.ts';
import { startRecord } from '../../src/automations/history/startRecord.ts';
import { branchTaken, failureIn, hasHalfScript, roundsOf, roundsTo, shownIn, statusAt, treeOf } from '../../src/automations/history/runTree.ts';
import { durationText, explained, momentText, signsOf, stepWords } from '../../src/automations/history/runWords.ts';
import { PROJECTS, base, choose, draft, find, repeat, step, update } from './invented.ts';

const ran = (path: string, status: RunStep['status'] = 'succeeded', more: Partial<RunStep> = {}): RunStep =>
  ({ path, stepId: path.split('/').at(-1), status, input: null, output: null, error: null, console: '', startedAt: null, finishedAt: null, ...more }) as RunStep;
const run = (steps: RunStep[], more: Partial<RunView> = {}): RunView => ({ steps, onlyStep: null, status: 'failed', version: 3, definition: draft(), ...more }) as unknown as RunView;

describe('the words about a run', () => {
  const NOW = new Date(2026, 4, 4, 12, 0).getTime();
  const at = (...parts: [number, number, number, number, number]): string => new Date(...parts).toISOString();
  it('says when it was', () => {
    expect(momentText(at(2026, 4, 4, 9, 5), NOW, 'en-GB')).toBe('Today, 09:05');
    expect(momentText(at(2026, 4, 3, 23, 59), NOW, 'en-GB')).toBe('Yesterday, 23:59');
    expect(momentText(at(2026, 3, 2, 9, 5), NOW, 'en-GB')).toBe('2 Apr, 09:05');
    expect(momentText(at(2025, 3, 2, 9, 5), NOW, 'en-GB')).toBe('2 Apr 2025, 09:05');
  });
  it('says how long it took', () => {
    const took = (ms: number) => durationText({ startedAt: new Date(0).toISOString(), finishedAt: new Date(ms).toISOString() });
    expect([took(20), took(420), took(12_300), took(59_700), took(185_000), took(3_840_000)]).toEqual(['under 0.1 sec', '0.4 sec', '12 sec', '1 min', '3 min 5 sec', '1 hr 4 min']);
    expect(durationText({ startedAt: null, finishedAt: new Date(0).toISOString() })).toBeNull();
  });
  it('tells tests, late and missed ones apart', () => {
    expect(signsOf({ version: 3, isTest: false, onlyStep: null, late: true })).toEqual(['Version 3', 'Late']);
    expect(signsOf({ version: 3, isTest: true, onlyStep: step('stpA'), late: false })).toEqual(['Test of one step']);
    expect(explained({ status: 'skippedMissed', late: false })).toContain('planned time');
    expect(explained({ status: 'succeeded', late: false })).toBeNull();
    expect([stepWords(null, true).word, stepWords(null, false).word, stepWords('skipped', true).word]).toEqual(['Not reached', 'Not yet', 'Not reached']);
  });
});
describe('what happened in a run', () => {
  const items = ['Poster', 'Flyer', 'Banner'].map((name, index) => ({ id: `rec${index}`, cells: { fldTitle: name } }));
  const steps = [ran('stpA'), ran('stpR', 'failed', { input: { items }, output: { processed: 1 }, error: 'Entry 2 failed' }), ran('stpR/0/stpB'), ran('stpR/1/stpB'), ran('stpR/1/stpC', 'failed', { error: 'No' }), ran('stpD', 'skipped')];
  it('shows the entry that failed first, and counts those it didn\'t get to', () => {
    const { rounds, rest } = roundsOf('stpR', treeOf(run(steps)), base, NO_NAMES);
    expect(rounds).toEqual([{ index: 1, status: 'failed', name: 'Flyer' }, { index: 0, status: 'succeeded', name: 'Poster' }]);
    expect(rest).toBe(1);
  });
  it('blames the step inside, not the group around it', () => {
    expect(failureIn(steps)?.path).toBe('stpR/1/stpC');
    expect(failureIn([ran('stpA')])).toBeNull();
    expect(roundsTo('stpR/1/stpX/12/stpC')).toEqual([{ group: 'stpR', index: 1 }, { group: 'stpR/1/stpX', index: 12 }]);
  });
  it('knows entries of a list that was shortened by their number only', () => {
    const cut = [ran('stpR', 'succeeded', { input: { cut: true, length: 90000, start: '{' } }), ran('stpR/0/stpB')];
    expect(roundsOf('stpR', treeOf(run(cut)), base, NO_NAMES)).toEqual({ rounds: [{ index: 0, status: 'succeeded', name: null }], rest: 0 });
  });
  it('calls entries by the names of their records when the list has only IDs', () => {
    const ids = [ran('stpR', 'succeeded', { input: { items: ['recPoster', 'recGone'] } }), ran('stpR/0/stpB'), ran('stpR/1/stpB')];
    expect(roundsOf('stpR', treeOf(run(ids)), base, new Map([['recPoster', 'Poster']])).rounds.map(({ name }) => name)).toEqual(['Poster', 'recGone']);
  });
  it('says that a group was interrupted when only its entries have a line', () => {
    const half = [ran('stpR/0/stpB'), ran('stpR/1/stpB', 'interrupted')];
    expect(statusAt('stpR', treeOf(run(half)))).toBe('interrupted');
    expect(statusAt('stpR', treeOf(run(half, { status: 'running' })))).toBe('running');
    expect(statusAt('stpD', treeOf(run(half)))).toBeNull();
  });
  it('shows only the tested step and the groups around it', () => {
    const inner = choose('stpC', [update('stpX')], [update('stpY')]);
    const all = [find('stpA'), repeat('stpR', [update('stpB'), inner]), update('stpZ')];
    const tree = treeOf(run([ran('stpR/0/stpC/stpY')], { onlyStep: step('stpY') }));
    const ids = (list: readonly DraftStep[]): string[] => list.map(({ id }) => id);
    expect(ids(shownIn(all, tree))).toEqual(['stpR']);
    expect(ids(shownIn([update('stpB'), inner], tree))).toEqual(['stpC']);
    expect(branchTaken('stpR/0/stpC', tree, inner)).toBe(1);
    // Everything inside of the tested step belongs to it.
    const whole = treeOf(run([ran('stpC')], { onlyStep: step('stpC') }));
    expect(ids(shownIn([update('stpX')], whole))).toEqual(['stpX']);
  });
  it('takes the case from the result', () => {
    const inner = choose('stpC', [], []);
    expect(branchTaken('stpC', treeOf(run([ran('stpC', 'succeeded', { output: { branch: 1 } })])), inner)).toBe(1);
    expect(branchTaken('stpC', treeOf(run([ran('stpC', 'succeeded', { output: { branch: null } })])), inner)).toBeNull();
  });
  it('names the record of the start, also after it was deleted', () => {
    const from = (more: object) => startRecord({ record: null, trigger: {}, definition: draft(), ...more } as unknown as RunView, base);
    expect(from({})).toBeNull();
    expect(from({ record: { tableId: PROJECTS, id: 'rec1', name: '' } })?.name).toBe('Unnamed record');
    expect(from({ trigger: { id: 'rec1', cells: { fldTitle: 'Poster' } } })).toEqual({ tableId: PROJECTS, id: 'rec1', name: 'Poster' });
  });
});
describe('running again', () => {
  const script = { id: 'stpS', type: 'runScript' } as unknown as DraftStep;
  const half = run([ran('stpS', 'interrupted')], { definition: draft(script) });
  it('says which version runs', () => {
    expect(againWords(run([ran('stpA')]), { liveVersion: 3, live: null, state: 'on' }).says[0]).toContain('the same as in this run');
    const other = againWords(run([ran('stpA')]), { liveVersion: 5, live: null, state: 'on' }).says;
    expect(other[0]).toMatch(/Version 5 runs.*was version 3/);
    expect(other[1]).toContain('done once more');
  });
  it('can\'t begin without a published version, or while it is paused', () => {
    expect(againWords(run([]), { liveVersion: null, live: null, state: 'off' }).why).toContain('Publish it first');
    expect(againWords(run([]), { liveVersion: 1, live: null, state: 'pausedLoop' }).why).toContain('paused');
    expect(againWords(run([]), { liveVersion: 1, live: null, state: 'off' })).toMatchObject({ why: null });
  });
  it('says before somebody tries that the automation starts in another way now', () => {
    const was = run([]);
    const live = { ...was.definition, trigger: { type: 'schedule' } } as unknown as AutomationDefinition;
    expect(againWords(was, { liveVersion: 4, live, state: 'on' }).why).toContain('another way');
    expect(againWords(was, { liveVersion: 4, live: was.definition as AutomationDefinition, state: 'on' }).why).toBeNull();
  });
  it('warns of a script that was interrupted, and only then', () => {
    expect(hasHalfScript(half)).toBe(true);
    expect(againWords(half, { liveVersion: 3, live: null, state: 'on' }).says.join(' ')).toContain('Part of it may have happened');
    expect(hasHalfScript(run([ran('stpA', 'interrupted')], { definition: draft(update('stpA')) }))).toBe(false);
  });
});
