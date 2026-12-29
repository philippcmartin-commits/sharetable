import type { Id, InterfaceSummary, PageSummary } from '@toastable/shared';
import { createStore } from '../state/store.ts';

type OnInterface = { baseId: Id<'base'>; inside: InterfaceSummary };
/** What is asked about interfaces and their pages. */
export type PageQuestion = { kind: 'newInterface'; baseId: Id<'base'> } | ({ kind: 'newPage' | 'about' | 'look' | 'share' | 'lookAs' } & OnInterface) | ({ kind: 'renamePage'; page: PageSummary } & OnInterface);
/** Asked in the sidebar or in the builder, but shown outside of both, because the sidebar can go away at any moment. Only whoever builds or shares is ever asked, so the dialogs are loaded then. */
export const pageQuestion = createStore<PageQuestion | null>(null);
/** Another base was opened. */
export const leaveInterfaces = (baseId: string | null): void => { pageQuestion.set((now) => (now && now.baseId !== baseId ? null : now)); };
export const askPage = (question: PageQuestion | null): void => { pageQuestion.set(question); };
