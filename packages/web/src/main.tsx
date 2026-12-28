import { StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { VIEW_BY_LINK, t } from '@sharetable/shared';
import { ErrorBoundary } from './shell/ErrorBoundary.tsx';
import { startLanguage } from './state/language.ts';
import './look/base.css';

/** Whoever opens a form by its link gets the form and nothing of the app: no session is asked for, and no table is loaded. */
const isForm = location.pathname === '/f';
/** The same for an interface by link. */
const isView = location.pathname === VIEW_BY_LINK;
const page = async (): Promise<ReactNode> => {
  const { default: Page } = await (isForm ? import('./forms/open/OpenPage.tsx') : isView ? import('./interfaces/link/LinkPage.tsx') : import('./shell/App.tsx'));
  return <Page />;
};

/** Safari has `Temporal` since the end of 2026, others a little longer. Only a browser without it loads a stand-in, before everything that uses it. */
const ready = async (): Promise<unknown> => ('Temporal' in globalThis ? null : import('temporal-polyfill/global'));

const place = document.getElementById('app');
// The boundary is for a fault in the frame itself. Without one the page stays white, and nobody knows why.
if (place) {
  const show = (shown: ReactNode): void => { createRoot(place).render(<StrictMode><ErrorBoundary>{shown}</ErrorBoundary></StrictMode>); };
  Promise.all([startLanguage(isForm), ready()]).then(page).then(show, (error: unknown) => {
    place.textContent = t('This page could not be loaded. Load it again.');
    void import('./reports/unloaded.tsx').then((unloaded) => { unloaded.default(place, error); });
  });
}
