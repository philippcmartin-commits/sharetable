import { cut, ownFrames } from './position.ts';
import { entriesOf, isBuffer, isDate, isError, isMap, isRegExp, isSet } from './world/kinds.ts';

/** Our own objects say with this what they are, for example a record with its ID and name. */
export const SHOWN = Symbol('shown');
export interface Shown { kind: string; values: Record<string, unknown> }

const MOST_DEEP = 5;
const MOST_ITEMS = 100;
const MOST_TEXT = 10_000;
/** Of one text for the console. */
const MOST_ALL = 20_000;
const ONE_LINE = 72;

/** `left` goes down with every part, so a wide and deep value is given up early instead of being shown and then cut. */
interface State { above: unknown[]; left: number }

/** A value as people read it, for the console and for errors that aren't errors. Never throws and never runs a getter. */
export function show(value: unknown): string {
  return cut(typeof value === 'string' ? value : part(value, { above: [], left: MOST_ALL }), MOST_ALL);
}

function part(value: unknown, state: State): string {
  const text = state.left <= 0 ? '…' : partOf(value, state);
  state.left -= text.length;
  return text;
}
function partOf(value: unknown, state: State): string {
  if (typeof value === 'string') return JSON.stringify(cut(value, MOST_TEXT));
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.toString();
  if (Object.is(value, -0)) return '-0';
  if (typeof value !== 'object' && typeof value !== 'function') return String(value);
  if (value === null) return 'null';
  if (state.above.includes(value)) return '[Circular]';
  state.above.push(value);
  // Proxies can throw at every touch.
  try { return typeof value === 'function' ? functionText(value) : objectText(value, state); } catch { return '[unreadable]'; } finally { state.above.pop(); }
}

const own = (value: object, name: string): unknown => Object.getOwnPropertyDescriptor(value, name)?.value as unknown;
function functionText(value: object): string {
  const name = own(value, 'name');
  return typeof name === 'string' && name !== '' ? `[Function: ${cut(name, 100)}]` : '[Function]';
}
function className(value: object): string {
  const above = Object.getPrototypeOf(value) as object | null;
  const maker = above ? own(above, 'constructor') : null;
  const name = typeof maker === 'function' ? own(maker, 'name') : null;
  return typeof name === 'string' && name !== 'Object' && name !== 'Array' ? cut(name, 100) : '';
}

function objectText(value: object, state: State): string {
  if (isDate(value)) {
    const ms = Date.prototype.getTime.call(value);
    return Number.isNaN(ms) ? 'Invalid Date' : new Date(ms).toISOString();
  }
  if (isError(value)) return errorText(value);
  if (isRegExp(value)) return cut(RegExp.prototype.toString.call(value), MOST_TEXT);
  const deep = state.above.length > MOST_DEEP;
  if (Array.isArray(value)) return deep ? '[Array]' : listText('', value, '[', ']', state);
  if (isMap(value)) return deep ? '[Map]' : mapText(value, state);
  if (isSet(value)) return deep ? '[Set]' : listText(`Set(${sizeOf(value)}) `, first(Set.prototype.values.call(value)), '{', '}', state, sizeOf(value));
  if (isBuffer(value)) return `ArrayBuffer(${new Uint8Array(value).byteLength} bytes)`;
  if (ArrayBuffer.isView(value)) return `${className(value) || 'View'}(${value.byteLength} bytes)`;
  const shown = SHOWN in value && typeof value[SHOWN] === 'function' ? (value[SHOWN] as () => Shown)() : null;
  const name = shown ? shown.kind : className(value);
  if (deep) return `[${name || 'Object'}]`;
  return propertiesText(name ? `${name} ` : '', shown ? shown.values : value, state);
}
const sizeOf = (value: object): number => {
  const kind = isMap(value) ? Map.prototype : Set.prototype;
  return Reflect.apply(Object.getOwnPropertyDescriptor(kind, 'size')?.get as () => number, value, []);
};
function first(items: Iterator<unknown>): unknown[] {
  const out: unknown[] = [];
  for (let item = items.next(); !item.done && out.length < MOST_ITEMS; item = items.next()) out.push(item.value);
  return out;
}

function errorText(value: Error): string {
  const [stack, name, message] = ['stack', 'name', 'message'].map((key) => { try { return (value as unknown as Record<string, unknown>)[key]; } catch { return undefined; } });
  if (typeof stack === 'string' && stack !== '') return cut(ownFrames(stack), MOST_TEXT);
  return cut(`${typeof name === 'string' ? name : 'Error'}: ${typeof message === 'string' ? message : ''}`, MOST_TEXT);
}
function mapText(value: Map<unknown, unknown>, state: State): string {
  const pairs = first(Map.prototype.entries.call(value)) as [unknown, unknown][];
  const parts = pairs.map(([key, item]) => `${part(key, state)} => ${part(item, state)}`);
  return joined(`Map(${sizeOf(value)}) `, parts, '{', '}', sizeOf(value), state);
}
function listText(before: string, value: readonly unknown[], open: string, close: string, state: State, size = value.length): string {
  const parts: string[] = [];
  for (let at = 0; at < value.length && at < MOST_ITEMS && state.left > 0; at += 1) parts.push(part(value[at], state));
  return joined(before, parts, open, close, size, state);
}
function propertiesText(before: string, value: object, state: State): string {
  const names = Object.keys(value);
  const parts: string[] = [];
  for (const name of names.slice(0, MOST_ITEMS)) {
    if (state.left <= 0) break;
    const property = Object.getOwnPropertyDescriptor(value, name);
    const key = /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name) ? cut(name, 200) : JSON.stringify(cut(name, 200));
    parts.push(`${key}: ${property?.get || property?.set ? '[Getter]' : part(property?.value, state)}`);
  }
  return joined(before, parts, '{', '}', names.length, state);
}
function joined(before: string, parts: string[], open: string, close: string, size: number, state: State): string {
  if (size > parts.length) parts.push(`… ${size - parts.length} more`);
  if (parts.length === 0) return `${before}${open}${close}`;
  const short = parts.join(', ');
  const space = open === '{' ? ' ' : '';
  if (short.length + state.above.length * 2 <= ONE_LINE && !short.includes('\n')) return `${before}${open}${space}${short}${space}${close}`;
  const indent = '  '.repeat(state.above.length);
  return `${before}${open}\n${parts.map((text) => indent + text).join(',\n')}\n${indent.slice(2)}${close}`;
}

/** Several values as one text, as `console.log` takes them. */
export const showAll = (values: readonly unknown[]): string => cut(entriesOf(values).map(show).join(' '), MOST_ALL);
