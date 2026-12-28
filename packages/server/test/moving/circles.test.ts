import { newId, parcelSchema } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { lookAtStructure } from '../../src/data/moving/unpack/look.ts';
import { office } from '../automationApi/office.ts';

const field = (name: string, type = 'text', options: unknown = {}) => ({ id: newId('field'), name, type, options });
/** `rounds`: fields of which each stands on a circle as soon as it names the records. `wide`: tables with 1000 fields beside them. */
function circles(rounds: number, wide: number) {
  const self = newId('table');
  const link = field('L', 'link', { tableId: self, reverseFieldId: null, side: 'from', single: false });
  const c = [...Array.from({ length: rounds }, (_, nr) => field(`F${nr}`, 'formula', { formula: `{${link.id}} & "${nr}"` })), link];
  const table = (fields: ReturnType<typeof field>[], id = newId('table')) => ({ id, name: 'T', primaryFieldId: fields[0]!.id, fields, views: [], records: 0 });
  const others = Array.from({ length: wide }, () => { const a = field('A'); return table([a, ...Array.from({ length: 999 }, (_, nr) => field(`G${nr}`, 'formula', { formula: `{${a.id}}` }))]); });
  return parcelSchema.parse({ format: 'sharetable-parcel', version: 1, from: { program: 'x', id: null, readAt: '2026-12-01T10:00:00.000Z' }, base: { name: 'B', timeZone: 'UTC' }, people: [], tables: [table(c, self), ...others], automations: [], interfaces: [], left: [] });
}
it.each([[10, 4], [900, 4]])('%i formulas that could each stand on a circle, beside %i wide tables, are settled in one go', async (rounds, wide) => {
  const s = await office();
  const parcel = circles(rounds, wide);
  let [last, gap] = [performance.now(), 0];
  const timer = setInterval(() => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; }, 5);
  const { left } = await lookAtStructure(s.db, parcel);
  clearInterval(timer);
  // Only the one that named the records. Then a plain field does, and the others have nothing to do with it.
  expect(left.filter(({ why }) => why.includes('would need its own result'))).toHaveLength(1);
  expect(gap).toBeLessThan(3000);
}, 200_000);
