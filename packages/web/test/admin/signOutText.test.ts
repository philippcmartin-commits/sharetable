import { expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { memberChanges } from '../../src/admin/memberChanges.ts';
import { signOutText } from '../../src/admin/signOutText.ts';

const people = ['Ada', 'Ben', 'Cleo', 'Dora', 'Emil', 'Finn'].map((name) => ({ id: `usr${name}`, name }));
it('names who will be signed out', () => {
  expect(signOutText([], 'usrAda')).toBe('');
  expect(signOutText(people.slice(1, 2), 'usrAda')).toBe('Ben will be signed out and has to sign in again.');
  expect(signOutText(people.slice(1, 4), 'usrAda')).toBe('Ben, Cleo and Dora will be signed out and have to sign in again.');
  expect(signOutText(people.slice(1), 'usrAda')).toBe('Ben, Cleo, Dora and 2 others will be signed out and have to sign in again.');
});
it('says that this session stays', () => {
  expect(signOutText(people.slice(0, 1), 'usrAda')).toBe('You stay signed in here, and have to sign in again everywhere else.');
  expect(signOutText(people.slice(0, 2), 'usrAda')).toBe('Ben will be signed out and has to sign in again. You stay signed in here, and have to sign in again everywhere else.');
});
it('a change of members has only who was ticked or unticked', () => {
  const [ada, ben, cleo] = people.map(({ id }) => id as Id<'user'>) as [Id<'user'>, Id<'user'>, Id<'user'>];
  expect(memberChanges([ada, ben], new Set([ben, cleo]))).toEqual({ add: [cleo], remove: [ada] });
  expect(memberChanges([ada], new Set([ada]))).toEqual({ add: [], remove: [] });
});
