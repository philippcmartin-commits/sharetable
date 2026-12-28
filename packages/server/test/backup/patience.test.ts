import { expect, it } from 'vitest';
import { patiently } from '../../src/backup/shelf.ts';

const held = (code: string): Error => Object.assign(new Error('held'), { code });
it('a file that something holds for a moment is tried again, anything else is said at once', () => {
  let tries = 0;
  patiently(() => { if (++tries < 4) throw held('EPERM'); });
  expect(tries).toBe(4);
  tries = 0;
  expect(() => { patiently(() => { tries++; throw held('ENOSPC'); }); }).toThrow('held');
  expect(tries).toBe(1);
});
