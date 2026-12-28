import { useState } from 'react';
import { ApiError, messageOf } from '../api/ApiError.ts';

/** For a form: `submit` runs the work once at a time and keeps what went wrong. `errorAt('email')`: only if it is about that part. `path`: the place of the problem as the server says it. */
export function useSubmit(work: () => Promise<unknown>): { busy: boolean; submit: () => void; error: string | null; path: readonly (string | number)[]; errorAt: (...names: string[]) => string | null } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const path = error instanceof ApiError ? error.path : [];
  const place = path.map(String);
  const [known, setKnown] = useState<ReadonlySet<string>>(new Set());
  return {
    busy,
    submit() {
      if (busy) return;
      setBusy(true);
      setError(null);
      work().catch((failed: unknown) => { setError(failed); }).finally(() => { setBusy(false); });
    },
    error: error === null || place.some((part) => known.has(part)) ? null : messageOf(error),
    path,
    errorAt(...names) {
      // So the general message at the bottom doesn't say it a second time.
      if (names.some((name) => !known.has(name))) queueMicrotask(() => { setKnown((before) => new Set([...before, ...names])); });
      return error !== null && place.some((part) => names.includes(part)) ? messageOf(error) : null;
    },
  };
}
