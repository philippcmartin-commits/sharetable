import type { DraftStep } from '@sharetable/shared';
import { createStore } from '../../state/store.ts';

/** The step that was copied, until the page is closed. It can be put into another automation too. */
export const copied = createStore<DraftStep | null>(null);
