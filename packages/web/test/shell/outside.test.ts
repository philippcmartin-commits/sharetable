import { expect, it } from 'vitest';
import type { WorkspaceSummary } from '@sharetable/shared';
import { isOutside, onlyBase } from '../../src/shell/outside.ts';

const base = (id: string, onlyInterfaces = false) => ({ id, name: '', ...(onlyInterfaces ? { onlyInterfaces } : {}) });
const place = (bases: object[], permissions: string[] = []) => ({ id: 'wsp', name: '', permissions, bases }) as unknown as WorkspaceSummary;

it('somebody from outside has interfaces and nothing else', () => {
  const all = [null, [], [place([base('a', true)])], [place([base('a', true)]), place([base('b', true)])], [place([base('a', true), base('b')])], [place([base('a', true)], ['base.manage'])]];
  expect(all.map(isOutside)).toEqual([false, false, true, true, false, false]);
  expect(all.map(onlyBase)).toEqual([null, null, 'a', null, null, null]);
});
