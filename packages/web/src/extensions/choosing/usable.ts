import type { Id, UsableExtension, UsableVersions } from '@sharetable/shared';
import { useEffect } from 'react';
import { call } from '../../api/call.ts';
import { useLoad } from '../../parts/useLoad.ts';
import { live } from '../../state/live.ts';

/** What can be put on a page or into a base here: everything that was published in the workspace. */
export function useUsable(baseId: Id<'base'>): { all: readonly UsableExtension[] | null; error: unknown; reload: () => void } {
  const loaded = useLoad(baseId, () => call('listUsableExtensions', { params: { baseId } }));
  return { all: loaded.data?.extensions ?? null, error: loaded.state === 'failed' ? loaded.error : null, reload: loaded.reload };
}
/** All versions of the chosen one, the newest first. null: they aren't there yet, or the extension is gone. */
export function useVersions(baseId: Id<'base'>, extensionId: Id<'extension'> | null): { of: UsableVersions | null; isLoading: boolean } {
  const loaded = useLoad(`${baseId} ${extensionId}`, async () => (extensionId ? call('readUsableExtension', { params: { baseId, extensionId } }) : null));
  const { reload } = loaded;
  // Somebody publishes one while this is open.
  useEffect(() => live.listen((news) => { if (news.type === 'structure' || news.type === 'interfaces' || news.type === 'again') reload(); }), [reload]);
  return { of: loaded.data, isLoading: loaded.state === 'loading' };
}
