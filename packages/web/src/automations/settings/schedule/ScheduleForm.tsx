import { t } from '@sharetable/shared';
import type { DraftTrigger, Schedule } from '@sharetable/shared';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Select } from '../../../parts/Select.tsx';
import { WrittenInput } from '../../../parts/WrittenInput.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { TimeZonePicker } from '../../../structure/settings/TimeZonePicker.tsx';
import { useEditing } from '../../editing.ts';
import { MomentInput } from '../MomentInput.tsx';
import { NextTimes } from './NextTimes.tsx';
import { EVERY, MOST_STEP, WEEKDAYS, clockFrom, clockText, dayText, isOnCalendar, newSchedule, sortedClocks } from './scheduleDraft.ts';
import styles from '../Settings.module.css';

const UNITS = { minutes: t('minutes'), hours: t('hours'), days: t('days'), weeks: t('weeks'), months: t('months') } as const;
const HOW_MANY = {
  minutes: t('Every how many minutes'), hours: t('Every how many hours'), days: t('Every how many days'), weeks: t('Every how many weeks'), months: t('Every how many months'),
} as const;
const MONTH_DAYS = [...Array.from({ length: 31 }, (_, index) => index + 1), -1];
const MOST_TIMES = 48;
export function ScheduleForm({ trigger, onChange }: { trigger: Extract<DraftTrigger, { type: 'schedule' }>; onChange: (next: Partial<typeof trigger>, topic: string) => void }) {
  const { base } = useEditing();
  const schedule = trigger.schedule ?? newSchedule('days', null, Date.now(), base.timeZone);
  const zone = isOnCalendar(schedule) ? schedule.timeZone : base.timeZone;
  const put = (next: Schedule, topic: string): void => { onChange({ schedule: next }, topic); };
  return (
    <>
      <Setting label={t('How often')}><Select label={t('How often')} value={schedule.every} options={EVERY}
        onChange={(every) => { put(newSchedule(every, schedule, Date.now(), base.timeZone), 'every'); }} /></Setting>
      {schedule.every === 'once' ? <Setting plain label={t('When')}><MomentInput label={t('When')} value={schedule.at} timeZone={zone}
        onChange={(at) => { if (at) put({ every: 'once', at }, 'at'); }} /></Setting> : (
        <Setting plain label={t('Every')}>
          <div className={styles['line']}>
            <WrittenInput type="number" aria-label={HOW_MANY[schedule.every]}
              className={`${styles['input']} ${styles['number']}`} min={1} max={MOST_STEP[schedule.every]} value={String(schedule.step)} key={schedule.every}
              onWrite={(target) => { if (target.value !== '' && target.validity.valid) put({ ...schedule, step: target.valueAsNumber }, 'step'); }} />
            <span>{UNITS[schedule.every]}</span>
          </div>
        </Setting>
      )}
      {schedule.every === 'weeks' && (
        <Setting plain label={t('On these days')}>
          <div className={styles['days']}>
            {WEEKDAYS.map(([day, name]) => <Toggle key={day} label={name} text={name.slice(0, 2)} chosen={schedule.weekdays} one={day}
              onChange={(weekdays) => { put({ ...schedule, weekdays }, 'weekdays'); }} />)}
          </div>
        </Setting>
      )}
      {schedule.every === 'months' && (
        <Setting plain label={t('On these days')} hint={schedule.days.some((day) => day > 28) ? t('A month without this day is left out. "Last day" is there in every month.') : undefined}>
          <div className={styles['days']}>
            {MONTH_DAYS.map((day) => <Toggle key={day} label={dayText(day)} text={day < 0 ? t('Last day') : String(day)} chosen={schedule.days} one={day}
              onChange={(days) => { put({ ...schedule, days }, 'days'); }} />)}
          </div>
        </Setting>
      )}
      {isOnCalendar(schedule) && (
        <>
          <Setting plain label={t('At these times')}>
            <div className={styles['line']}>
              {schedule.times.map((clock, index) => (
                <span key={index} className={styles['line']}>
                  <WrittenInput type="time" aria-label={t('Time {number}', { number: index + 1 })} className={styles['input']} value={clockText(clock)} onWrite={(target) => { const next = clockFrom(target.value);
                    if (next) put({ ...schedule, times: schedule.times.with(index, next) }, `time-${index}`); }} onBlur={() => { put({ ...schedule,
                      times: sortedClocks(schedule.times) }, `time-${index}`); }} />
                  {schedule.times.length > 1 && <IconButton icon="cross" label={t('Remove {name}', { name: clockText(clock) })}
                    onClick={() => { put({ ...schedule, times: schedule.times.toSpliced(index, 1) }, 'times'); }} />}
                </span>
              ))}
              {schedule.times.length < MOST_TIMES && <Button look="quiet" icon="plus"
                onClick={() => { const { hour } = schedule.times.at(-1) ?? { hour: 8 }; put({ ...schedule, times: [...schedule.times, { hour: (hour + 1) % 24, minute: 0 }] }, 'times');
                  }}>{t('Another time')}</Button>}
            </div>
          </Setting>
          <Setting plain label={t('Time zone')}><TimeZonePicker value={schedule.timeZone} onChange={(timeZone) => { if (timeZone) put({ ...schedule, timeZone }, 'zone'); }} /></Setting>
        </>
      )}
      {schedule.every !== 'once' && <Setting plain label={t('Beginning')}
        hint={schedule.every === 'minutes' || schedule.every === 'hours' ? t('The times are counted from here.') : t('Nothing runs before this moment.')}>
        <MomentInput label={t('Beginning')} value={schedule.start} timeZone={zone} onChange={(start) => { if (start) put({ ...schedule, start }, 'start'); }} /></Setting>}
      <Setting label={t('If a time was missed')} hint={t('For example because the computer was asleep or the server was off.')}>
        <Select label={t('If a time was missed')} value={trigger.missed ?? 'runOnceLate'}
          options={[['runOnceLate', t('Run once as soon as possible')], ['skip', t('Leave it out and wait for the next time')]]} onChange={(missed) => { onChange({ missed }, 'missed'); }} />
      </Setting>
      <NextTimes baseId={base.id} schedule={schedule} timeZone={zone} />
    </>
  );
}
/** The last one that is chosen can't be taken away, because without a day there is no schedule. */
function Toggle({ label, text, chosen, one, onChange }: { label: string; text: string; chosen: readonly number[]; one: number; onChange: (next: number[]) => void }) {
  const isOn = chosen.includes(one);
  return <button type="button" aria-label={label} title={label} aria-pressed={isOn}
    onClick={() => { const next = isOn ? chosen.filter((day) => day !== one) : [...chosen, one]; if (next.length > 0) onChange(next); }}>{text}</button>;
}
