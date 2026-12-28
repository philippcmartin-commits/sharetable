import { t, tCount } from '@sharetable/shared';
import { Sure } from '../parts/Sure.tsx';
import { useStore } from '../state/store.ts';
import { doomed } from '../table/askDelete.ts';

/** The question of `sureToDelete`. On a page of an interface there is no trash and no way back, so it is asked there for every record. */
export function AskDelete() {
  const now = useStore(doomed);
  if (!now) return null;
  return <Sure title={now.count === 1 ? t('Delete this record?') : tCount(now.count, 'Delete {count} record?', 'Delete {count} records?')}
    text={t('You can\'t undo this here. Whoever manages the table can bring it back from the trash.')} button={now.count === 1 ? t('Delete record') : tCount(now.count, 'Delete {count} record', 'Delete {count} records')}
    onYes={() => { now.answer(true); return Promise.resolve(); }} onClose={() => { doomed.get()?.answer(false); }} />;
}
