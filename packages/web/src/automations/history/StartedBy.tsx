import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import { linesOf } from '../readable/lines.ts';
import { Given } from '../readable/Given.tsx';
import { RecordLink } from '../readable/RecordLink.tsx';
import { triggerSummary } from '../steps/stepSummary.ts';
import { TRIGGER_WORDS } from '../steps/stepWords.ts';
import { startRecord } from './startRecord.ts';
import { momentText } from './runWords.ts';
import { useLooking } from './looking.ts';
import styles from './RunPage.module.css';

const moment = (at: string): string => momentText(at, Date.now());
/** What set the run off: the record, the person, the time, or another automation. */
export function StartedBy() {
  const { base, run, names } = useLooking();
  const [isOpen, setOpen] = useState(false);
  const { trigger, startedBy, causedBy, rerunOf, definition, isTest } = run;
  const { type } = definition.trigger;
  const start = type ? `${TRIGGER_WORDS[type].name} ${triggerSummary(definition.trigger, base)}` : t('Nothing was chosen yet.');
  const record = startRecord(run, base);
  const chain = (runId: Id<'run'>, automationId = run.automationId) => basePlace(base.id, { part: 'automations', automationId, runs: runId });
  return (
    <section className={styles['started']} aria-label={t('What started it')}>
      <h3>{t('What started it')}</h3>
      <p>{isTest ? t('A test, as if this had happened: {start}', { start }) : start}</p>
      <dl>
        {record && <div><dt>{t('Record')}</dt><dd><RecordLink base={base} tableId={record.tableId} id={record.id} name={record.name} /></dd></div>}
        {startedBy && <div><dt>{rerunOf ? t('Run again by') : t('Person')}</dt><dd>{startedBy.name}</dd></div>}
        {causedBy && <div><dt>{t('Automation')}</dt><dd>
          {causedBy.isThere ? <Go to={chain(causedBy.runId, causedBy.automationId)}>{causedBy.name}</Go>
            : causedBy.name ? t('{name}, which was deleted or whose run is too old to be kept', { name: causedBy.name }) : t('An automation, which was deleted or whose run is too old to be kept')}
          {causedBy.depth > 0 && `, ${t('this is number {number} in a chain', { number: causedBy.depth + 2 })}`}</dd></div>}
        {rerunOf && <div><dt>{t('Repeats')}</dt><dd><Go to={chain(rerunOf)}>{t('an earlier run')}</Go></dd></div>}
        {trigger.schedule && <div><dt>{t('Planned for')}</dt><dd>{moment(trigger.schedule.plannedFor)}</dd></div>}
        {trigger.comment && <div><dt>{trigger.comment.isReply ? t('Reply') : t('Comment')}</dt><dd className={styles['said']}>{trigger.comment.text}</dd></div>}
        {trigger.reaction && <div><dt>{t('Reaction')}</dt><dd>{trigger.reaction.emoji}</dd></div>}
      </dl>
      {trigger.cells && (
        <details open={isOpen} onToggle={(event) => { setOpen(event.currentTarget.open); }}>
          <summary>{t('The record as it was then')}</summary>
          {isOpen && <Given title={t('Fields')} value={trigger.cells} lines={linesOf(trigger.cells, base, names)} base={base} />}
        </details>
      )}
    </section>
  );
}
