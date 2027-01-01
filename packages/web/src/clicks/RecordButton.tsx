import { useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import { t } from '@toastable/shared';
import type { ApiRecord, FieldDescription, Id } from '@toastable/shared';
import { Icon } from '../parts/Icon.tsx';
import { clickKey } from './Clicks.ts';
import type { Shown } from './Clicks.ts';
import { clicks, press, whyNot } from './openClicks.ts';
import { linkTo, openingOf } from './opening.ts';
import { pageButtonOf } from './pageButtons.ts';
import styles from './RecordButton.module.css';

const WORDS: Readonly<Record<Shown, string>> = { sent: t('Waiting'), waiting: t('Waiting'), running: t('Running'), done: t('Done'), failed: t('Failed'), already: t('Already running') };
interface Props { field: FieldDescription; record: ApiRecord; look: { label: string; color: string }; tabIndex?: 0 | -1 }
/** The button of a record. `tabIndex` -1 where the keyboard gets to it in another way. */
export function RecordButton(props: Props) {
  const { field, record, look, tabIndex = 0 } = props;
  // Its condition doesn't fit this record.
  if (record.hides?.includes(field.id)) return null;
  const opening = openingOf(field, record);
  const asks = pageButtonOf(field)?.asks !== undefined;
  if (!opening) return <Starter {...props} />;
  const common = {
    'data-press': '', 'data-hue': look.color, className: styles['button'], tabIndex,
    onMouseDown: (event: MouseEvent) => { if (tabIndex === -1) event.preventDefault(); },
  };
  if ('why' in opening) return <span className={styles['place']}><button type="button" {...common} aria-disabled title={opening.why} onClick={() => { press(field, record); }}><span>{look.label}</span></button></span>;
  const { href, place } = opening;
  // Not a link, because the middle button and the menu of a link would get past the question.
  if (asks) return <span className={styles['place']}><button type="button" {...common} onClick={() => { press(field, record); }}><span>{look.label}</span>{!place && <Icon name="leave" size={12} />}</button></span>;
  if (place) return <span className={styles['place']}><a {...common} href={href} draggable={false} onClick={(event) => { if (isPlain(event)) { event.preventDefault(); press(field, record); } }}><span>{look.label}</span></a></span>;
  return <span className={styles['place']}><a {...common} {...linkTo(href)} title={href} draggable={false}><span>{look.label}</span><Icon name="leave" size={12} /></a></span>;
}
/** With Ctrl or the middle button it opens in a new tab, like any link. */
const isPlain = (event: MouseEvent): boolean => !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0);
function Starter({ field, record, look, tabIndex = 0 }: Props) {
  const key = clickKey({ recordId: record.id as Id<'record'>, fieldId: field.id });
  const now = useSyncExternalStore(clicks.shown.subscribe, () => clicks.shown.get().get(key));
  const isBusy = now === 'sent' || now === 'waiting' || now === 'running';
  const why = whyNot(field);
  return (
    <span className={styles['place']}>
      <button type="button" data-press="" data-hue={look.color} data-now={now} className={styles['button']} tabIndex={tabIndex} aria-disabled={why !== null || isBusy || undefined}
        title={why ?? look.label}
        onMouseDown={(event) => { if (tabIndex === -1) event.preventDefault(); }} onClick={() => { press(field, record); }}>
        {isBusy && <i aria-hidden="true" />}{now === 'done' && <Icon name="check" size={12} />}{now === 'failed' && <Icon name="warn" size={12} />}
        <span>{now ? WORDS[now] : look.label}</span>
      </button>
      {now && <span role="status" className="unseen">{t('{where}: {message}', { where: look.label, message: WORDS[now] })}</span>}
    </span>
  );
}
