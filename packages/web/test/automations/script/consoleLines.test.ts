import type { DraftStep, RunStep, RunView } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { linesOf, placedError, shownTest } from '../../../src/automations/script/consoleLines.ts';
import { draft, step } from '../invented.ts';

const ID = step('stpScript');
const definition = (code: string) => draft({ id: ID, type: 'runScript', code, inputs: {}, secretNames: [], outputs: [] } as unknown as DraftStep);
const ran = (more: Partial<RunStep> = {}): RunStep => ({ path: ID, stepId: ID, status: 'succeeded', input: null, output: null, error: null, console: null, startedAt: '2027-03-01T10:00:00.000Z',
  finishedAt: '2027-03-01T10:00:02.400Z', ...more });
const run = (status: RunView['status'], ...steps: RunStep[]): RunView => ({ id: 'runOne', status, error: null, steps, definition: definition('code') }) as unknown as RunView;
const shown = (stage: 'none' | 'starting' | 'running' | 'over', now: RunView | null, code = 'code', error: string | null = null) => shownTest({ stage, run: now, error }, ID, code);

it('the level of a line stands in front of it, and only there', () => {
  expect(linesOf('Hello\n[warning] Late\n[error] Wrong [warning] x\nsome [error] text\n\n[The rest is left out: the console keeps 200,000 characters.]')).toEqual([
    { level: 'log', text: 'Hello' }, { level: 'warning', text: 'Late' }, { level: 'error', text: 'Wrong [warning] x' }, { level: 'log', text: 'some [error] text' }, { level: 'log', text: '' },
    { level: 'note', text: 'The rest is left out: the console keeps 200,000 characters.' },
  ]);
  expect([linesOf(null), linesOf('')]).toEqual([[], []]);
});
it('the place of an error is taken out of its text', () => {
  expect(placedError('TypeError: x is not a function (line 4, column 7)')).toEqual({ text: 'TypeError: x is not a function', place: { line: 4, column: 7 } });
  expect(placedError('SyntaxError: Unexpected end (line 12)')).toEqual({ text: 'SyntaxError: Unexpected end', place: { line: 12, column: null } });
  expect(placedError('Look at (line 3) of the list')).toEqual({ text: 'Look at (line 3) of the list', place: null });
});
it('what a test says at each moment', () => {
  expect(shown('none', null)).toMatchObject({ stage: 'nothing', lines: [] });
  expect(shown('starting', null).stage).toBe('starting');
  expect(shown('running', run('queued')).stage).toBe('starting');
  expect(shown('running', run('running', ran({ status: 'running', finishedAt: null, console: 'Begun' })))).toMatchObject({ stage: 'running', lines: [{ text: 'Begun' }], problem: null });
  expect(shown('over', run('succeeded', ran()))).toMatchObject({ stage: 'worked', words: 'Worked, 2.4 sec', problem: null });
  expect(shown('over', run('failed', ran({ status: 'failed', error: 'Error: No (line 2, column 1)' })))).toMatchObject({ stage: 'failed', words: 'Failed after 2.4 sec',
    problem: { text: 'Error: No', place: { line: 2 } } });
  expect(shown('over', null, 'code', 'The server is away.')).toMatchObject({ stage: 'failed', words: 'The test could not run', problem: { text: 'The server is away.' } });
  expect(shown('over', run('running', ran({ status: 'running', console: 'Begun' })), 'code', 'No right.')).toMatchObject({ words: 'The test could not be followed to its end', lines: [{ text: 'Begun' }] });
  expect(shown('over', { ...run('failed'), error: 'Step 1 failed.' })).toMatchObject({ words: 'This step didn\'t run', problem: { text: 'Step 1 failed.', place: null } });
});
it('a result of other code is told, and in a group the entry that failed is shown', () => {
  expect([shown('over', run('succeeded', ran())).isOld, shown('over', run('succeeded', ran()), 'code!').isOld]).toEqual([false, true]);
  const group = run('failed', ran({ console: 'first' }), ran({ console: 'second', status: 'failed', error: 'x' }), ran({ console: 'third', status: 'skipped' }));
  expect(shown('over', group).lines[0]?.text).toBe('second');
  expect(shown('over', run('succeeded', ran({ console: 'first' }), ran({ console: 'last' }))).lines[0]?.text).toBe('last');
});
