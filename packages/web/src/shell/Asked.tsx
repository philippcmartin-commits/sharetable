import { lazy, Suspense } from 'react';
import type { AskingPlace } from '../extensions/inBase/placeActions.ts';
import { pageQuestion } from '../interfaces/askPage.ts';
import { useBase } from '../state/places.ts';
import { useStore } from '../state/store.ts';
import { AskStructure } from '../structure/AskStructure.tsx';
import { answered, asked } from './asked.ts';

const PlaceDialogs = lazy(() => import('../extensions/inBase/PlaceDialogs.tsx'));
const BaseLevel = lazy(() => import('../inbox/BaseLevel.tsx'));
const PageQuestions = lazy(() => import('../interfaces/build/pages/PageQuestions.tsx'));

const isAboutPlace = (asking: object & { kind: string }): asking is AskingPlace => ['newExtensionPlace', 'extensionPlace', 'renameExtensionPlace'].includes(asking.kind);
/** The dialog for what was asked in the sidebar. */
export function Asked() {
  const now = useStore(asked);
  const aboutPages = useStore(pageQuestion);
  const { data } = useBase();
  if (aboutPages) return <Suspense><PageQuestions question={aboutPages} /></Suspense>;
  if (!now) return null;
  const { asking } = now;
  const base = data?.id === now.base.id ? data : now.base;
  if (asking.kind === 'notifications') return <Suspense><BaseLevel base={base} onClose={answered} /></Suspense>;
  if (isAboutPlace(asking)) return <Suspense><PlaceDialogs base={base} asking={asking} onClose={answered} /></Suspense>;
  return <AskStructure base={base} asking={asking} onClose={answered} />;
}
