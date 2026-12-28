import { useEffect } from 'react';
import type { Id, SecretSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { useLoad } from '../../parts/useLoad.ts';
import { live } from '../../state/live.ts';

/** The secrets of a base without their values, and newly fetched when somebody changes one. Only for people who write scripts: the server refuses the others. */
export function useSecrets(baseId: Id<'base'>): ReturnType<typeof useLoad<SecretSummary[]>> {
  const loaded = useLoad(`secrets-${baseId}`, () => call('listSecrets', { params: { baseId } }).then(({ secrets }) => secrets));
  const { reload } = loaded;
  useEffect(() => live.listen((news) => { if (news.type === 'again' || news.type === 'automationsChanged') reload(); }), [reload]);
  return loaded;
}
