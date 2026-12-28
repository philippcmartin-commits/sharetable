import { lazy, Suspense, useState } from 'react';
import { t } from '@sharetable/shared';
import type { InstalledVersion } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { currentPlace } from '../state/place.ts';
import { signedInAs } from '../state/session.ts';
import { whereIs } from './where.ts';

export interface Reported { /** null: the person says themselves what is wrong. */ error: unknown; where: string; version: string | null; to: string; onClose: () => void }

/** The server may be the very thing that doesn't answer. */
const NotLoaded = ({ to, onClose }: Reported) => (
  <Dialog title={t('Send an error report')} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
    <p>{t('The report could not be prepared, because this page can’t load anything right now. Write to {address} yourself, or load the page again.', { address: to })}</p>
  </Dialog>
);
const ReportDialog = lazy(() => import('./ReportDialog.tsx').catch(() => ({ default: NotLoaded })));
/** The window with the whole report. It is loaded when somebody opens it. */
export const ReportWindow = (reported: Reported) => <Suspense fallback={null}><ReportDialog {...reported} /></Suspense>;

/** Beside an error. Nothing at all for whoever isn't told about the installation, such as people with only an interface, and where there is nobody to write to. */
export function ReportButton({ error, installed = signedInAs()?.installed ?? null, where = whereIs(currentPlace()) }: { error: unknown; installed?: InstalledVersion | null; where?: string }) {
  const [isOpen, setOpen] = useState(false);
  if (!installed?.reportsTo) return null;
  return (
    <>
      <Button onClick={() => { setOpen(true); }}>{t('Send an error report')}</Button>
      {isOpen && <ReportWindow error={error} where={where} version={installed.version} to={installed.reportsTo} onClose={() => { setOpen(false); }} />}
    </>
  );
}
