import { useState } from 'react';
import type { ImportFileChange } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';

/** Reads a file again as soon as somebody chooses another way. */
export function useRead(onRead: (change: ImportFileChange) => Promise<void>): { /** On its way. It is shown already. */ wanted: ImportFileChange | null; error: string | null; run: (change: ImportFileChange) => void } {
  const [wanted, setWanted] = useState<ImportFileChange | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    wanted, error,
    run(change) {
      setWanted(change);
      setError(null);
      onRead(change).catch((failed: unknown) => { setError(messageOf(failed)); }).finally(() => { setWanted(null); });
    },
  };
}
