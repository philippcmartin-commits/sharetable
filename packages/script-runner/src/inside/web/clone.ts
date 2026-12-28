import { NamedError } from '../world/boundary.ts';
import { bytesOf, isBuffer, isDate, isError, isMap, isObject, isPlain, isRegExp, isSet } from '../world/kinds.ts';
import { world } from '../world/world.ts';

const put = (target: object, key: PropertyKey, value: unknown): void => { Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true }); };

/** A copy as deep as the value goes. The same object inside twice, or inside itself, is so in the copy too. */
export function structuredClone(value: unknown, options?: { transfer?: unknown }): unknown {
  if (options?.transfer !== undefined) throw new TypeError('structuredClone can\'t transfer here, it always copies');
  return copy(value, new Map());
}

function copy(value: unknown, done: Map<unknown, unknown>): unknown {
  if (typeof value === 'function' || typeof value === 'symbol') throw new NamedError('DataCloneError', `structuredClone can't copy a ${typeof value}`);
  if (!isObject(value)) return value;
  if (done.has(value)) return done.get(value);
  const out = empty(value);
  done.set(value, out);
  if (isMap(value)) for (const [key, item] of [...Map.prototype.entries.call(value)] as [unknown, unknown][]) Map.prototype.set.call(out, copy(key, done), copy(item, done));
  else if (isSet(value)) for (const item of [...Set.prototype.values.call(value)] as unknown[]) Set.prototype.add.call(out, copy(item, done));
  else if (Array.isArray(value) || isPlain(value)) for (const key of Object.keys(value)) put(out, key, copy((value as Record<string, unknown>)[key], done));
  return out;
}
function empty(value: object): object {
  if (Array.isArray(value)) return new world.Array(value.length);
  if (isMap(value)) return new world.Map();
  if (isSet(value)) return new world.Set();
  if (isDate(value)) return new world.Date(Date.prototype.getTime.call(value));
  if (isRegExp(value)) return new world.RegExp(value.source, value.flags);
  if (isBuffer(value) || ArrayBuffer.isView(value)) {
    const bytes = new world.Uint8Array(bytesOf(value) as Uint8Array).buffer;
    return isBuffer(value) ? bytes : world.viewOf(value, bytes);
  }
  if (isError(value)) {
    const out = new world.Error(value.message);
    if (value.name !== 'Error') Object.defineProperty(out, 'name', { value: value.name, configurable: true, writable: true });
    return out;
  }
  if (isPlain(value)) return new world.Object();
  throw new NamedError('DataCloneError', 'structuredClone can\'t copy an object of this kind');
}
