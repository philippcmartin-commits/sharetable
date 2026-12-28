import type { FieldDescription } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import type { ImportRow } from '../../src/importing/columns.ts';
import { existingShown, newShown, previewOf } from '../../src/importing/previewOf.ts';

const rows = Array.from({ length: 25 }, (_, index): ImportRow => ({ index, values: ['Tea', '1.234,5', '03/04/2026'] }));
const german = { decimal: ',' as const, dayFirst: true };
const writings = [german, german, german];

describe('the preview of an import', () => {
  it('shows the first 20 rows as the server will read them, only the taken columns', () => {
    const columns = [{ source: 1, name: ' ', type: 'number' as const, include: true }, { source: 2, name: ' Day ', type: 'date' as const, include: true }];
    const preview = previewOf(rows, newShown(columns), writings);
    expect(preview.headings).toEqual(['Column 2', 'Day']);
    expect(preview.types).toEqual(['number', 'date']);
    expect(preview.rows).toHaveLength(20);
    expect(preview.rows[0]).toEqual(['1234.5', '2026-04-03']);
  });
  it('takes names, types and options from the fields of an existing table, and leaves out what goes nowhere', () => {
    const field = { id: 'fldA', name: 'Drink', type: 'text', options: { some: 1 } } as unknown as FieldDescription;
    const preview = previewOf(rows, existingShown([field.id, null, 'fldGone' as typeof field.id], [field]), writings);
    expect(preview).toMatchObject({ headings: ['Drink'], types: ['text'], options: [{ some: 1 }] });
    expect(preview.rows[0]).toEqual(['Tea']);
  });
});
