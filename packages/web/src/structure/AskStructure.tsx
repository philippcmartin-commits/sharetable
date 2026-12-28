import { lazy, Suspense } from 'react';
import type { BaseDescription } from '@sharetable/shared';
import { FaultBoundary } from '../reports/FaultBoundary.tsx';
import type { Asking } from './asking.ts';

const StructureDialog = lazy(() => import('./StructureDialog.tsx'));
/** The dialog for a question, loaded when the first one is asked. */
export const AskStructure = ({ base, asking, onClose }: { base: BaseDescription; asking: Asking | null; onClose: () => void }) => (asking && (
  <FaultBoundary><Suspense fallback={null}><StructureDialog base={base} asking={asking} onClose={onClose} /></Suspense></FaultBoundary>
));
