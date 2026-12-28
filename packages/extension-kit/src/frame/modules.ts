import React from 'react';
import type { ComponentType } from 'react';
import * as drawing from 'react/jsx-runtime';
import * as api from '../api/index.ts';
import type { Linked } from '../builtIn.ts';
import { placesAre } from './troubles.ts';

type Body = (require: (name: string) => unknown, module: { exports: unknown }, exports: unknown) => void;
/** In the order of `BUILT_IN`. */
const builtIn: readonly unknown[] = [React, drawing, api];

/** Runs all files that the start needs, each once and when it is asked for, and gives what the start exports as default. */
function run({ start, files, imports }: Linked, bodies: readonly Body[]): ComponentType {
  const done = new Map<number, { exports: unknown }>();
  const load = (index: number): unknown => {
    if (index < 0) return builtIn[-1 - index];
    const known = done.get(index);
    // Two files that import each other: the second gets what is there so far.
    if (known) return known.exports;
    const module = { exports: {} as unknown };
    done.set(index, module);
    const names = new Map(imports[index]);
    bodies[index]?.((name) => {
      const target = names.get(name);
      if (target === undefined) throw new Error(`"${String(name)}" can not be imported`);
      return load(target);
    }, module, module.exports);
    return module.exports;
  };
  const found = (load(start) as { default?: unknown } | null)?.default;
  if (typeof found !== 'function' && !(typeof found === 'object' && found !== null && '$$typeof' in found)) throw new Error(`${files[start] ?? 'The start'} has to export a component as default`);
  return found as ComponentType;
}

/** `ready` is called with the component, or with what went wrong. */
export function runScript(code: string, ready: (component: ComponentType) => void, failed: (error: unknown) => void): void {
  Object.defineProperty(window, 'sharetableStart', {
    configurable: true,
    value: (linked: Linked, bodies: readonly Body[]) => {
      Reflect.deleteProperty(window, 'sharetableStart');
      placesAre(linked);
      try { ready(run(linked, bodies)); } catch (error) { failed(error); }
    },
  });
  const script = document.createElement('script');
  script.src = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  script.onload = () => { URL.revokeObjectURL(script.src); script.remove(); };
  script.onerror = () => { failed(new Error('The code of the extension could not be loaded')); };
  document.head.append(script);
}
