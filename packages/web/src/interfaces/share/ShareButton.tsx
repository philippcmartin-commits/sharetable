import { useEffect } from 'react';
import { t } from '@sharetable/shared';
import type { InterfaceSummary } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { signedInAs } from '../../state/session.ts';
import { askPage } from '../askPage.ts';
import { isKept } from './kept.ts';
import { mayShare } from './rights.ts';

/** In the head of an interface, for whoever may give it to others. After a look at the page as a client, the window opens again with what was entered. */
export function ShareButton({ inside }: { inside: InterfaceSummary }) {
  const share = (): void => { askPage({ kind: 'share', baseId: inside.baseId, inside }); };
  const isWaiting = inside.canShare && !signedInAs()?.viewingAs && isKept(inside.id);
  useEffect(() => { if (isWaiting) share(); }, [isWaiting]);
  return mayShare(inside) && <Button icon="people" onClick={share}>{t('Share')}</Button>;
}
