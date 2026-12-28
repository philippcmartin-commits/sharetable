/** The answer of another server is not what it should be. */
class WrongShape extends Error {}
/** Reads a value that can be anything. Throws if it is something else. */
export type Shape<T> = (value: unknown) => T;
export type Of<S> = S extends Shape<infer T> ? T : never;

const wrong = (): never => { throw new WrongShape('This has another shape'); }; // no text
export const words: Shape<string> = (value) => (typeof value === 'string' ? value : wrong());
/** A name that may be missing. */
export const name: Shape<string> = (value) => (value === null || value === undefined ? '' : words(value));
export const flag: Shape<boolean> = (value) => (typeof value === 'boolean' ? value : wrong());
export const amount: Shape<number> = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : wrong());
export const whole = (least: number, most: number): Shape<number> => (value) => (Number.isSafeInteger(value) && (value as number) >= least && (value as number) <= most ? value as number : wrong());
export const anything: Shape<unknown> = (value) => value;
/** null if it is missing, and also if it is something else. For what we can do without. */
export const optional = <T>(shape: Shape<T>): Shape<T | null> => (value) => fits(shape, value) ?? null;
export const list = <T>(shape: Shape<T>): Shape<T[]> => (value) => (Array.isArray(value) ? value.map((one) => shape(one)) : wrong());
const entries = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : wrong());
/** Whatever else is in it is passed over. */
export const thing = <T extends Record<string, Shape<unknown>>>(shapes: T): Shape<{ [K in keyof T]: Of<T[K]> }> => (value) => {
  const given = entries(value);
  return Object.fromEntries(Object.entries(shapes).map(([key, shape]) => [key, shape(Object.hasOwn(given, key) ? given[key] : undefined)])) as { [K in keyof T]: Of<T[K]> };
};
/** As it is, with everything in it. */
export const thingWith = <T extends Record<string, Shape<unknown>>>(shapes: T): Shape<{ [K in keyof T]: Of<T[K]> } & Record<string, unknown>> => (value) => ({ ...entries(value), ...thing(shapes)(value) });
export const byKey = <T>(shape: Shape<T>): Shape<Record<string, T>> => (value) => Object.fromEntries(Object.entries(entries(value)).map(([key, one]) => [key, shape(one)]));

/** undefined: it has another shape. */
export function fits<T>(shape: Shape<T>, value: unknown): T | undefined {
  try { return shape(value); } catch (error) { if (error instanceof WrongShape) return undefined; throw error; }
}
