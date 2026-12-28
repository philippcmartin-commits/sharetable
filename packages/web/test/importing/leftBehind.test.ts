import { beforeEach, expect, it, vi } from 'vitest';
import type { Id } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { tellLeftBehind } from '../../src/importing/leftBehind.ts';

const { said, answers } = vi.hoisted(() => ({ said: [] as string[], answers: [] as (() => unknown)[] }));
vi.mock('../../src/api/call.ts', () => ({ call: async () => answers.shift()?.() }));
vi.mock('../../src/state/places.ts', () => ({ loadBase: async () => {} }));
vi.mock('../../src/parts/Toasts.tsx', () => ({ say: (text: string) => { said.push(text); } }));
beforeEach(() => { said.length = 0; answers.length = 0; });

const asked = { baseId: 'app1' as Id<'base'>, name: 'Stock', known: new Set(['tbl1']) };
const tables = (...ids: string[]) => () => ({ tables: ids.map((id) => ({ id, name: 'Stock' })) });
const away = (code: 'offline' | 'notAllowed') => () => { throw new ApiError(code, code); };

it('tells about a table that was made although no answer came, as soon as the server is there again', async () => {
  vi.useFakeTimers();
  answers.push(away('offline'), tables('tbl2'));
  const looking = tellLeftBehind(asked);
  await vi.advanceTimersByTimeAsync(4000);
  expect(said).toEqual([]);
  await vi.advanceTimersByTimeAsync(2000);
  await looking;
  vi.useRealTimers();
  expect(said).toEqual([expect.stringContaining('"Stock", without records')]);
});
it.each([['one with the name was there before', tables('tbl1')], ['none was made', tables()], ['the base is out of reach', away('notAllowed')]])('says nothing when %s', async (_, answer) => {
  answers.push(answer);
  await tellLeftBehind(asked);
  expect(said).toEqual([]);
});
