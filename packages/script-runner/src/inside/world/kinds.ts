/** What a value of the script is. `instanceof` says no to everything from the other world, and a script can fake it. */
const takes = (read: (value: object) => unknown) => (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false;
  try { read(value); return true; } catch { return false; }
};
const getter = (prototype: object, name: string): ((value: object) => unknown) => {
  const read = Object.getOwnPropertyDescriptor(prototype, name)?.get;
  return (value) => Reflect.apply(read as () => unknown, value, []);
};

export const isDate = takes((value) => Date.prototype.getTime.call(value as Date)) as (value: unknown) => value is Date;
export const isMap = takes(getter(Map.prototype, 'size')) as (value: unknown) => value is Map<unknown, unknown>;
export const isSet = takes(getter(Set.prototype, 'size')) as (value: unknown) => value is Set<unknown>;
export const isBuffer = takes(getter(ArrayBuffer.prototype, 'byteLength')) as (value: unknown) => value is ArrayBuffer;
export const isRegExp = takes(getter(RegExp.prototype, 'global')) as (value: unknown) => value is RegExp;
export const isError = (value: unknown): value is Error => (Error as unknown as { isError(value: unknown): boolean }).isError(value);
export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
/** Made with { }, in whichever world. */
export function isPlain(value: object): boolean {
  const above: unknown = Object.getPrototypeOf(value);
  return above === null || Object.getPrototypeOf(above) === null;
}

/** The entries of a list of the script, one by one: its own iterator could have been changed. */
export function entriesOf(list: readonly unknown[]): unknown[] {
  const out: unknown[] = [];
  for (let at = 0; at < list.length; at += 1) out.push(list[at]);
  return out;
}
/** Bytes of a buffer or a view of the script, not copied. null: it is neither. */
export function bytesOf(value: unknown): Uint8Array<ArrayBuffer> | null {
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer as ArrayBuffer, value.byteOffset, value.byteLength);
  return isBuffer(value) ? new Uint8Array(value) : null;
}
