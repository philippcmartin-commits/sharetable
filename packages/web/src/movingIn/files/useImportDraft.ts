import { useEffect, useState } from 'react';
import type { Id } from '@sharetable/shared';
import { signedInAs } from '../../state/session.ts';
import { useStore } from '../../state/store.ts';
import { draftMemory } from './draftMemory.ts';
import { draftServer } from './draftServer.ts';
import { ImportDraft } from './importDraft.ts';
import type { DraftState } from './importDraft.ts';

/** The files of this tab that wait for a start. */
export function useImportDraft(workspaceId: Id<'workspace'>, kind: 'csv' | 'zip'): { draft: ImportDraft; state: DraftState } {
  const [draft] = useState(() => new ImportDraft({ server: draftServer(workspaceId), memory: draftMemory(signedInAs()?.user.id ?? '', workspaceId, kind), kind }));
  useEffect(() => { void draft.resume(); return () => { draft.leave(); }; }, [draft]);
  return { draft, state: useStore(draft.state) };
}
