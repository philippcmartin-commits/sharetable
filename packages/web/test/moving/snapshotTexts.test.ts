import { expect, it } from 'vitest';
import { locale, newId } from '@sharetable/shared';
import { byText, contentText, nameForCopy, nameOf } from '../../src/moving/snapshots/snapshotTexts.ts';

it('says who took a snapshot, or why it was taken by itself', () => {
  expect(byText({ reason: 'person', takenBy: { id: newId('user'), name: 'Ada' } })).toBe('By Ada');
  expect(byText({ reason: 'person', takenBy: null })).toBe('By somebody whose account is gone');
  expect(byText({ reason: 'daily', takenBy: null })).toBe('Taken by itself, once a day');
  expect(byText({ reason: 'purge', takenBy: null })).toBe('Taken by itself, before a table was deleted for good');
});
it('calls one that was taken by itself by its day, and leaves the names that people gave', () => {
  const name = '2026-12-05';
  expect([nameOf({ name, reason: 'daily' }), nameOf({ name, reason: 'purge' }), nameOf({ name, reason: 'person' })]).toEqual(['December 5, 2026', 'December 5, 2026', name].map((one, at) => (at < 2 ? new Date(name).toLocaleDateString(locale(), { dateStyle: 'long', timeZone: 'UTC' }) : one)));
});
it('says what is in it, and files only if there are any', () => {
  expect(contentText({ size: 1_500_000, tables: 1, records: 2, files: 0 })).toBe(`1 table · 2 records · ${(1.5).toLocaleString()} MB`);
  expect(contentText({ size: 900, tables: 3, records: 1, files: 1 })).toBe('3 tables · 1 record · 1 file · 900 B');
});
it('suggests the day by the clock of the base, and never a name that is too long or cut inside a sign', () => {
  expect(nameForCopy('Plan', '2026-12-26T23:30:00.000Z', 'Europe/Berlin')).toBe('Plan (2026-12-27)');
  expect(nameForCopy('Plan', '2026-12-26T23:30:00.000Z', 'America/New_York')).toBe('Plan (2026-12-26)');
  expect(nameForCopy('🌍'.repeat(200), '2026-12-26T10:00:00.000Z', 'UTC')).toBe(`${'🌍'.repeat(100)} (2026-12-26)`);
});
