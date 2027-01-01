import { useState } from 'react';
import { t } from '@toastable/shared';
import type { PageButton, PageConfig, TableDescription } from '@toastable/shared';
import { call } from '../../../../api/call.ts';
import { Button, IconButton } from '../../../../parts/Button.tsx';
import { TextField } from '../../../../parts/TextField.tsx';
import { useLoad } from '../../../../parts/useLoad.ts';
import { may } from '../../../../structure/rights.ts';
import { useBuilding } from '../../building.ts';
import type { OpenPart } from '../../building.ts';
import { Group } from '../Group.tsx';
import { useRecordPages } from '../OpenGroup.tsx';
import { ButtonDoes } from './ButtonDoes.tsx';
import type { NextButton } from './ButtonDoes.tsx';
import { ButtonMore } from './ButtonMore.tsx';
import styles from '../Settings.module.css';

type WithButtons = Extract<PageConfig, { type: 'list' | 'record' }>;
const MOST = 20;

/** Buttons beside each record. */
export function ButtonsGroup({ part, table, change }: { part: WithButtons; table: TableDescription; change: OpenPart['change'] }) {
  const { base, pages, pageId: here } = useBuilding();
  const mayStart = may(base, 'automation.edit');
  const { data, state, reload } = useLoad(`${base.id} ${table.id} ${String(mayStart)}`, async () => {
    if (!mayStart) return null;
    const { automations } = await call('listAutomations', { params: { baseId: base.id } });
    return automations.filter(({ trigger, tables }) => trigger === 'buttonClicked' && tables.includes(table.id));
  });
  const fitting = useRecordPages(table.id).data ?? [];
  // A page for one record opens with the record of the button, so it has to be one of this table.
  const others = pages.filter(({ id, type }) => id !== here && (type !== 'record' || fitting.some((one) => one.id === id))).map(({ id, name }) => [id, name] as const);
  const { buttons } = part;
  const set = (next: PageButton[], label: string, topic?: string): void => { change(() => ({ buttons: next }), label, topic); };
  /** The button as it is by then: an answer of the server can come after somebody went on typing. */
  const replace = (id: string, next: NextButton, topic?: string): void => {
    change((now) => ('buttons' in now ? { buttons: now.buttons.map((one) => (one.id !== id ? one : typeof next === 'function' ? next(one) : next)) } : {}), t('the change of a button'), topic);
  };
  const [added, setAdded] = useState<string | null>(null);
  const add = (): void => {
    const id = crypto.randomUUID().slice(0, 8);
    const free = data?.[0];
    setAdded(id);
    set([...buttons, free ? { id, label: free.name.slice(0, 60), automationId: free.id } : { id, label: t('Open'), address: { formula: '', timeZone: base.timeZone } }], t('the new button'));
  };
  return (
    <Group id="buttons" title={t('Buttons')} brief={buttons.length > 0 ? String(buttons.length) : t('None|buttons')}>
      <p className={styles['soft']}>{t('A button stands beside each record. It changes the record, starts an automation with it, or opens something.')}</p>
      {buttons.map((button, index) => (
        <section key={button.id} className={styles['box']} aria-label={t('Button {number}', { number: index + 1 })}>
          <TextField label={t('Text on the button')} value={button.label} maxLength={60} autoComplete="off" autoFocus={button.id === added} error={button.label.trim() ? null : t('A button needs a text.')}
            onChange={(label) => { replace(button.id, (now) => ({ ...now, label }), `button ${button.id}` /* no text */); }} />
          <ButtonDoes button={button} index={index} table={table} choices={{ automations: data, pages: others, reload }}
            onChange={(next, topic) => { replace(button.id, next, topic); }} />
          <ButtonMore button={button} table={table} onChange={(next, topic) => { replace(button.id, next, topic); }} />
          <div className={styles['row']}>
            <IconButton icon="up" label={t('Move {name} up', { name: button.label })} disabled={index === 0} onClick={() => { set(buttons.toSpliced(index, 1).toSpliced(index - 1, 0, button), t('the move of a button'));
              }} />
            <Button look="quiet" icon="trash" onClick={() => { set(buttons.toSpliced(index, 1), t('the deleted button')); }}>{t('Delete the button')}</Button>
          </div>
        </section>
      ))}
      {state === 'failed' && <p role="alert">{t('The automations could not be loaded.')}</p>}
      <div><Button icon="plus" disabled={buttons.length >= MOST || (mayStart && !data && state !== 'failed')} onClick={add}>{t('Add a button')}</Button></div>
    </Group>
  );
}
