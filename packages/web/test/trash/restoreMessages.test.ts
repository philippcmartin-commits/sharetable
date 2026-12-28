import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { RestoreAnswer } from '@sharetable/shared';
import { restoreMessages } from '../../src/trash/restoreMessages.ts';

const answer = (more: Partial<RestoreAnswer> = {}): RestoreAnswer => ({
  name: '', emptiedLinks: [], warnings: [], ...more,
});

describe('restoreMessages', () => {
  it('says the name that came back', () => {
    expect(restoreMessages('Invoices', answer({ name: 'Invoices' }))).toEqual(['"Invoices" was restored.']);
    expect(restoreMessages('Invoices', answer({ name: 'Invoices (2)' }))).toEqual(['Restored as "Invoices (2)".']);
    expect(restoreMessages('', answer())).toEqual(['Restored.']);
  });

  it('counts emptied links and repeats each warning', () => {
    const emptiedLinks = [
      { recordId: newId('record'), fieldId: newId('field') },
      { recordId: newId('record'), fieldId: newId('field') },
    ];
    expect(restoreMessages('Amount', answer({ emptiedLinks, warnings: ['One', 'Two'] }))).toEqual([
      '"Amount" was restored.', '2 links were emptied.', 'One', 'Two',
    ]);
  });
});
