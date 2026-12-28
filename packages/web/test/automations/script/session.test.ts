import type { DraftStep } from '@sharetable/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OpenAutomation } from '../../../src/automations/draft/OpenAutomation.ts';
import { changeStep, findStep } from '../../../src/automations/draft/tree.ts';
import { CodeSession } from '../../../src/automations/script/CodeSession.ts';
import { draft, find, step, viewOf } from '../invented.ts';

const script = (code: string): DraftStep => ({ id: 'stpScript', type: 'runScript', code, inputs: {}, secretNames: [], outputs: [] }) as unknown as DraftStep;
const ID = step('stpScript');
const begin = (code = 'one') => {
  const open = new OpenAutomation(viewOf(draft(find('stpFind'), script(code))),
    { read: () => Promise.reject(new Error('not asked')), save: (next, revision) => Promise.resolve(viewOf(next, revision + 1)) });
  const others: (string | null)[] = [];
  const session = new CodeSession(open, ID, (other) => { others.push(other); });
  const now = () => { const found = findStep(open.draft, ID)?.step; return found?.type === 'runScript' ? found.code : undefined; };
  return { open, session, others, now };
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('everything written while the window is open is taken back at once, however long it took', () => {
  const { open, session, now, others } = begin();
  for (const code of ['one t', 'one tw', 'one two', 'one two three']) { session.write(code); vi.advanceTimersByTime(5000); }
  expect(now()).toBe('one two three');
  session.close();
  open.undo();
  expect(now()).toBe('one');
  expect(open.state.get().history.past).toHaveLength(0);
  open.redo();
  expect(now()).toBe('one two three');
  expect(others).toEqual([]);
});
it('what was done before the window was opened stays a step of its own, and so does the next opening', () => {
  const { open, session, now } = begin();
  open.change((all) => changeStep(all, step('stpFind'), (one) => ({ ...one, description: 'Late ones' })), 'a note');
  session.write('two');
  session.close();
  const next = new CodeSession(open, ID, () => {});
  next.write('three');
  next.write('four');
  open.undo();
  expect(now()).toBe('two');
  open.undo();
  expect([now(), findStep(open.draft, step('stpFind'))?.step.description]).toEqual(['one', 'Late ones']);
});
it('back at the beginning there is nothing to take back, and writing goes on', () => {
  const { open, session, now } = begin();
  open.change((all) => changeStep(all, step('stpFind'), (one) => ({ ...one, description: 'Late ones' })), 'a note');
  session.write('one!');
  session.write('one');
  expect([now(), open.state.get().history.past.length]).toEqual(['one', 1]);
  session.write('one?');
  session.write('one??');
  open.undo();
  expect([now(), findStep(open.draft, step('stpFind'))?.step.description]).toEqual(['one', 'Late ones']);
});
it('a change from elsewhere is told, and is no part of the own "Undo"', () => {
  const { open, session, others, now } = begin();
  session.write('mine');
  open.change((all) => changeStep(all, ID, (one) => ({ ...one, code: 'theirs' }) as DraftStep), 'taking their version');
  expect(others).toEqual(['theirs']);
  session.write('theirs and mine');
  open.undo();
  expect(now()).toBe('theirs');
  expect(others).toEqual(['theirs', 'theirs']);
  open.change((all) => changeStep(all, ID, () => null), 'deleting');
  expect(others.at(-1)).toBeNull();
  session.close();
  open.undo();
  expect(others).toHaveLength(3);
});
it('each change is saved by itself', async () => {
  const { open, session } = begin();
  session.write('two');
  session.write('three');
  expect(open.state.get().saving).toBe('waiting');
  await vi.advanceTimersByTimeAsync(600);
  expect([open.state.get().saving, open.state.get().view.revision]).toEqual(['saved', 2]);
});
