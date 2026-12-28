import type { AutomationDraft, AutomationView } from '@sharetable/shared';
import { OpenDraft } from '../../drafts/OpenDraft.ts';
import type { DraftServer, DraftState } from '../../drafts/OpenDraft.ts';
import { isStepRefused, refusedKind, withStored } from './guarded.ts';
import type { Guarded } from './guarded.ts';
import { refusedForSecret } from './scripts.ts';

export type OpenState = DraftState<AutomationDraft, AutomationView>;
interface Told {
  /** A change could not be saved before or after the automation was closed. */ onLost?: () => void;
  /** What this person may not write. The server refused one of these, for example after an undo, and the rest was saved without it. For all other kinds the refusal is shown, because they could have typed it just now. */
  closed?: readonly Guarded[]; onLeftOut?: (kind: Guarded) => void;
}
/** The automation that is open in the editor. */
export class OpenAutomation extends OpenDraft<AutomationDraft, AutomationView> {
  constructor(view: AutomationView, server: DraftServer<AutomationDraft, AutomationView>, { onLost, closed = [], onLeftOut }: Told = {}) {
    let refused: Guarded | null = null;
    super(view, server, {
      draftOf: ({ draft }) => draft, onLost,
      onLeftOut: () => { if (refused !== null) onLeftOut?.(refused); },
      without: (error, draft, stored) => {
        // The step can be gone again by now.
        refused = refusedKind(error, draft) ?? (isStepRefused(error) ? closed[0] ?? null : null);
        return refused !== null && closed.includes(refused) ? withStored(draft, stored, closed) : null;
      },
    });
  }
  /** Everything is saved except for steps that this person may not write, or for the script with a secret that isn't shared with them. They are as the server has them. */
  leaveOut(): Promise<boolean> {
    const { error } = this.state.get();
    const kind = refusedKind(error, this.draft);
    if (kind === null) return Promise.resolve(false);
    return this.replace((draft, stored) => withStored(draft, stored, [kind], refusedForSecret(error)));
  }
}
