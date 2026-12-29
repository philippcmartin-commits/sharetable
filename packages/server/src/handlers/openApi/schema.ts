import { MAX_BATCH, OPERATORS, READ_LIMITS, READ_ONLY_TYPES } from '@toastable/shared';
import type { FieldDescription, TableDescription } from '@toastable/shared';

/**
 * The JSON schemas of the OpenAPI file, built piece by piece. Only the keywords listed in `fits` of
 * `packages/server/test/openApi` are used, so values can be checked against them without a package.
 */
export type Schema = Record<string, unknown>;
const NULLABLE = (type: string, more: Record<string, unknown> = {}): Schema => ({ type: [type, 'null'], ...more });
const ONE_OF = (...options: Schema[]): Schema => ({ oneOf: options });
const USER: Schema = {
  type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } },
  required: ['id', 'name'], additionalProperties: false,
};
const ATTACHMENT: Schema = {
  type: 'object',
  properties: { id: { type: 'string' }, filename: { type: 'string' }, type: { type: 'string' }, size: { type: 'integer' }, url: { type: 'string' } },
  required: ['id', 'filename', 'type', 'size', 'url'], additionalProperties: false,
};
const LINK: Schema = {
  type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } },
  required: ['id', 'name'], additionalProperties: false,
};
/** A failed formula, as the API answers it. */
const CELL_ERROR: Schema = {
  type: 'object',
  properties: { error: { enum: ['ERROR', 'CIRCULAR', 'DIV_ZERO', 'NAN'] }, message: { type: 'string' } },
  required: ['error', 'message'], additionalProperties: false,
};
const selectValue = (names: readonly string[]): Schema => ({
  type: 'object',
  properties: { id: { type: 'string' }, name: { enum: [...names] }, color: { type: 'string' } },
  required: ['id', 'name', 'color'], additionalProperties: false,
});

/** One value of this field, as the API answers it in a record. */
function valueSchema(field: FieldDescription): Schema {
  const { type } = field;
  switch (type) {
    case 'text': case 'longText': case 'url': case 'email': case 'phone': return NULLABLE('string');
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating': case 'count': case 'autonumber': return NULLABLE('number');
    case 'checkbox': return NULLABLE('boolean');
    case 'date': return NULLABLE('string', { format: 'date' });
    case 'dateTime': return NULLABLE('string', { format: 'date-time' });
    case 'createdTime': case 'modifiedTime': return NULLABLE('string', { format: field.options.withTime ? 'date-time' : 'date' });
    case 'singleSelect': return ONE_OF({ type: 'null' }, selectValue(field.options.options.map((option) => option.name)));
    case 'multiSelect': return { type: ['array', 'null'], items: selectValue(field.options.options.map((option) => option.name)) };
    case 'singleUser': case 'createdBy': case 'modifiedBy': return ONE_OF({ type: 'null' }, USER);
    case 'multiUser': return { type: ['array', 'null'], items: USER };
    case 'attachment': return { type: ['array', 'null'], items: ATTACHMENT };
    case 'link': return { type: ['array', 'null'], items: LINK };
    case 'lookup': return {
      type: ['array', 'null'],
      items: {
        type: 'object', properties: { linkedRecordId: { type: 'string' }, value: {} },
        required: ['linkedRecordId', 'value'], additionalProperties: false,
      },
    };
    case 'rollup': case 'formula': return ONE_OF(
      { type: 'null' }, { type: 'string' }, { type: 'number' }, { type: 'boolean' },
      { type: 'array', items: ONE_OF({ type: 'string' }, { type: 'number' }, { type: 'boolean' }) },
      CELL_ERROR,
    );
    case 'button': return field.options.address ? ONE_OF({ type: 'null' }, { type: 'string', format: 'uri' }, CELL_ERROR) : { type: 'null' };
  }
}

/** Something that exists, by its ID or as an object. Bare text also stands for it when the request has `convertText`. */
const known = (...keys: ('id' | 'name')[]): Schema =>
  ONE_OF({ type: 'string' }, ...keys.map((key) => ({ type: 'object', properties: { [key]: { type: 'string' } }, required: [key] })));

/** One value of this field, as a request may send it: the stored shape, the shape of an answer, or with `convertText` a text. */
function writeValueSchema(field: FieldDescription): Schema {
  switch (field.type) {
    case 'text': case 'longText': case 'url': case 'email': case 'phone': case 'date': case 'dateTime': return NULLABLE('string');
    case 'singleSelect': return ONE_OF({ type: 'null' }, ...(known('id', 'name')['oneOf'] as Schema[]));
    case 'singleUser': return ONE_OF({ type: 'null' }, ...(known('id')['oneOf'] as Schema[]));
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating':
      return ONE_OF({ type: 'number' }, { type: 'string' }, { type: 'null' });
    case 'checkbox': return ONE_OF({ type: 'boolean' }, { type: 'string' }, { type: 'null' });
    case 'multiSelect': case 'multiUser': case 'link':
      return ONE_OF({ type: 'array', items: field.type === 'multiSelect' ? known('id', 'name') : known('id') }, { type: 'string' }, { type: 'null' });
    case 'attachment': return { type: ['array', 'null'], items: known('id') };
    default: return { type: 'null' };
  }
}

