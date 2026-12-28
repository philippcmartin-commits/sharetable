import type { BaseDescription, OpenApiDocument, ScopedPermission, TableDescription } from '@sharetable/shared';
import { createBody, deleteBody, errorSchema, filterSchema, queryBody, recordSchema, updateBody } from './schema.ts';
import type { Schema } from './schema.ts';

const REF_ERROR: Schema = { $ref: '#/components/schemas/Error' };
const BEARER: { bearer: string[] } = { bearer: [] };
const bearer: Schema = BEARER;
const json = (schema: Schema): Schema => ({ content: { 'application/json': { schema } } });
/** A record schema goes by the ID of its table: a name may be "Error" or contain what OpenAPI does not allow there. */
const refTo = (table: TableDescription): Schema => ({ $ref: `#/components/schemas/${table.id}` });
const answerWith = (description: string, schema: Schema): Schema => ({
  200: { description, ...json(schema) },
  default: { description: 'The request was refused. The message says what to do.', ...json(REF_ERROR) },
});

/** What a query and a write answer have in common. */
const readAt = { type: 'number', description: 'When the server read this, milliseconds since 1970' };
const pageAnswer = (table: TableDescription): Schema => ({
  type: 'object',
  properties: { records: { type: 'array', items: refTo(table) }, cursor: { type: ['string', 'null'] }, readAt },
  required: ['records', 'cursor', 'readAt'],
});
const writeAnswer = (table: TableDescription): Schema => ({
  type: 'object',
  properties: {
    records: { type: 'array', items: refTo(table) },
    created: { type: 'array', items: { type: 'string' } },
    readAt,
  },
  required: ['records', 'readAt'],
});
const RECORD_ID = { name: 'recordId', in: 'path', required: true, schema: { type: 'string' } };

/** What a token that adds and doesn't read gets back. */
const addedAnswer = (table: TableDescription): Schema => ({
  type: 'object',
  properties: {
    records: { type: 'array', maxItems: 0, items: refTo(table) },
    added: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, fields: { type: 'object', description: 'Exactly as they were sent' } }, required: ['id', 'fields'] } },
    readAt,
  },
  required: ['records', 'added', 'readAt'],
});

/** Requests that this person or token may send. Any other would only be refused. */
interface Operation { end: string; method: 'get' | 'post' | 'patch' | 'put'; needs: readonly ScopedPermission[]; kind: string; summary: string; body?: Schema; more?: Schema; says: string; answer: Schema }
function operationsOf(table: TableDescription): Operation[] {
  const reads = table.permissions.includes('record.read');
  const all: Operation[] = [
    { end: '/query', method: 'post', needs: ['record.read'], kind: 'list', summary: `Filter, sort and page through ${table.name}`, body: queryBody(), says: 'One page of records.', answer: pageAnswer(table) },
    {
      end: '/{recordId}', method: 'get', needs: ['record.read'], kind: 'read', summary: `One record of ${table.name}`, more: { parameters: [RECORD_ID] },
      says: 'The record.', answer: { allOf: [refTo(table), { type: 'object', properties: { readAt }, required: ['readAt'] }] },
    },
    {
      end: '', method: 'post', needs: ['record.create'], kind: 'create', summary: `Create 1 to 50 records of ${table.name}, all or none`, body: createBody(table, false),
      says: 'The new records.', answer: reads ? writeAnswer(table) : addedAnswer(table),
    },
    { end: '', method: 'patch', needs: ['record.update'], kind: 'update', summary: 'Change only the fields sent, all records or none', body: updateBody(table), says: 'The records as they are now.', answer: writeAnswer(table) },
    { end: '', method: 'put', needs: ['record.update', 'record.create'], kind: 'upsert', summary: 'Update or create by matching fields', body: createBody(table, true), says: 'The updated and new records.', answer: writeAnswer(table) },
    {
      end: '/delete', method: 'post', needs: ['record.delete'], kind: 'delete', summary: 'Move 1 to 50 records to the trash', body: deleteBody(), says: 'The IDs of the deleted records.',
      answer: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] },
    },
  ];
  return all.filter(({ needs }) => needs.every((permission) => table.permissions.includes(permission)));
}

/**
 * The OpenAPI 3.1 document of one base, from the answer of `readBase`: one record schema per visible table and, at their real
 * addresses, those of the six record operations that work there. A hidden table, field or option appears nowhere.
 */
export function openApiDocument(base: BaseDescription): OpenApiDocument {
  const schemas: Record<string, Schema> = { Error: errorSchema(), Filter: filterSchema() };
  const paths: Record<string, Record<string, Schema>> = {};
  const taken = new Set<string>();
  for (const table of base.tables) {
    schemas[table.id] = recordSchema(table);
    const stem = table.name.replace(/[^A-Za-z0-9]/g, '') || 'table';
    const operationId = (kind: string): string => {
      const plain = `${kind}${stem}`;
      const id = taken.has(plain) ? `${plain}_${table.id}` : plain;
      taken.add(id);
      return id;
    };
    for (const { end, method, kind, summary, body, more = {}, says, answer } of operationsOf(table)) {
      const path = `/api/v1/bases/${base.id}/tables/${table.id}/records${end}`;
      paths[path] = {
        ...paths[path],
        [method]: { operationId: operationId(kind), summary, security: [bearer], ...more, ...(body ? { requestBody: { required: true, ...json(body) } } : {}), responses: answerWith(says, answer) },
      };
    }
  }
  return {
    openapi: '3.1.0', info: { title: base.name, version: '1' }, paths,
    components: { schemas, securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    security: [BEARER],
  };
}
