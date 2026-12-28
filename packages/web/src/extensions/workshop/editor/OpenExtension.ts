import type { ExtensionDraft, ExtensionFiles } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { OpenDraft } from '../../../drafts/OpenDraft.ts';
import type { DraftState } from '../../../drafts/OpenDraft.ts';

export type ExtensionState = DraftState<ExtensionFiles, ExtensionDraft>;
/** The files of an extension while they are written. */
export class OpenExtension extends OpenDraft<ExtensionFiles, ExtensionDraft> {
  constructor(view: ExtensionDraft, params: { workspaceId: string; extensionId: string }, onLost?: () => void) {
    super(view, { read: () => call('readExtension', { params }), save: (files, ifRevision) => call('updateExtension', { params, body: { files, ifRevision } }) }, { draftOf: ({ files }) => files, onLost });
  }
  /** A click is saved at once, writing (`topic`) after a moment. */
  edit(make: (files: ExtensionFiles) => ExtensionFiles, label: string, topic: string | null = null): void {
    this.change(make, label, topic);
    if (topic === null) void this.flush();
  }
}
