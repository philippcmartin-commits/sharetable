import { t } from '@sharetable/shared';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { FormError } from './FormError.tsx';
import { useSubmit } from './useSubmit.ts';

/** Asks before something that cannot be undone. Stays open when the work fails. `look`: of its button, if nothing is lost. */
export function Sure({ title, text, button = t('Remove'), look = 'danger', onYes, onClose }: {
  title: string; text: string; button?: string; look?: 'danger' | 'main'; onYes: () => Promise<unknown>; onClose: () => void;
}) {
  const { busy, submit, error } = useSubmit(async () => { await onYes(); onClose(); });
  return (
    <Dialog title={title} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look={look} type="submit" busy={busy}>{button}</Button></>}>
      <p>{text}</p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
