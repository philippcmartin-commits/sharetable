import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { CopyLink } from '../join/CopyLink.tsx';
import { ClosedNote } from './ClosedNote.tsx';

/** `mailedTo`: it is also sent to this address. `isOnlyHere`: nobody can come from another computer now. */
export interface MadeLink { title: string; to: string; until: string; mailedTo: string | null; isOnlyHere?: boolean }
/** Shows a secret link this once, with a button that copies it. */
export function LinkDialog({ title, to: link, until, mailedTo, isOnlyHere = false, onClose }: MadeLink & { onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
      {isOnlyHere && <ClosedNote>{t('The link below works only on this computer. Once others can come in, invite the person again: the new link replaces this one.')}</ClosedNote>}
      {mailedTo !== null && <p>{t('An email with a link is on its way to {email}. You don’t have to pass this one on.', { email: mailedTo })}</p>}
      <p>{t('This link works until {when}. Whoever has it can use it. It is not shown again.', { when: until })}</p>
      <CopyLink link={link} name={title} />
    </Dialog>
  );
}
