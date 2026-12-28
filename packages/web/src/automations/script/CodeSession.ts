import { t } from '@sharetable/shared';
import type { AutomationDraft } from '@sharetable/shared';
import type { OpenAutomation } from '../draft/OpenAutomation.ts';
import { changeStep, findStep } from '../draft/tree.ts';
import type { StepId } from '../draft/tree.ts';

let sessions = 0;
/**
 * The code of one step while its window is open. Everything written in it is one "Undo" of the automation, because the editor has its own undo for the
 * letters. What comes from elsewhere, for example from another person, goes to `onOther`. null: the step is gone.
 */
export class CodeSession {
  readonly #open: OpenAutomation;
  readonly #stepId: StepId;
  readonly #topic = `script-session-${++sessions}`;
  readonly #end: () => void;
  #known: string | null;
  /** The draft with the last letters. As long as it is the newest one, further letters belong to the same "Undo". */ #mine: AutomationDraft | null = null;
  #isWriting = false;
  constructor(open: OpenAutomation, stepId: StepId, onOther: (code: string | null) => void) {
    this.#open = open;
    this.#stepId = stepId;
    this.#known = this.#code();
    this.#end = open.state.subscribe(() => {
      if (this.#isWriting) return;
      const now = this.#code();
      if (now === this.#known) return;
      this.#known = now;
      onOther(now);
    });
  }
  write(code: string): void {
    if (code === this.#known) return;
    this.#isWriting = true;
    try {
      const { now, future } = this.#open.state.get().history;
      if (this.#mine !== null && Object.is(now, this.#mine) && future.length === 0) this.#open.undo();
      // Everything is as it was before the window was opened, so there is nothing to take back.
      if (code !== this.#code()) this.#open.change((draft) => changeStep(draft, this.#stepId, (step) => (step.type === 'runScript' ? { ...step, code } : step)), t('the change of the script'),
        this.#topic);
      this.#mine = this.#open.draft;
      this.#known = code;
    } finally { this.#isWriting = false; }
  }
  close(): void { this.#end(); }
  #code(): string | null { const step = findStep(this.#open.draft, this.#stepId)?.step; return step?.type === 'runScript' ? step.code ?? '' : null; }
}
