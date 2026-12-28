/**
 * Runs once in the world of the script, before anything else. What it returns is `World` in `inside/world/world.ts`.
 * Strict, so that a script can't find the functions here through the `caller` of its own.
 * What can hold memory that nobody counts, or stop a thread, is taken away. V8's own console writes nowhere.
 */
export const WORLD_CODE = `(() => {
  'use strict';
  for (const name of ['WebAssembly', 'SharedArrayBuffer', 'Atomics', 'console']) delete globalThis[name];
  const { defineProperty, getPrototypeOf } = Object;
  const { parse } = JSON;
  const { apply } = Reflect;
  const { values } = Array.prototype;
  const Asynchronous = Promise;
  const kinds = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float16Array, Float32Array, Float64Array,
    BigInt64Array, BigUint64Array, DataView].map((Kind) => [Kind, Kind.prototype]);
  return {
    Object, Function, Array, Map, Set, Date, RegExp, Uint8Array, Error, TypeError, RangeError, SyntaxError, parse,
    promise: () => { let ways; const promise = new Asynchronous((resolve, reject) => { ways = { resolve, reject }; }); return { promise, ...ways }; },
    define: (name, value) => { defineProperty(globalThis, name, { value, writable: true, configurable: true }); },
    iterate: (list) => apply(values, list, []),
    call: (run, self, ...given) => apply(run, self, given),
    viewOf: (view, buffer) => {
      for (let at = 0; at < kinds.length; at += 1) if (getPrototypeOf(view) === kinds[at][1]) return new kinds[at][0](buffer);
      return new kinds[1][0](buffer);
    },
  };
})()`;

/** Calls the script out of its own world. Called out of ours, V8 would refuse `new Function(…)` in it. */
export const RUN_CODE = `(() => {
  'use strict';
  return async (body, ended) => {
    try { await body(); } catch (thrown) { ended(true, thrown); return; }
    ended(false);
  };
})()`;

/** Makes a function that throws unless its text is the inside of one function. Without it, "}); (async () => {" would pass as two. */
export const CHECK_CODE = `(() => {
  'use strict';
  const Asynchronous = (async () => {}).constructor;
  return (code) => { new Asynchronous(code); };
})()`;
