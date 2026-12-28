import { newId } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { office } from '../automationApi/office.ts';
import { wizard } from './files/importing.ts';
import { craft } from './zip/craft.ts';

it('values at the edge that no request would save', async () => {
  const s = await office();
  const w = wizard({ send: (method, path, body) => s.send('ada', method, path, body) }, s.workspaceId);
  const field = (name: string, type: string, options: unknown = {}, more = {}) => ({ id: newId('field'), name, type, options, ...more });
  const [name, number, date, link] = [field('Name', 'text'), field('N', 'number', { precision: 1 }), field('D', 'date', {}), field('U', 'url')];
  const sum = field('F', 'formula', { formula: `{${number.id}} * {${number.id}}` });
  const one = { id: newId('table'), name: 'T', primaryFieldId: name.id, fields: [name, number, date, link, sum], views: [], records: 0 };
  const line = (cells: object, more: object = {}) => ({ id: newId('record'), createdAt: '2020-01-01T00:00:00.000Z', cells, ...more });
  const lines = [
    line({ [name.id]: 'ok', [number.id]: 1 }), line({ [name.id]: 'big', [number.id]: 1e308 }), line({ [name.id]: 'date', [date.id]: '9999-12-31' }), line({ [name.id]: 'date0', [date.id]: '0000-01-01' }),
    line({ [name.id]: 'js', [link.id]: 'javascript:alert(1)' }), line({ [name.id]: 'proto', ['__proto__']: 'x' }), line({ [name.id]: '\u0000\u202e' }), line({ [name.id]: 'far' }, { createdAt: '9999-12-31T23:59:59.999Z' }),
    line({ [name.id]: 'nr' }, { number: 9_007_199_254_740_991 }), line({ [name.id]: '\ud800 alone' }), line({ [name.id]: 'long'.repeat(100_000) }), line({ [name.id]: '=cmd|1!A1' }),
  ];
  for (const [nr, record] of lines.entries()) {
    const parcel = { format: 'sharetable-parcel', version: 1, from: { program: 'x', id: null, readAt: '2026-12-01T10:00:00.000Z' }, base: { name: `B${nr}`, timeZone: 'UTC' }, people: [], tables: [{ ...one, records: 1 }], automations: [], interfaces: [], left: [] };
    const { path } = await w.begin({ 'x.zip': craft([{ name: 'parcel.json', text: JSON.stringify(parcel) }, { name: `records/${one.id}.jsonl`, text: JSON.stringify(record) }]) });
    const state = await w.start(path);
    if (state.status !== 'ready') { await s.send('ada', 'DELETE', path); continue; }
    const base = await s.must('ada', 'GET', `/bases/${state.baseId}`);
    const table = base.tables[0];
    const all = `/bases/${state.baseId}/tables/${table.id}/records`;
    const read = await s.send('ada', 'POST', `${all}/query`, {});
    const id = read.body.records?.[0]?.id;
    const saved = await s.send('ada', 'PATCH', all, { records: [{ id, fields: { [table.fields[0].id]: 'x' } }] });
    const next = await s.send('ada', 'POST', all, { records: [{ fields: { [table.fields[0].id]: 'new' } }] });
    const again = await s.send('ada', 'POST', `${all}/query`, {});
    expect([read.status, saved.status, next.status, again.status], String(nr)).toEqual([200, 200, 200, 200]);
  }
}, 60_000);
