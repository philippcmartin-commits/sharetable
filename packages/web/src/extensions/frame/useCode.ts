import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExtensionCode } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';

interface Kept { of: string; code: ExtensionCode | null; error: unknown }
interface Wanted { /** Which extension at which place. */ of: string; /** null: there is nothing to load. */ version: number | null; load: () => Promise<ExtensionCode>; /** Whoever builds sees a new version at once. */ takesNew: boolean }
/**
 * The code that runs. Somebody can be in the middle of something when a new version is published, so theirs goes on until they take the new one or come again.
 * What was published doesn't change any more, so it is asked for once.
 */
export function useCode({ of, version, load, takesNew }: Wanted): { code: ExtensionCode | null; error: unknown; /** There is a newer one. */ isOld: boolean; reload: () => void } {
  const [kept, setKept] = useState<Kept>({ of, code: null, error: null });
  const latest = useRef({ load, turn: 0 });
  latest.current.load = load;
  const reload = useCallback(() => {
    const turn = ++latest.current.turn;
    latest.current.load().then((code) => { if (turn === latest.current.turn) setKept({ of, code, error: null }); }, (error: unknown) => {
      if (turn === latest.current.turn && !(error instanceof ApiError && error.code === 'notSignedIn')) setKept((before) => ({ of, code: before.of === of ? before.code : null, error }));
    });
  }, [of]);
  const now = kept.of === of ? kept : { of, code: null, error: null };
  const needsIt = version !== null && now.code?.version !== version && (now.code === null || takesNew);
  useEffect(() => { if (needsIt) reload(); return () => { latest.current.turn += 1; }; }, [needsIt, version, reload]);
  return { code: version === null ? null : now.code, error: now.error, isOld: version !== null && now.code !== null && now.code.version !== version, reload };
}
