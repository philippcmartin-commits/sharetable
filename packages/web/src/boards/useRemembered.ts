import { useState } from 'react';

/** How someone looks at a view, for example its scale. Only this browser knows it, so nobody changes it for others. `options`: what is allowed, the first one to begin with. */
export function useRemembered<T extends string>(viewId: string, name: string, options: readonly [T, ...T[]]): [T, (next: T) => void] {
  const key = `${name} ${viewId}`;
  const [value, setValue] = useState<T>(() => { try { return options.find((one) => one === localStorage.getItem(key)) ?? options[0]; } catch { return options[0]; } });
  return [value, (next) => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* Only for this visit, then. */ }
  }];
}
