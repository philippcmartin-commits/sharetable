import type { PageConfig, PageDraft } from '@sharetable/shared';
import { OpenDraft } from '../../../drafts/OpenDraft.ts';
import type { DraftServer, DraftState } from '../../../drafts/OpenDraft.ts';
import { settled } from './used.ts';

export type OpenState = DraftState<PageConfig, PageDraft>;
/** The page that is open in the builder. */
export class OpenPageDraft extends OpenDraft<PageConfig, PageDraft> {
  constructor(view: PageDraft, server: DraftServer<PageConfig, PageDraft>, onLost?: () => void) { super(view, server, { draftOf: ({ config }) => config, onLost }); }
  /** What is used has to be in the list of fields, or the server refuses all of it. So every change goes through this. A click is saved at once, writing (`topic`) after a moment. */
  edit(make: (config: PageConfig) => PageConfig, label: string, topic: string | null = null): void {
    this.change((config) => settled(make(config)), label, topic);
    if (topic === null) void this.flush();
  }
}
