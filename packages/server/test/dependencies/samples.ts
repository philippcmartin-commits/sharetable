import { newId } from '@sharetable/shared';

type Schema = Record<string, any>;
const FIELD = 'ID like fld…';
const MARK = '<field>';
const MOST_DEEP = 3;

/**
 * Examples for a schema that together go through every choice in it, each choice once. So a new kind of step, page or condition is in them without anybody
 * adding it here. Rules that a JSON Schema can't say are not kept: the examples only show where IDs of fields can stand.
 */
export function samplesOf(schema: { toJSONSchema(options: object): unknown }): unknown[] {
  const whole = schema.toJSONSchema({ io: 'input', reused: 'inline', cycles: 'ref', unrepresentable: 'any' }) as Schema;
  return from(whole, whole, 0);
}
/** Empty: too deep. */
function from(schema: Schema, whole: Schema, depth: number): unknown[] {
  if (schema['$ref']) return depth >= MOST_DEEP ? [] : from(schema['$ref'] === '#' ? whole : whole['$defs'][String(schema['$ref']).split('/').at(-1)!], whole, depth + 1);
  const inside = (one: Schema): unknown[] => from(one, whole, depth);
  if (schema['description'] === FIELD) return [MARK];
  const kind = /^ID like (\w{3})…$/.exec(schema['description'] ?? '')?.[1];
  if (kind) return [`${kind}AAAAAAAAAAAAAA`];
  const choices = schema['anyOf'] ?? schema['oneOf'];
  if (choices) return choices.flatMap(inside);
  if ('const' in schema) return [schema['const']];
  if (schema['enum']) return [schema['enum'][0]];
  switch (schema['type']) {
    case 'object': return objects(schema, inside);
    case 'array': return inside(schema['items']).map((one) => [one]);
    case 'boolean': return [true, false];
    case 'number': case 'integer': return [schema['minimum'] ?? 1];
    case 'null': return [null];
    default: return ['x'];
  }
}
/** One choice differs from the first example at a time. */
function objects({ properties = {}, additionalProperties, propertyNames, required = [] }: Schema, inside: (one: Schema) => unknown[]): unknown[] {
  const all = Object.entries(properties as Record<string, Schema>).map(([key, one]) => [key, inside(one)] as const);
  if (typeof additionalProperties === 'object' && propertyNames) all.push([String(from(propertyNames, propertyNames, 0)[0]), inside(additionalProperties)]);
  if (all.some(([key, found]) => found.length === 0 && required.includes(key))) return [];
  const first = Object.fromEntries(all.flatMap(([key, found]) => (found.length > 0 ? [[key, found[0]]] : [])));
  return [first, ...all.flatMap(([key, found]) => found.slice(1).map((one) => ({ ...first, [key]: one })))];
}

/** The example with another field in each place, and which fields these are. */
export function withFields<T>(sample: T): { sample: T; ids: `fld${string}`[] } {
  const ids: `fld${string}`[] = [];
  const text = JSON.stringify(sample).replaceAll(MARK, () => { const id = newId('field'); ids.push(id); return id; });
  return { sample: JSON.parse(text) as T, ids };
}
