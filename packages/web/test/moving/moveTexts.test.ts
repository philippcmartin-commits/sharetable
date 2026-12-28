import { describe, expect, it } from 'vitest';
import type { MoveKind, MovePhase, MoveProblem } from '@sharetable/shared';
import { countText, endText, phaseText, problemText, titleOf } from '../../src/moving/moveTexts.ts';

const KINDS: MoveKind[] = ['snapshot', 'restore', 'import', 'table'];
describe('the words for work on a whole base', () => {
  it('say what is waited for and what happens', () => {
    expect(phaseText({ kind: 'snapshot', status: 'waiting', phase: null })).toMatch(/^Waiting\. Another one has to finish first/);
    const phases: MovePhase[] = ['reading', 'tables', 'records', 'links', 'results', 'views', 'comparing'];
    for (const kind of KINDS) expect(new Set(phases.map((phase) => phaseText({ kind, status: 'running', phase }))).size).toBe(phases.length);
    expect(KINDS.map((kind) => phaseText({ kind, status: 'running', phase: 'reading' }))).toEqual(['Reading the base', 'Reading what the new base is made of', 'Reading what is to be moved in', 'Reading the table']);
  });
  it('count only what is known', () => {
    const count = (done: number, total: number, status: 'running' | 'waiting' = 'running') => countText({ status, done, total });
    expect([count(0, 0), count(5, 10, 'waiting')]).toEqual([null, null]);
    expect(count(1, 0)).toBe('1 record');
    expect(count(0, 1)).toBe('0 of 1 record');
    expect(count(1500, 3000)).toBe(`${(1500).toLocaleString()} of ${(3000).toLocaleString()} records`);
    // Records can be added while they are read.
    expect(count(12, 10)).toBe('10 of 10 records');
  });
  it('have a reason and a way on for every problem', () => {
    const problems: (MoveProblem | null)[] = ['broken', 'noSpace', 'tooLarge', 'changed', 'refused', 'gone', 'ownNetwork', 'unreachable', 'serverError'];
    for (const kind of KINDS) {
      const all = problems.map((problem) => problemText(kind, problem));
      expect(new Set(all.map(({ why }) => why)).size).toBe(problems.length);
      expect(all.every(({ help }) => help.length > 20)).toBe(true);
    }
    // Only a right here that is gone is one of ours.
    for (const problem of ['refused', 'gone', 'ownNetwork', 'unreachable'] as const) expect(problemText('import', problem).why).not.toContain('Your rights');
    expect(problemText('restore', 'broken').why).not.toBe(problemText('import', 'broken').why);
  });
  it('tell somebody elsewhere how it ended', () => {
    const move = { kind: 'restore', name: 'Plan', problem: null } as const;
    expect(endText({ ...move, status: 'ready' })).toBe('New base "Plan" is ready.');
    expect(endText({ ...move, status: 'stopped' })).toBe('New base "Plan" was stopped. Nothing of the new base was kept.');
    expect(endText({ ...move, status: 'failed', problem: 'noSpace' })).toMatch(/^New base "Plan" didn’t work\. There is not enough space on the server\. Delete snapshots/);
    expect(endText({ ...move, kind: 'table', status: 'failed', problem: 'changed' })).toMatch(/^Table "Plan" didn’t work\. The table, one that it links to or your rights changed/);
    // Until the other program has said the name of the base.
    expect(titleOf({ kind: 'import', name: 'Import' })).toBe('Import');
  });
});
