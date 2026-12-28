/** What a value can be put through. Without schemas, so the browser may use it. */
export const FUNCTIONS = [
  'first', 'last', 'map', 'flatten', 'length', 'upperCase', 'lowerCase', 'capitalize', 'trim', 'get', 'runTime', 'runTimeIn', 'nameOf', 'toJson',
] as const;
export type FunctionName = (typeof FUNCTIONS)[number];
