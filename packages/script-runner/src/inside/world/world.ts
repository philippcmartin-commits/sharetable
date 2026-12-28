/**
 * Our functions and the script live in two worlds (contexts) of one isolate. The script's own Array, Error and so on are here, taken before
 * it starts, so what it gets belongs to its world (`instanceof` works) and what it changes in its world doesn't touch ours.
 */
export interface World {
  Object: ObjectConstructor; Function: FunctionConstructor; Array: ArrayConstructor; Map: MapConstructor; Set: SetConstructor; Date: DateConstructor;
  RegExp: RegExpConstructor; Uint8Array: Uint8ArrayConstructor;
  Error: ErrorConstructor; TypeError: TypeErrorConstructor; RangeError: RangeErrorConstructor; SyntaxError: SyntaxErrorConstructor;
  /** JSON.parse with objects of the script's world. */ parse(text: string): unknown;
  /** Not `new Promise`: V8 refuses a function of another world there. */ promise(): PromiseWithResolvers<unknown>;
  /** Makes a global of the script. */ define(name: string, value: unknown): void;
  /** Goes through a list, whatever the script did to its lists. */ iterate(list: unknown): IterableIterator<unknown>;
  /** Calls a function of the script. Not `Reflect.apply`: a Proxy would get to see our list of what is given. */
  call(run: unknown, self: unknown, ...given: unknown[]): unknown;
  /** A typed array of the same kind over other bytes. */ viewOf(view: ArrayBufferView, buffer: ArrayBufferLike): ArrayBufferView;
}

export let world: World;
export function enterWorld(given: World): void { world = given; }
