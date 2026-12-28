import { expect, it } from 'vitest';
import { spoken, t } from '@sharetable/shared';
import { apart } from '../../src/data/automations/progress.ts';
import { reason, toldReason } from '../../src/data/automations/reasons.ts';
import { inLanguage } from '../../src/language/inLanguage.ts';
import { asValue, inARow, quoted } from '../../src/language/said.ts';

const german = <T>(work: () => T): T => inLanguage('de', work);

it('stores why something was switched off in English, whoever set it off, and tells it in the language of the reader', () => {
  const stored = german(() => reason('tooOften', { times: '40' }));
  expect(stored).toBe('One record has started it 40 times within a minute. Check whether it starts itself, then switch it on again.');
  expect(toldReason(stored)).toBe(stored);
  expect(german(() => toldReason(stored))).toMatch(/^Ein Datensatz hat sie 40-mal in einer Minute gestartet\./);
});
it('keeps the names in a chain as they are, and leaves every other text alone', () => {
  const chain = reason('chain', { depth: '3', names: 'Status, {names}, Reminder: again' });
  expect(german(() => toldReason(chain))).toBe('Angehalten, weil sich 3 Automatisierungen hintereinander gestartet haben: Status, {names}, Reminder: again');
  expect(german(() => toldReason('Off since Monday'))).toBe('Off since Monday');
});
it('speaks English in work that a request only sets off', async () => {
  expect(await german(() => apart(async () => { await Promise.resolve(); return t('This page was deleted'); }))).toBe('This page was deleted');
});
it('puts texts and names in a row in the language of the reader', () => {
  expect(quoted(['A', 'B'])).toEqual(inARow([quoted(['A']), quoted(['B'])]));
  expect([spoken(quoted(['A', 'B', 'C', 'D', 'E', 'F', 'G'])), german(() => spoken(quoted(['A', 'B'])))]).toEqual(['“A”, “B”, “C”, “D”, “E” and 2 more', '„A“, „B“']);
  expect(german(() => spoken(inARow(['This page was deleted', 'Ada'].map(asValue))))).toBe('Diese Seite wurde gelöscht, Ada');
});
