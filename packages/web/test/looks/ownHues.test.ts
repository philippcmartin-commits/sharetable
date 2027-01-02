import { expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { WorkspaceSummary } from '@toastable/shared';
import { ownHues } from '../../src/looks/ownHues.ts';

const workspace = (count: number): WorkspaceSummary => ({ id: newId('workspace'), name: 'Studio', permissions: [], bases: Array.from({ length: count }, (_, nr) => ({ id: newId('base'), name: `Base ${nr}` })) });
it('the bases of a workspace have different colours, and a new one changes no other', () => {
  const studio = workspace(8);
  const hues = ownHues([studio]);
  expect(new Set(studio.bases.map(({ id }) => hues.get(id))).size).toBe(8);
  const bigger = { ...studio, bases: [...studio.bases, ...workspace(5).bases] };
  const after = ownHues([workspace(3), bigger]);
  expect(studio.bases.map(({ id }) => after.get(id))).toEqual(studio.bases.map(({ id }) => hues.get(id)));
  expect(bigger.bases.every(({ id }) => after.get(id) !== undefined)).toBe(true);
});
