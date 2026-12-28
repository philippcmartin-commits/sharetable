import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { MoveState } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { onlyOnce } from '../../src/movingIn/starting.ts';

const move = (name: string, kind: MoveState['kind'] = 'import'): MoveState => ({ id: newId('move'), kind, name }) as MoveState;
function world() {
  const all: MoveState[] = [move('Plan')];
  const started: string[] = [];
  const start = onlyOnce(async () => [...all]);
  return {
    all, started,
    /** The server begins, and the answer arrives or not. */
    begin: (source: string, name: string, lost?: ApiError) => start({ source, name }, async () => { started.push(`${source} ${name}`); const made = move(name); all.push(made); if (lost) throw lost; return made; }),
    refuse: (source: string, name: string, error: ApiError) => start({ source, name }, async () => { started.push(`${source} ${name}`); throw error; }),
  };
}
const offline = new ApiError('offline', 'x', [], null);

it('finds what was started when the answer was lost, and starts nothing more', async () => {
  const { all, started, begin } = world();
  await expect(begin('a', 'Plan', offline)).rejects.toBe(offline);
  expect(await begin('a', 'Plan')).toBe(all[1]);
  expect(started).toEqual(['a Plan']);
  // It has been shown by now, so whoever starts once more wants one more.
  expect(await begin('a', 'Plan')).toBe(all[2]);
});
it('starts again when nothing had begun, whatever else began meanwhile', async () => {
  const { all, started, begin, refuse } = world();
  await expect(refuse('a', 'Plan', offline)).rejects.toBe(offline);
  all.push(move('Plan', 'snapshot'));
  expect(await begin('a', 'Plan')).toBe(all[2]);
  expect(started).toHaveLength(2);
});
it('doesn’t look for anything after a clear no', async () => {
  const { all, started, begin, refuse } = world();
  await expect(refuse('a', 'Plan', new ApiError('conflict', 'x', [], null))).rejects.toThrow();
  all.push(move('Plan'));
  expect(await begin('a', 'Plan')).toBe(all[2]);
  expect(started).toHaveLength(2);
});
it('starts another base, or the same one with another name, after an answer was lost', async () => {
  const { all, started, begin } = world();
  await expect(begin('a', 'First', offline)).rejects.toBe(offline);
  expect((await begin('b', 'Second')).name).toBe('Second');
  expect((await begin('b', 'First')).id).toBe(all[3]!.id);
  expect((await begin('a', 'Third')).name).toBe('Third');
  expect(started).toEqual(['a First', 'b Second', 'b First', 'a Third']);
  // And the first one is still known, not mistaken for one that was started since.
  expect(await begin('a', 'First')).toBe(all[1]);
  expect(started).toHaveLength(4);
});
it('doesn’t take an import from another tab for its own', async () => {
  const { all, started, begin, refuse } = world();
  await expect(refuse('a', 'Plan', offline)).rejects.toBe(offline);
  all.push(move('Something else'));
  expect(await begin('a', 'Plan')).toBe(all[2]);
  expect(started).toHaveLength(2);
});
it('doesn’t take one that it has shown for another with the same name', async () => {
  const { all, started, begin, refuse } = world();
  await expect(refuse('a', 'Plan', offline)).rejects.toBe(offline);
  expect(await begin('b', 'Plan')).toBe(all[1]);
  expect(await begin('a', 'Plan')).toBe(all[2]);
  expect(started).toEqual(['a Plan', 'b Plan', 'a Plan']);
});
it('stays unsure as long as the server can’t be asked', async () => {
  const all: MoveState[] = [];
  let isDown = false;
  const start = onlyOnce(async () => { if (isDown) throw offline; return [...all]; });
  const begin = async (): Promise<MoveState> => { all.push(move('Plan')); isDown = true; throw offline; };
  await expect(start({ source: 'a', name: 'Plan' }, begin)).rejects.toBe(offline);
  await expect(start({ source: 'a', name: 'Plan' }, begin)).rejects.toBe(offline);
  isDown = false;
  expect(await start({ source: 'a', name: 'Plan' }, begin)).toBe(all[0]);
  expect(all).toHaveLength(1);
});
