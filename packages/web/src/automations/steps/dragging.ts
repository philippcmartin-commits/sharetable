import { createStore } from '../../state/store.ts';
import type { StepId } from '../draft/tree.ts';

/** The step that is being dragged. Every place where it could go shows itself. */
export const dragging = createStore<StepId | null>(null);
