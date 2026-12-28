/**
 * Checks a value against the JSON schema keywords that `openApiDocument` uses, and no others: a keyword that the document
 * uses but this checker does not know fails the test that runs it. No packages.
 */

type Schema = Record<string, unknown>;
const KEYWORDS: ReadonlySet<string> = new Set(['$ref', 'type', 'enum', 'oneOf', 'allOf', 'properties', 'items', 'required', 'additionalProperties', 'minItems', 'maxItems', 'minProperties', 'description', 'readOnly', 'default', 'format', 'title', 'example']);
const isSchema = (value: unknown): value is Schema => typeof value === 'object' && value !== null && !Array.isArray(value);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const matchesType = (name: string, value: unknown): boolean => {
  if (name === 'null') return value === null;
  if (name === 'array') return Array.isArray(value);
  if (name === 'integer') return typeof value === 'number' && Number.isInteger(value);
  return typeof value === name;
};

/** Throws when `value` does not fit `schema`. `at` says where, for the message. `resolve` turns a `$ref` into its schema. */
export function fits(schema: unknown, value: unknown, at: string, resolve: (ref: string) => unknown): void {
  if (!isSchema(schema)) throw new Error(`${at}: the schema is not an object`);
  for (const key of Object.keys(schema)) {
    if (!KEYWORDS.has(key)) throw new Error(`${at}: the keyword "${key}" is used but not checked here`);
  }
  if ('$ref' in schema) {
    const ref = schema['$ref'];
    if (typeof ref !== 'string') throw new Error(`${at}: the $ref is not a text`);
    fits(resolve(ref), value, `${at} (${ref})`, resolve);
    return;
  }
  if ('allOf' in schema) {
    for (const part of schema['allOf'] as unknown[]) fits(part, value, at, resolve);
  }
  if ('oneOf' in schema) {
    const options = schema['oneOf'] as unknown[];
    const matching = options.filter((option) => { try { fits(option, value, `${at} (oneOf)`, resolve); return true; } catch { return false; } });
    if (matching.length !== 1) throw new Error(`${at}: the value fits ${matching.length} of the oneOf options, not exactly one`);
    return;
  }
  if ('type' in schema) {
    const kinds = Array.isArray(schema['type']) ? schema['type'] as string[] : [schema['type'] as string];
    if (!kinds.some((kind) => matchesType(kind, value))) throw new Error(`${at}: ${JSON.stringify(value)} is not of type ${kinds.join(' or ')}`);
  }
  if ('enum' in schema && !(schema['enum'] as unknown[]).some((option) => same(option, value))) {
    throw new Error(`${at}: ${JSON.stringify(value)} is not one of the allowed values`);
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    if ('required' in schema) {
      for (const key of schema['required'] as string[]) {
        if (!(key in value)) throw new Error(`${at}: ${key} is missing`);
      }
    }
    const properties = ('properties' in schema ? schema['properties'] : null) as Schema | null;
    const extra = ('additionalProperties' in schema ? schema['additionalProperties'] : null) as boolean | Schema | null;
    for (const [key, part] of Object.entries(value as Record<string, unknown>)) {
      if (properties && key in properties) fits(properties[key], part, `${at}.${key}`, resolve);
      else if (extra === false) throw new Error(`${at}.${key}: the schema has no such property`);
      else if (isSchema(extra)) fits(extra, part, `${at}.${key}`, resolve);
    }
    if ('minProperties' in schema && Object.keys(value as Record<string, unknown>).length < Number(schema['minProperties'])) {
      throw new Error(`${at}: not enough properties`);
    }
  }
  if (Array.isArray(value) && 'items' in schema) {
    for (const [index, part] of value.entries()) fits(schema['items'], part, `${at}[${index}]`, resolve);
  }
  if ('minItems' in schema && Array.isArray(value) && value.length < Number(schema['minItems'])) throw new Error(`${at}: not enough items`);
  if ('maxItems' in schema && Array.isArray(value) && value.length > Number(schema['maxItems'])) throw new Error(`${at}: too many items`);
}
