import { t } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { Button } from '../parts/Button.tsx';
import notices from '../view/Notices.module.css';
import type { OpenPage } from './usePage.ts';

/** Says that a page has changed or is gone while somebody writes on it. Until they agree, everything stays as it is. */
export function PageNews({ of: { isGone, page, newer, takeNewer }, className }: { of: Pick<OpenPage, 'isGone' | 'page' | 'newer' | 'takeNewer'>; className?: string | undefined }) {
  if (isGone && page) {
    return (
      <div role="alert" className={names(notices['notice'], className)}>
        <p><strong>{t('This page isn\'t available any more.')}</strong> {t('What you see is from before, and nothing here can be saved. Copy what you still need.')}</p>
        <Button look="quiet" onClick={takeNewer}>{t('Close the page')}</Button>
      </div>
    );
  }
  return newer && (
    <div role="status" className={names(notices['notice'], className)}>
      <p><strong>{t('This page was changed meanwhile.')}</strong> {t('Finish what you are doing, then show it as it is now.')}</p>
      <Button look="quiet" onClick={takeNewer}>{t('Show the new version')}</Button>
    </div>
  );
}
