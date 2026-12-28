import { entriesOf, isBuffer, isDate, isMap, isObject, isSet } from './world/kinds.ts';
import { world } from './world/world.ts';

/**
 * A copy of a value of the script that is safe to send. What JSON would drop or bend without a word (NaN, functions, a Map) is an error,
 * because a cell would then be emptied instead of filled. `what` starts the sentence of the error.
 */
export function asData(value: unknown, what: string): unknown {
  return copy(value, what, []);
}

function copy(value: unknown, what: string, above: object[]): unknown {
  const refuse = (kind: string): never => { throw new TypeError(`${what}: ${kind} can't be sent or saved`); };
  switch (typeof value) {
    case 'string': case 'boolean': case 'undefined': return value;
    case 'number': return Number.isFinite(value) ? value : refuse('NaN or Infinity');
    case 'bigint': return refuse('a BigInt');
    case 'symbol': return refuse('a symbol');
    case 'function': return refuse('a function');
    default:
  }
  if (!isObject(value)) return null;
  if (above.includes(value)) return refuse('a value that contains itself');
  if (above.length > 100) return refuse('a value that is nested more than 100 levels deep');
  if (isDate(value)) return dateText(value, what);
  if (isMap(value)) return refuse('a Map (use Object.fromEntries)');
  if (isSet(value)) return refuse('a Set (use [...set])');
  if (isBuffer(value) || ArrayBuffer.isView(value)) return refuse('binary data');
  above.push(value);
  try {
    if (Array.isArray(value)) return entriesOf(value).map((item) => copy(item, what, above) ?? null);
    const { toJSON } = value;
    if (typeof toJSON === 'function') return copy(world.call(toJSON, value, ''), what, above);
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const item = copy(value[key], what, above);
      if (item !== undefined) Object.defineProperty(out, key, { value: item, enumerable: true, configurable: true, writable: true });
    }
    return out;
  } finally { above.pop(); }
}

export function dateText(value: Date, what: string): string {
  const ms = Date.prototype.getTime.call(value);
  if (Number.isNaN(ms)) throw new TypeError(`${what}: this Date is no valid date`);
  return new Date(ms).toISOString();
}
