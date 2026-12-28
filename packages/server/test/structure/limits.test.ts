import { BASE_LIMITS, TOO_MANY_FIELDS, newId } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { office } from '../automationApi/office.ts';

it('a base takes only so many fields that are worked out, and stays usable when it is full', async () => {
  const o = await office();
  const formula = (name: string) => ({ name, type: 'formula', options: { formula: '1 + 1' } });
  const first = await o.must('ada', 'POST', `${o.inBase}/tables`, { name: 'Many', fields: [{ name: 'A', type: 'text', options: {} }, formula('One')] });
  const like = o.db.prepare('SELECT * FROM fields WHERE id = ?').get(first.fieldIds[1])!;
  const copy = o.db.prepare('INSERT INTO fields (id, table_id, name, description, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  o.db.exec('BEGIN');
  for (let nr = 1; nr < BASE_LIMITS.computed; nr += 1) copy.run(newId('field'), like['table_id']!, `F${nr}`, '', 'formula', like['options']!, nr + 2, like['created_at']!);
  o.db.exec('COMMIT');
  const add = (field: object) => o.send('ada', 'POST', `${o.inBase}/tables/${first.id}/fields`, field);
  // One more than allowed, together with those that are there already.
  const refused = await add(formula('Too many'));
  expect([refused.status, refused.body.error.message]).toEqual([409, TOO_MANY_FIELDS]);
  expect((await add({ name: 'Plain', type: 'text', options: {} })).status).toBe(200);
}, 60_000);
