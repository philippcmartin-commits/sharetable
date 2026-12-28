import { describe, expect, it } from 'vitest';
import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { openApiDocument } from '../../src/handlers/openApi/build.ts';

const fld = (id: string, tableId: string, name: string, more: Partial<FieldDescription> = {}): FieldDescription =>
  ({ id: id as Id<'field'>, tableId: tableId as Id<'table'>, name, description: '', type: 'text', options: {}, access: 'editable', ...more }) as FieldDescription;
const table = (id: string, name: string, fields: FieldDescription[]): TableDescription =>
  ({ id: id as Id<'table'>, name, description: '', permissions: ['record.read', 'record.create', 'record.update', 'record.delete'], primaryFieldId: fields[0]?.id ?? null, fields, views: [] });
const base = (tables: TableDescription[]): BaseDescription =>
  ({ id: 'appAbcdefghijklmn' as Id<'base'>, name: 'API Base', timeZone: 'UTC', workspaceId: 'wspAbcdefghijklmn' as Id<'workspace'>, permissions: ['record.read'], tables });

/** A name with everything that could trip a reference up. */
const ROUGH = 'Pro"jects \\ $\nDone';
const doc = () => openApiDocument(base([
  table('tbl11111111111111', 'Projects', [
    fld('fld11111111111111', 'tbl11111111111111', 'Name'),
    fld('fld22222222222222', 'tbl11111111111111', 'Note', { access: 'readOnly' }),
    fld('fld33333333333333', 'tbl11111111111111', 'State', {
      type: 'singleSelect',
      options: { options: [
        { id: 'opt11111111111111' as Id<'option'>, name: 'Open', color: 'red' },
        { id: 'opt22222222222222' as Id<'option'>, name: 'Done', color: 'green' },
      ] },
    }),
  ]),
  table('tbl22222222222222', ROUGH, [fld('fld44444444444444', 'tbl22222222222222', 'Name')]),
]));

const refsOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(refsOf);
  if (typeof value !== 'object' || value === null) return [];
  const found: string[] = [];
  for (const [key, part] of Object.entries(value as Record<string, unknown>)) {
    if (key === '$ref' && typeof part === 'string') found.push(part);
    else found.push(...refsOf(part));
  }
  return found;
};
const operations = (): { id: string; responses: Record<string, unknown> }[] => {
  const ops: { id: string; responses: Record<string, unknown> }[] = [];
  for (const methods of Object.values(doc().paths)) {
    for (const operation of Object.values(methods)) {
      ops.push({ id: operation['operationId'] as string, responses: operation['responses'] as Record<string, unknown> });
    }
  }
  return ops;
};

describe('the document', () => {
  it('keeps its own schemas when a table is called like one of them, and names every schema as OpenAPI allows', () => {
    const { schemas } = openApiDocument(base([table('tbl33333333333333', 'Error', []), table('tbl44444444444444', 'Zoë & co', [])])).components;
    expect(schemas['Error']?.['required']).toEqual(['error']);
    expect(schemas['tbl33333333333333']?.['title']).toBe('Error');
    for (const name of Object.keys(schemas)) expect(name).toMatch(/^[A-Za-z0-9._-]+$/);
  });
  it('resolves every $ref', () => {
    for (const ref of refsOf(doc())) {
      expect(ref.startsWith('#/components/schemas/')).toBe(true);
      const name = decodeURIComponent(ref.split('/').at(-1) ?? '');
      expect(doc().components.schemas[name], `no schema named ${name}`).toBeDefined();
    }
  });
  it('gives every path an operationId, and each one only once', () => {
    const ids = operations().map((operation) => operation.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('has the six record operations per visible table, at its real address', () => {
    const ids = operations().map((operation) => operation.id);
    for (const table of [{ name: 'Projects', id: 'tbl11111111111111' }, { name: ROUGH, id: 'tbl22222222222222' }]) {
      const stem = table.name.replace(/[^A-Za-z0-9]/g, '') || 'table';
      for (const kind of ['list', 'read', 'create', 'update', 'upsert', 'delete']) expect(ids).toContain(`${kind}${stem}`);
      expect(doc().paths[`/api/v1/bases/${'appAbcdefghijklmn'}/tables/${table.id}/records`]).toBeDefined();
    }
  });
  it('marks read-only fields and names the options of a select as enum', () => {
    const schema = doc().components.schemas['tbl11111111111111'] as Record<string, unknown>;
    const top = schema['properties'] as Record<string, unknown>;
    const wrapper = top['fields'] as Record<string, unknown>;
    const fields = wrapper['properties'] as Record<string, Record<string, unknown>>;
    expect(fields['fld22222222222222']?.['readOnly']).toBe(true);
    expect('readOnly' in (fields['fld11111111111111'] ?? {})).toBe(false);
    const select = fields['fld33333333333333'] as { oneOf: { properties: { name: { enum: string[] } } }[] };
    expect(select.oneOf[1]?.properties.name.enum).toEqual(['Open', 'Done']);
  });
  it('limits the batch sizes', () => {
    const methods = doc().paths[`/api/v1/bases/${'appAbcdefghijklmn'}/tables/tbl11111111111111/records`] as Record<string, { requestBody: { content: { 'application/json': { schema: Record<string, unknown> } } } }>;
    const body = (method: string): Record<string, unknown> => methods[method]?.requestBody.content['application/json'].schema ?? {};
    const records = (schema: Record<string, unknown>) => schema['properties'] as Record<string, Record<string, unknown>>;
    expect(records(body('post'))['records']?.['maxItems']).toBe(50);
    expect(records(body('put'))['matchBy']?.['maxItems']).toBe(5);
    expect(records(body('put'))['matchBy']?.['minItems']).toBe(1);
    const deletes = doc().paths[`/api/v1/bases/${'appAbcdefghijklmn'}/tables/tbl11111111111111/records/delete`] as Record<string, { requestBody: { content: { 'application/json': { schema: Record<string, unknown> } } } }>;
    expect(records(deletes['post']?.requestBody.content['application/json'].schema ?? {})['ids']?.['maxItems']).toBe(50);
  });
  it('answers every refusal with the one shared Error', () => {
    for (const operation of operations()) {
      const refused = operation.responses['default'] as { content: { 'application/json': { schema: { $ref: string } } } };
      expect(refused.content['application/json'].schema.$ref).toBe('#/components/schemas/Error');
    }
  });
});
