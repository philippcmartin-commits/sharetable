import { expect, it } from 'vitest';
import { ApiError } from '../../src/api/ApiError.ts';
import { askBeforeOpening, openQuestion } from '../../src/state/openQuestion.ts';

const refused = (...ids: string[]) => new ApiError('conflict', `Opens ${ids.join()}`, ['open', ...ids]);
/** Refuses with each of these in turn, and works then. */
const server = (...errors: Error[]) => { const heard: string[][] = []; return { heard, run: async (open: string[]) => { heard.push(open); const error = errors.shift(); if (error) throw error; return 'done'; } }; };
/** Answers the questions that come, and says which came. */
async function answering<T>(work: Promise<T>, ...answers: boolean[]): Promise<{ asked: string[]; result: T | unknown }> {
  const asked: string[] = [];
  const stop = openQuestion.subscribe(() => { const now = openQuestion.get(); if (now) { asked.push(now.text); queueMicrotask(() => { now.answer(answers.shift() ?? false); }); } });
  const result = await work.catch((error: unknown) => error);
  stop();
  return { asked, result };
}

it('asks nothing if nothing opens, and names nothing', async () => {
  const { heard, run } = server();
  expect(await answering(askBeforeOpening(run))).toEqual({ asked: [], result: 'done' });
  expect(heard).toEqual([[]]);
});
it('names exactly the tables that somebody said yes to, and asks again when others are concerned meanwhile', async () => {
  const { heard, run } = server(refused('a'), refused('a', 'b'));
  expect(await answering(askBeforeOpening(run), true, true)).toEqual({ asked: ['Opens a', 'Opens a,b'], result: 'done' });
  expect(heard).toEqual([[], ['a'], ['a', 'b']]);
  expect(openQuestion.get()).toBeNull();
});
it('changes nothing after a no', async () => {
  const error = refused('a');
  const { heard, run } = server(error);
  expect((await answering(askBeforeOpening(run), false)).result).toBe(error);
  expect(heard).toEqual([[]]);
  expect(openQuestion.get()).toBeNull();
});
it('leaves every other error alone', async () => {
  for (const error of [new ApiError('conflict', 'Old', ['ifRevision']), new ApiError('conflict', 'Nothing open', ['open']), new ApiError('notAllowed', 'No', ['open', 'a']), new Error('x')]) {
    expect(await answering(askBeforeOpening(server(error).run), true)).toEqual({ asked: [], result: error });
  }
});
