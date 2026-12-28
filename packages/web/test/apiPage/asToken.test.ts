import type { FieldDescription, TableDescription, TokenView } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { asToken, tokensIn } from '../../src/apiPage/asToken.ts';

const BASE = 'app1';
const field = (id: string, type: string, options: object = {}): FieldDescription => ({ id, name: id, description: '', type, options, access: 'editable' }) as unknown as FieldDescription;
const table = (id: string, fields: FieldDescription[]): TableDescription => ({ id, name: id, permissions: ['record.read', 'record.create', 'record.update', 'record.delete', 'comment.create', 'schema.manage'], fields, views: [] }) as unknown as TableDescription;
const TABLES = [table('projects', [field('title', 'text'), field('client', 'link', { tableId: 'clients' }), field('sum', 'formula'), field('papers', 'attachment')]), table('clients', [field('name', 'text')])];
const token = (more: object): TokenView => ({ id: 'tok1', name: 'T', baseIds: [], tables: [], canWrite: false, canWriteScripts: false, ...more }) as unknown as TokenView;
const chosen = (...tables: [string, string[]][]) => token({ tables: tables.map(([tableId, rights]) => ({ tableId, rights, baseId: BASE })) });
const editable = (one: TableDescription | undefined) => one?.fields.filter(({ access }) => access === 'editable').map(({ id }) => id);

it('shows a whole base as the person has it, and a token that reads without anything to write', () => {
  expect(asToken(TABLES, BASE, token({ baseIds: [BASE], canWrite: true }))).toEqual(TABLES);
  const read = asToken(TABLES, BASE, token({ baseIds: [BASE] }));
  expect(read.map(({ permissions }) => permissions)).toEqual([['record.read'], ['record.read']]);
  expect(read.flatMap((one) => editable(one))).toEqual([]);
});
it('shows only chosen tables, with links closed to the others', () => {
  const [one, ...rest] = asToken(TABLES, BASE, chosen(['projects', ['read', 'change']]));
  expect(rest).toEqual([]);
  expect(one?.permissions).toEqual(['record.read', 'record.update']);
  expect(editable(one)).toContain('title');
  expect(editable(one)).not.toContain('client');
  expect(editable(one)).not.toContain('papers');
  expect(editable(asToken(TABLES, BASE, chosen(['projects', ['read', 'change', 'files']], ['clients', ['read']]))[0])).toEqual(expect.arrayContaining(['client', 'papers']));
});
it('shows a token that only adds just the fields that it can fill', () => {
  const [one] = asToken(TABLES, BASE, chosen(['projects', ['create']]));
  expect(one?.permissions).toEqual(['record.create']);
  expect(one?.fields.map(({ id }) => id)).toEqual(['title']);
});
it('offers only the tokens that do something in this base', () => {
  const all = [token({ baseIds: [BASE] }), token({ baseIds: ['app2'] }), chosen(['projects', ['read']])];
  expect(tokensIn(all, BASE)).toEqual([all[0], all[2]]);
});
