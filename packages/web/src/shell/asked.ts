import type { BaseDescription } from '@sharetable/shared';
import type { AskingPlace } from '../extensions/inBase/placeActions.ts';
import { askPage } from '../interfaces/askPage.ts';
import { createStore } from '../state/store.ts';
import type { Asking } from '../structure/asking.ts';

/** `notifications`: which news of this base one wants. */
type BaseQuestion = Asking | AskingPlace | { kind: 'notifications' };
/** The question about the open base that is on the screen. It is asked in the sidebar, but lives outside of it, because the sidebar can go away at any moment. */
export const asked = createStore<{ asking: BaseQuestion; base: BaseDescription } | null>(null);
export const askAbout = (base: BaseDescription) => (asking: BaseQuestion): void => { asked.set({ asking, base }); };
export const answered = (): void => { asked.set(null); askPage(null); };
/** Another base was opened. Only an import goes on, because it is writing. */
export const leaveBase = (baseId: string | null): void => { asked.set((now) => (now && now.base.id !== baseId && now.asking.kind !== 'import' ? null : now)); };
