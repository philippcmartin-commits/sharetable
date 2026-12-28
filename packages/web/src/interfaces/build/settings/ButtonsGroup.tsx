import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, PageConfig, TableDescription } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Select } from '../../../parts/Select.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { may } from '../../../structure/rights.ts';
import { useBuilding } from '../building.ts';
import type { OpenPart } from '../building.ts';
import { Group } from './Group.tsx';
import styles from './Settings.module.css';

type WithButtons = Extract<PageConfig, { type: 'list' | 'record' }>;
type PageButton = WithButtons['buttons'][number];
const MOST = 20;
/** Buttons beside each record that start an automation. */
export function ButtonsGroup({ part, table, change }: { part: WithButtons; table: TableDescription; change: OpenPart['change'] }) {
  const { base } = useBuilding();
  const mayLoad = may(base, 'automation.edit');
  const { data, state } = useLoad(`${base.id} ${table.id} ${String(mayLoad)}`, async () => {
    if (!mayLoad) return [];
    const { automations } = await call('listAutomations', { params: { baseId: base.id } });
    return automations.filter(({ trigger, tables }) => trigger === 'buttonClicked' && tables.includes(table.id));
  });
  const { buttons } = part;
  const set = (next: PageButton[], label: string, topic?: string): void => { change(() => ({ buttons: next }), label, topic); };
  const free = data?.[0];
  const optionsFor = ({ automationId }: PageButton): [string, string][] => {
    const all = (data ?? []).map(({ id, name, state: now }): [string, string] => [id, now === 'on' ? name : t('{name} (switched off)', { name })]);
    return all.some(([id]) => id === automationId) ? all : [[automationId, t('An automation that can\'t be chosen here')], ...all];
  };
  const [added, setAdded] = useState<string | null>(null);
  return (
    <Group id="buttons" title={t('Buttons')} brief={buttons.length > 0 ? String(buttons.length) : t('None|buttons')}>
      <p className={styles['soft']}>{t('A button stands beside each record and starts an automation with it.')}</p>
      {buttons.map((button, index) => (
        <section key={button.id} className={styles['box']} aria-label={t('Button {number}', { number: index + 1 })}>
          <TextField label={t('Text on the button')} value={button.label} maxLength={60} autoComplete="off" autoFocus={button.id === added} error={button.label.trim() ? null : t('A button needs a text.')}
            onChange={(label) => { set(buttons.with(index, { ...button, label }), t('the change of a button'), `button ${button.id}` /* no text */); }} />
          <Setting label={t('Starts')}><Select<string> label={t('Starts')} value={button.automationId} disabled={!mayLoad} options={optionsFor(button)}
            onChange={(id) => { set(buttons.with(index, { ...button, automationId: id as Id<'automation'> }), t('the change of a button')); }} /></Setting>
          <div className={styles['row']}>
            <IconButton icon="up" label={t('Move {name} up', { name: button.label })} disabled={index === 0} onClick={() => { set(buttons.toSpliced(index, 1).toSpliced(index - 1, 0, button), t('the move of a button'));
              }} />
            <Button look="quiet" icon="trash" onClick={() => { set(buttons.toSpliced(index, 1), t('the deleted button')); }}>{t('Delete the button')}</Button>
          </div>
        </section>
      ))}
      {state === 'failed' && <p role="alert">{t('The automations could not be loaded.')}</p>}
      {!mayLoad ? <p className={styles['soft']}>{t('Only people who may build automations can add a button.')}</p>
        : data && !free ? <p className={styles['soft']}>{t('No automation waits for a button of {table} yet. Make one that begins with "When a button is clicked", then choose it here.', { table: table.name })}</p>
        : <div><Button icon="plus" disabled={!free || buttons.length >= MOST} onClick={() => {
          if (!free) return;
          const id = crypto.randomUUID().slice(0, 8);
          setAdded(id);
          set([...buttons, { id, label: free.name.slice(0, 60), automationId: free.id }], t('the new button'));
        }}>{t('Add a button')}</Button></div>}
    </Group>
  );
}
