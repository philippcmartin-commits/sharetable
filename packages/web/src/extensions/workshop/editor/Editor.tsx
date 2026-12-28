import type { Id, WorkspaceSummary } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { useState } from 'react';
import type { ExtensionDraft } from '@sharetable/shared';
import { Desk } from './Desk.tsx';

/** An extension that is written. What was loaded first begins the draft; everything newer comes through it. */
export default function Editor({ workspace, extensionId }: { workspace: WorkspaceSummary; extensionId: Id<'extension'> }) {
  const loaded = useLoad(extensionId, () => call('readExtension', { params: { workspaceId: workspace.id, extensionId } }));
  const [first, setFirst] = useState<ExtensionDraft | null>(null);
  if (!first && loaded.data) setFirst(loaded.data);
  if (first) return <Desk workspace={workspace} first={first} />;
  return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
}
