import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { openQuestion } from '../state/openQuestion.ts';
import { useStore } from '../state/store.ts';

/** Asks when a change would show people who have only an interface all records of a table. */
export function OpenAnyway() {
  const question = useStore(openQuestion);
  if (!question) return null;
  const no = (): void => { question.answer(false); };
  return (
    <Dialog title={t('Open it to people from outside?')} onClose={no} onSubmit={() => { question.answer(true); }}
      actions={<><Button onClick={no}>{t('Cancel')}</Button><Button look="danger" type="submit">{t('Yes, they may see all of it')}</Button></>}>
      <p>{question.text}.</p>
      <p>{t('Limits stand on the page “Access” of the base, and in the window in which a page is published.')}</p>
    </Dialog>
  );
}
