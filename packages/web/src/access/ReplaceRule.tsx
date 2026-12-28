import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';

/** Asked instead of saving when a rule is there already. "Back" leads to the form as it was filled in. */
export function ReplaceRule({ text, busy, error, onBack, onReplace, onClose }: {
  text: string; busy: boolean; error: string | null; onBack: () => void; onReplace: () => void; onClose: () => void;
}) {
  return (
    <Dialog title={t('Replace the rule?')} onClose={onClose} onSubmit={onReplace}
      actions={<><Button autoFocus onClick={onBack}>{t('Back')}</Button><Button look="danger" type="submit" busy={busy}>{t('Replace')}</Button></>}>
      <p>{text}</p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
