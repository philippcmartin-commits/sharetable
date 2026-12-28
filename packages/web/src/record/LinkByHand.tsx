import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { TextField } from '../parts/TextField.tsx';

/** When the browser doesn't let the app copy: the link, selected. */
export const LinkByHand = ({ onClose }: { onClose: () => void }) => (
  <Dialog title={t('Copy the link')} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
    <p>{t('The browser didn\'t let ShareTable copy it. The link is selected, so you can copy it with Ctrl+C.')}</p>
    <TextField label={t('Link to this record')} readOnly value={location.href} onChange={() => {}} onFocus={(event) => { event.target.select(); }} />
  </Dialog>
);
