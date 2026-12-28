import { ownFrames } from '../position.ts';
import { world } from './world.ts';

/** An error with a name that has no class of its own, such as AbortError. */
export class NamedError extends Error {
  override readonly name: string;
  constructor(name: string, message: string) { super(message); this.name = name; }
}

const put = (target: object, name: PropertyKey, value: unknown, enumerable = false): void => {
  Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable });
};

/** What comes back from our code: lists, plain objects and bytes are copied into the script's world, everything else goes as it is. */
export function toScript(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const above: unknown = Object.getPrototypeOf(value);
  if (above === Array.prototype) {
    const out = new world.Array<unknown>();
    for (let at = 0; at < (value as unknown[]).length; at += 1) put(out, at, toScript((value as unknown[])[at]), true);
    return out;
  }
  if (above === Object.prototype) {
    const out = new world.Object();
    for (const [key, item] of Object.entries(value)) put(out, key, toScript(item), true);
    return out;
  }
  if (above === Uint8Array.prototype) return new world.Uint8Array(value as Uint8Array);
  return value;
}

/** An error of ours as one of the script, with the line of the script that called. `at` was made during the call, for errors that come later. */
export function errorForScript(error: unknown, at?: Error): unknown {
  // Thrown by the script itself, for example in a function it gave us.
  if (!(error instanceof Error)) return error;
  const kinds: Record<string, ErrorConstructor> = { TypeError: world.TypeError, RangeError: world.RangeError, SyntaxError: world.SyntaxError };
  const out = new (kinds[error.name] ?? world.Error)(error.message);
  if (error.name !== 'Error' && !kinds[error.name]) put(out, 'name', error.name);
  if ('code' in error) put(out, 'code', error.code);
  const stack: unknown = (at ?? out).stack;
  if (typeof stack === 'string') {
    const frames = stack.indexOf('\n    at ');
    put(out, 'stack', `${error.name}: ${error.message}${frames < 0 ? '' : ownFrames(stack.slice(frames))}`);
  }
  return out;
}

type Method = (this: unknown, ...given: unknown[]) => unknown;
/** The door of one function: errors, promises and results of the script's world on the outside, ordinary code on the inside. */
export function guarded(name: string, inner: Method): Method {
  const { door } = {
    door(this: unknown, ...given: unknown[]): unknown {
      let result: unknown;
      try { result = Reflect.apply(inner, this, given); } catch (error) { throw errorForScript(error); }
      if (!(result instanceof Promise)) return toScript(result);
      const at = new world.Error();
      const { promise, resolve, reject } = world.promise();
      result.then((value) => { resolve(toScript(value)); }).catch((error: unknown) => { reject(errorForScript(error, at)); });
      return promise;
    },
  };
  Object.defineProperty(door, 'name', { value: name });
  Object.defineProperty(door, 'length', { value: inner.length });
  return Object.freeze(Object.setPrototypeOf(door, world.Function.prototype) as Method);
}

function guardMembers(target: object, skip: readonly string[]): void {
  for (const key of Reflect.ownKeys(target)) {
    const property = Object.getOwnPropertyDescriptor(target, key);
    if (!property || skip.includes(String(key))) continue;
    const name = typeof key === 'symbol' ? `[${key.description ?? ''}]` : key;
    if (typeof property.value === 'function') property.value = guarded(name, property.value as Method);
    if (property.get) property.get = guarded(name, property.get);
    if (property.set) property.set = guarded(name, property.set as Method);
    Object.defineProperty(target, key, property);
  }
}

type AnyClass = abstract new (...given: never[]) => object;
function guardObjects(kind: AnyClass, visible: unknown): void {
  const members = kind.prototype as object;
  guardMembers(members, ['constructor']);
  if (visible) put(members, 'constructor', visible); else Reflect.deleteProperty(members, 'constructor');
  if (Object.getPrototypeOf(members) === Object.prototype) Object.setPrototypeOf(members, world.Object.prototype);
  Object.freeze(members);
  if (Object.getPrototypeOf(kind) === Function.prototype) Object.setPrototypeOf(kind, world.Function.prototype);
  Object.freeze(kind);
}
/** For a class whose objects scripts get but can't make. */
export function guardClass(kind: AnyClass): void { guardObjects(kind, null); }

/** For a class that scripts use with `new`. */
export function publicClass(kind: AnyClass, name = kind.name): unknown {
  // Not the class itself, and not a Proxy for it: both show the class it is built on.
  function door(...given: unknown[]): object {
    if (new.target === undefined) throw errorForScript(new TypeError(`${name} needs "new"`));
    try { return Reflect.construct(kind, given, new.target) as object; } catch (error) { throw errorForScript(error); }
  }
  guardMembers(kind, ['prototype', 'name', 'length']);
  for (const key of Reflect.ownKeys(kind)) if (key !== 'prototype') Object.defineProperty(door, key, Object.getOwnPropertyDescriptor(kind, key) as PropertyDescriptor);
  Object.defineProperty(door, 'name', { value: name });
  Object.defineProperty(door, 'prototype', { value: kind.prototype, writable: false });
  guardObjects(kind, door);
  return Object.freeze(Object.setPrototypeOf(door, world.Function.prototype) as object);
}
/** For the one object behind a name, such as `console`. */
export function publicObject(members: Record<string, unknown>): object {
  guardMembers(members, []);
  return Object.freeze(Object.setPrototypeOf(members, world.Object.prototype) as object);
}

/**
 * Everything that our own world has from V8, so that nothing a script gets hold of can change how our code works. Something of ours always gets
 * out, such as the list a Proxy sees when we ask it for a text. So no function of ours leads to the one that makes functions, and with it to our
 * global object.
 */
export function freezeOwnWorld(): void {
  const kinds = [function () { /* only its kind */ }, async () => { /* only its kind */ }, function* () { /* only its kind */ }, async function* () { /* only its kind */ }]
    .map((kind) => Object.getPrototypeOf(kind) as object);
  for (const kind of kinds) Reflect.deleteProperty(kind, 'constructor');
  const seen = new Set<unknown>();
  const visit = (value: unknown): void => {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null || seen.has(value)) return;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const property = Object.getOwnPropertyDescriptor(value, key);
      visit(property?.value); visit(property?.get); visit(property?.set);
    }
    visit(Object.getPrototypeOf(value));
    if (value !== globalThis) Object.freeze(value);
  };
  visit(globalThis);
  // Whether something global leads to these depends on the version of Node.
  for (const kind of kinds) visit(kind);
  for (const list of [[][Symbol.iterator](), new Map().entries(), new Set().entries(), (function* () { /* only its kind */ })(), (async () => { /* only its kind */ })()]) {
    visit(Object.getPrototypeOf(list));
  }
  for (const name of Reflect.ownKeys(globalThis)) Object.defineProperty(globalThis, name, { writable: false, configurable: false });
}
