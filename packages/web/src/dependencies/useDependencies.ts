import { useEffect } from 'react';
import type { FieldDependencies, Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { useLoad } from '../parts/useLoad.ts';
import { live } from '../state/live.ts';

/** After these something in the list can be another. */
const NEWS: ReadonlySet<string> = new Set(['structure', 'access', 'interfaces', 'automationsChanged', 'again']);
/** Several come at once, and one answer is enough for them. */
const WAIT_MS = 250;
export function useDependencies(baseId: Id<'base'>, fieldId: Id<'field'>) {
  const loaded = useLoad<FieldDependencies>(`dependencies-${fieldId}`, () => call('readDependencies', { params: { baseId, fieldId } }));
  const { reload } = loaded;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = live.listen(({ type }) => { if (NEWS.has(type)) timer ??= setTimeout(() => { timer = undefined; reload(); }, WAIT_MS); });
    return () => { stop(); clearTimeout(timer); };
  }, [reload]);
  return loaded;
}
