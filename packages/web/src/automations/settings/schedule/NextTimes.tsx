import { useEffect, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { AnswerOf, Id, Schedule } from '@sharetable/shared';
import { messageOf } from '../../../api/ApiError.ts';
import { call } from '../../../api/call.ts';
import styles from '../Settings.module.css';

const WAIT_MS = 300;
/** The next five times as the server works them out, so what is shown is what happens, also around a change of the clocks. */
export function NextTimes({ baseId, schedule, timeZone }: { baseId: Id<'base'>; schedule: Schedule; timeZone: string }) {
  const [found, setFound] = useState<{ times: AnswerOf<'previewSchedule'>['times'] } | { error: unknown } | null>(null);
  const key = JSON.stringify(schedule);
  useEffect(() => {
    let isOpen = true;
    const timer = setTimeout(() => {
      call('previewSchedule', { params: { baseId }, body: { schedule: JSON.parse(key) as Schedule } }).then(({ times }) => { if (isOpen) setFound({ times }); }, (error: unknown) => {
        if (isOpen) setFound({ error }); });
    }, WAIT_MS);
    return () => { isOpen = false; clearTimeout(timer); };
  }, [baseId, key]);
  const format = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone });
  return (
    <section className={styles['next']} aria-label={t('Next times')} aria-live="polite">
      <h3>{t('Next times')}</h3>
      {found === null ? <p>…</p> : 'error' in found ? <p>{messageOf(found.error)}</p>
        : found.times.length === 0 ? <p>{t('There is none any more. Choose a later time.')}</p>
          : <ol>{found.times.map((at) => <li key={at}><time dateTime={at}>{format.format(new Date(at))}</time></li>)}</ol>}
      <p className={styles['note']}>{t('Times in {zone}. They count once the automation is published and on.', { zone: timeZone.replaceAll('_', ' ') })}</p>
    </section>
  );
}
