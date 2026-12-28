import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { useInterfaces } from '../../state/interfaces.ts';
import { LinksPart } from './links/LinksPart.tsx';
import { PeoplePart } from './PeoplePart.tsx';
import { mayOpenLinks, mayShare } from './rights.ts';

/** The window behind "Share" of an interface: people first, then links, for whoever has the right. A question can't stand in the form of this window, so a part puts it beside it with `onBeside`. */
export function ShareWindow({ interfaceId, baseId, onClose }: { interfaceId: Id<'interface'>; baseId: Id<'base'>; onClose: () => void }) {
  const inside = useInterfaces().data?.find(({ id }) => id === interfaceId);
  const [beside, setBeside] = useState<ReactNode>(null);
  return (
    <>
      <Dialog size="l" title={t('Share {name}', { name: inside?.name ?? '' })} onClose={onClose} actions={<Button onClick={onClose}>{t('Done')}</Button>}>
        {inside?.canShare && <PeoplePart inside={inside} baseId={baseId} onBeside={setBeside} />}
        {inside && mayShare(inside) && <LinksPart interfaceId={interfaceId} baseId={baseId} mayOpen={mayOpenLinks(inside)} />}
      </Dialog>
      {beside}
    </>
  );
}
