import { describe, expect, it } from 'vitest';
import { numbersOf } from '@sharetable/shared';
import type { AutomationSummary, DraftStep, DraftTrigger, RunStep } from '@sharetable/shared';
import { stateWords } from '../../src/automations/head/stateWords.ts';
import { rowWords, sectionsOf } from '../../src/automations/list/sections.ts';
import { problemWords } from '../../src/automations/settings/problemWords.ts';
import { placeName } from '../../src/automations/steps/placeNames.ts';
import { triggerSummary } from '../../src/automations/steps/stepSummary.ts';
import { changesOfTest, entryText, resultText, resultsOf } from '../../src/automations/testing/results.ts';
import { PROJECTS, base, choose, draft, find, repeat, step, update, viewOf } from './invented.ts';

const NOW = Date.parse('2026-05-04T12:00:00Z');
const summary = (name: string, more: Partial<AutomationSummary> = {}): AutomationSummary => ({ ...viewOf(draft()), id: `wfl${name}` as AutomationSummary['id'], name, ...more });

describe('what stands in the list', () => {
  it('puts those without a section first, then the sections by name, and keeps the order inside', () => {
    const all = [summary('d', { section: 'Reports' }), summary('b'), summary('c', { section: 'Billing' }), summary('a'), summary('e', { section: 'Billing' })];
    expect(sectionsOf(all).map(({ name, automations }) => `${name}: ${automations.map((one) => one.name).join('')}`)).toEqual([': ba', 'Billing: ce', 'Reports: d']);
  });
  it('searches names and sections', () => {
    const all = [summary('Mail'), summary('Stock', { section: 'Mailing' }), summary('Other')];
    expect(sectionsOf(all, ' MAIL ').flatMap(({ automations }) => automations.map(({ name }) => name))).toEqual(['Mail', 'Stock']);
  });
  it('says what is wrong before it says when it last ran', () => {
    const lastRun = { id: 'run1' as never, status: 'succeeded' as const, at: '2026-05-04T11:59:58Z' };
    expect(rowWords(summary('a', { liveVersion: 1, liveProblems: 2, lastRun }), NOW)).toEqual({ text: 'Something it uses is missing', isBad: true });
    expect(rowWords(summary('a', { liveVersion: 1, state: 'pausedLoop', liveProblems: 2, lastRun }), NOW)).toEqual({ text: 'Paused, ran too often', isBad: true });
    expect(rowWords(summary('a', { liveVersion: 1, lastRun }), NOW)).toMatchObject({ text: expect.stringMatching(/^Worked /) as string, isBad: false });
    expect(rowWords(summary('a', { liveVersion: 1, lastRun: { ...lastRun, status: 'failed' } }), NOW).isBad).toBe(true);
    expect(rowWords(summary('a', { liveVersion: 1, lastRun }), NOW).runId).toBe(lastRun.id);
    expect(rowWords(summary('a'), NOW).text).toBe('Draft');
  });
});
describe('what runs and what is only a draft', () => {
  const known = { state: 'on', stateReason: '', liveVersion: 1, hasChanges: false, liveProblems: 0 } as const;
  it('never lets a draft look as if it ran', () => {
    expect(stateWords(known).text).toBe('On. What you see here is what runs.');
    expect(stateWords({ ...known, hasChanges: true }).text).toContain('only a draft');
    expect(stateWords({ ...known, state: 'off', liveVersion: null })).toMatchObject({ short: 'Draft', tone: 'off' });
    expect(stateWords({ ...known, liveProblems: 1 }).tone).toBe('bad');
    expect(stateWords({ ...known, state: 'pausedLoop', stateReason: '100 runs in a minute.' }).text).toBe('Paused, because it ran too often. 100 runs in a minute.');
  });
});
describe('names of places and problems', () => {
  const content = draft(find('stpA'), choose('stpB', [update('stpC')], []));
  const numbers = numbersOf(content.steps);
  it('says where a step would go', () => {
    expect(placeName(content, { level: { stepId: null, branch: null }, index: 0 }, numbers)).toBe('At the beginning');
    expect(placeName(content, { level: { stepId: null, branch: null }, index: 1 }, numbers)).toBe('After 1 Find records');
    expect(placeName(content, { level: { stepId: step('stpB'), branch: 1 }, index: 0 }, numbers)).toBe('In 2 Only if …, Case 2: at the beginning');
    expect(placeName(content, { level: { stepId: step('stpB'), branch: 0 }, index: 1 }, numbers)).toBe('In 2 Only if …, Case 1: after 2a.1 Change a record');
  });
  it('says in which case something is missing, and that a condition is half-written', () => {
    const group = content.steps[1] as DraftStep;
    expect(problemWords({ stepId: step('stpB'), path: ['branches', 1, 'when'], message: 'Add at least one condition' }, group)).toBe('Case 2: Add at least one condition');
    expect(problemWords({ stepId: step('stpB'), path: ['branches', 0, 'when', 'items', 0, 'value'], message: 'Add at least one condition' }, group)).toBe('Case 1: A condition is not complete');
    expect(problemWords({ stepId: null, path: ['tableId'], message: 'Choose a table' }, null)).toBe('Choose a table');
  });
  it('says what starts it, also when a field is gone', () => {
    expect(triggerSummary({ type: 'cellChanged', tableId: PROJECTS, fieldId: 'fldStatus' } as DraftTrigger, base)).toBe('in Projects · Status');
    expect(triggerSummary({ type: 'cellChanged', tableId: PROJECTS, fieldId: 'fldOld' } as DraftTrigger, base)).toBe('in Projects · a deleted field');
    expect(triggerSummary({ type: 'recordCreated', tableId: 'tblOld' } as DraftTrigger, base)).toBe('The table was deleted');
  });
});
describe('tests', () => {
  const ran = (stepId: string, status: RunStep['status'], path = stepId): RunStep => ({ stepId, status, path, input: null, output: null, error: null, console: null, startedAt: '', finishedAt: null }) as unknown as RunStep;
  it('shows the worst of many rounds at the step', () => {
    const results = resultsOf({ steps: [ran('stpA', 'succeeded'), ran('stpB', 'succeeded', 'stpR/0/stpB'), ran('stpB', 'failed', 'stpR/1/stpB'), ran('stpB', 'succeeded', 'stpR/2/stpB')] });
    const at = (id: string): string => { const one = results.get(step(id)); return one ? resultText(one) : 'nothing'; };
    expect([at('stpA'), at('stpB'), at('stpC')]).toEqual(['Done', 'Failed 1 of 3 times', 'nothing']);
    expect([entryText('stpR/1/stpB'), entryText('stpA')]).toEqual(['Entry 2', null]);
  });
  it('names every table that a test changes, also deep inside, and nothing for reading', () => {
    const content = draft(find('stpA'), repeat('stpR', [choose('stpB', [update('stpC'), update('stpD')], [{ id: 'stpE', type: 'deleteRecord', tableId: 'tblClients' } as DraftStep])]));
    expect(changesOfTest(content, null, base)).toEqual([{ table: 'Projects', what: 'changes records' }, { table: 'Clients', what: 'deletes records' }]);
    expect(changesOfTest(content, step('stpA'), base)).toEqual([]);
    expect(changesOfTest(content, step('stpC'), base)).toEqual([{ table: 'Projects', what: 'changes records' }]);
  });
});