/** The `fields` object of a write: every field the person may change, keyed by field ID or name. */
function fieldsForWrite(table: TableDescription): Schema {
  const properties: Record<string, Schema> = {};
  for (const field of table.fields) {
    if (field.access !== 'editable' || READ_ONLY_TYPES.has(field.type)) continue;
    properties[field.id] = { ...writeValueSchema(field), description: field.name };
  }
  return { type: 'object', description: 'One entry per field, keyed by field ID or name.', properties, additionalProperties: false };
}

/** One record of this table, as the API answers it. Requests accept field names instead of IDs. */
export function recordSchema(table: TableDescription): Schema {
  const properties: Record<string, Schema> = {};
  for (const field of table.fields) {
    properties[field.id] = {
      ...valueSchema(field), description: field.name, ...(field.access === 'readOnly' ? { readOnly: true } : {}),
    };
  }
  return {
    type: 'object', title: table.name,
    description: `A record of ${table.name}. Requests may key the fields by ID or by name.`,
    properties: {
      id: { type: 'string' }, number: { type: 'integer' }, revision: { type: 'integer' }, createdAt: { type: 'string', format: 'date-time' },
      fields: { type: 'object', properties, additionalProperties: false },
    },
    required: ['id', 'number', 'revision', 'createdAt', 'fields'], additionalProperties: false,
  };
}

/** What every route answers when it refuses. The message says what to do. */
export function errorSchema(): Schema {
  return {
    type: 'object',
    properties: {
      error: {
        type: 'object',
        properties: {
          code: { type: 'string' }, message: { type: 'string' },
          path: { type: 'array', items: ONE_OF({ type: 'string' }, { type: 'integer' }) },
          retryAfter: { type: 'integer' }, requestId: { type: 'string' },
        },
        required: ['code', 'message'], additionalProperties: false,
      },
    },
    required: ['error'], additionalProperties: false,
  };
}

/** A filter of a query: conditions on fields, combined with all or any. */
export function filterSchema(): Schema {
  const condition: Schema = {
    type: 'object',
    properties: {
      field: { type: 'string', description: 'A field ID or its name' },
      operator: { enum: [...OPERATORS] },
      value: ONE_OF({ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'array', items: { type: 'string' } }, { type: 'object', description: 'A day or a span of days, as in the filters of a view' }),
    },
    required: ['field', 'operator'], additionalProperties: false,
  };
  return {
    type: 'object',
    properties: {
      match: { enum: ['all', 'any'] },
      items: { type: 'array', maxItems: 100, items: ONE_OF({ $ref: '#/components/schemas/Filter' }, condition) },
    },
    required: ['match', 'items'], additionalProperties: false,
  };
}

const BATCH = { type: 'array', minItems: 1, maxItems: MAX_BATCH };

/** The body of `queryRecords`: filter, sort, page. */
export function queryBody(): Schema {
  return {
    type: 'object',
    properties: {
      viewId: { type: 'string', description: 'A view of the table, for its filter, sort and fields' },
      filter: { $ref: '#/components/schemas/Filter' },
      search: { type: 'string', maxLength: 200 },
      sort: {
        type: 'array', maxItems: 10,
        items: {
          type: 'object',
          properties: { field: { type: 'string' }, direction: { enum: ['asc', 'desc'] } },
          required: ['field', 'direction'], additionalProperties: false,
        },
      },
      fields: { type: 'array', maxItems: 500, items: { type: 'string' } },
      pageSize: { type: 'integer', minimum: 1, maximum: READ_LIMITS.pageWithExport },
      cursor: { type: 'string', maxLength: 500 },
      namesInAnswer: { type: 'boolean', default: false },
    },
    additionalProperties: false,
  };
}

/** The body of `createRecords` and `upsertRecords`. */
export function createBody(table: TableDescription, withMatchBy: boolean): Schema {
  const fields = fieldsForWrite(table);
  return {
    type: 'object',
    properties: {
      ...(withMatchBy ? { matchBy: { ...BATCH, maxItems: 5, items: { type: 'string' } } } : {}),
      records: {
        ...BATCH,
        items: { type: 'object', properties: { fields }, required: ['fields'], additionalProperties: false },
      },
      convertText: { type: 'boolean', default: false },
      namesInAnswer: { type: 'boolean', default: false },
    },
    required: [...(withMatchBy ? ['matchBy'] : []), 'records'], additionalProperties: false,
  };
}

/** The body of `updateRecords`. */
export function updateBody(table: TableDescription): Schema {
  const fields = fieldsForWrite(table);
  return {
    type: 'object',
    properties: {
      records: {
        ...BATCH,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            fields: { ...fields, minProperties: 1 },
            ifRevision: { type: 'integer', minimum: 0 },
          },
          required: ['id', 'fields'], additionalProperties: false,
        },
      },
      convertText: { type: 'boolean', default: false },
      namesInAnswer: { type: 'boolean', default: false },
    },
    required: ['records'], additionalProperties: false,
  };
}

/** The body of `deleteRecords`. */
export function deleteBody(): Schema {
  return { type: 'object', properties: { ids: { ...BATCH, items: { type: 'string' } } }, required: ['ids'], additionalProperties: false };
}
