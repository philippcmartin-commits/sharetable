import type { Id } from '@sharetable/shared';
import { createStore } from '../state/store.ts';

/** The field whose dependencies stand beside the table. It stays while somebody goes to another view, so that they can look at one line after the other. */
export const openDependencies = createStore<Id<'field'> | null>(null);
