import { useState } from 'react';
import { t } from '@toastable/shared';
import type { AutomationSummary, Id, PageConfig, TableDescription } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Select } from '../../../parts/Select.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { FormulaEditor } from '../../../structure/settings/FormulaEditor.tsx';
import { FormulaZone } from '../../../structure/settings/FormulaSettings.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { may } from '../../../structure/rights.ts';
import { useBuilding } from '../building.ts';
import type { OpenPart } from '../building.ts';
import { Group } from './Group.tsx';
import { useRecordPages } from './OpenGroup.tsx';
import styles from './Settings.module.css';

type WithButtons = Extract<PageConfig, { type: 'list' | 'record' }>;
type PageButton = WithButtons['buttons'][number];
type Does = 'start' | 'open' | 'page';
interface Choices { /** null: not known, or this person may not choose any. */ automations: readonly AutomationSummary[] | null; pages: readonly (readonly [string, string])[] }
const MOST = 20;
const doesNow = ({ address, pageId }: PageButton): Does => (address ? 'open' : pageId ? 'page' : 'start');

/** Buttons beside each record. */
export function ButtonsGroup({ part, table, change }: { part: WithButtons; table: TableDescription; change: OpenPart['change'] }) {
  const { base, pages, pageId: here } = useBuilding();
  const mayStart = may(base, 'automation.edit');
  const { data, state } = useLoad(`${base.id} ${table.id} ${String(mayStart)}`, async () => {
    if (!mayStart) return null;
    const { automations } = await call('listAutomations', { params: { baseId: base.id } });
    return automations.filter(({ trigger, tables }) => trigger === 'buttonClicked' && tables.includes(table.id));
  });
  const fitting = useRecordPages(table.id).data ?? [];
  // A page for one record opens with the record of the button, so it has to be one of this table.
  const others = pages.filter(({ id, type }) => id !== here && (type !== 'record' || fitting.some((one) => one.id === id))).map(({ id, name }) => [id, name] as const);
  const { buttons } = part;
  const set = (next: PageButton[], label: string, topic?: string): void => { change(() => ({ buttons: next }), label, topic); };
  const [added, setAdded] = useState<string | null>(null);
  const add = (): void => {
    const id = crypto.randomUUID().slice(0, 8);
    const free = data?.[0];
    setAdded(id);
    set([...buttons, free ? { id, label: free.name.slice(0, 60), automationId: free.id } : { id, label: t('Open'), address: { formula: '', timeZone: base.timeZone } }], t('the new button'));
  };
  return (
    <Group id="buttons" title={t('Buttons')} brief={buttons.length > 0 ? String(buttons.length) : t('None|buttons')}>
      <p className={styles['soft']}>{t('A button stands beside each record. It starts an automation with it, or opens an address or a page.')}</p>
      {buttons.map((button, index) => (
        <section key={button.id} className={styles['box']} aria-label={t('Button {number}', { number: index + 1 })}>
          <TextField label={t('Text on the button')} value={button.label} maxLength={60} autoComplete="off" autoFocus={button.id === added} error={button.label.trim() ? null : t('A button needs a text.')}
            onChange={(label) => { set(buttons.with(index, { ...button, label }), t('the change of a button'), `button ${button.id}` /* no text */); }} />
          <What button={button} index={index} table={table} choices={{ automations: data, pages: others }}
            onChange={(next, topic) => { set(buttons.with(index, next), t('the change of a button'), topic); }} />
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
/** What a click on it does. */
function What({ button, index, table, choices: { automations, pages }, onChange }: { button: PageButton; index: number; table: TableDescription; choices: Choices; onChange: (next: PageButton, topic?: string) => void }) {
  const { base, state } = useBuilding();
  const does = doesNow(button);
  const { id, label, address, automationId, pageId } = button;
  const [firstOne, firstPage] = [automations?.[0]?.id, pages[0]?.[0]];
  const choose = (next: Does): void => {
    if (next === 'open') onChange({ id, label, address: address ?? { formula: '', timeZone: base.timeZone } });
    if (next === 'page' && firstPage) onChange({ id, label, pageId: firstPage as Id<'page'> });
    if (next === 'start' && firstOne) onChange({ id, label, automationId: firstOne });
  };
  const offered: [Does, string][] = [['start', t('starts an automation')], ['open', t('opens an address')], ['page', t('opens a page of this interface')]];
  const isOffered = (one: Does): boolean => one === does || one === 'open' || (one === 'page' ? pages.length > 0 : firstOne !== undefined);
  const all = (automations ?? []).map((one): [string, string] => [one.id, one.state === 'on' ? one.name : t('{name} (switched off)', { name: one.name })]);
  const known = (options: readonly (readonly [string, string])[], now: string, missing: string) => (options.some(([one]) => one === now) ? options : [[now, missing] as const, ...options]);
  const found = state.view.problems.find(({ path }) => path[0] === 'buttons' && path[1] === index && path[2] === 'address');
  const at = found?.path.at(-1);
  return (
    <>
      <Setting label={t('A click')}><Select<Does> label={t('A click')} value={does} options={offered.filter(([one]) => isOffered(one))} onChange={choose} /></Setting>
      {!isOffered('start') && automations && <p className={styles['soft']}>{t('To start an automation, make one first that begins with "When a button is clicked" in {table}.', { table: table.name })}</p>}
      {automationId && <Setting label={t('Starts')}><Select<string> label={t('Starts')} value={automationId} disabled={!automations} options={known(all, automationId, t('An automation that can\'t be chosen here'))}
        onChange={(one) => { onChange({ id, label, automationId: one as Id<'automation'> }); }} /></Setting>}
      {pageId && <Setting label={t('Opens')} hint={t('A page for one record opens with the record of the button.')}><Select<string> label={t('Opens')} value={pageId} options={known(pages, pageId, t('A page that doesn\'t fit'))}
        onChange={(one) => { onChange({ id, label, pageId: one as Id<'page'> }); }} /></Setting>}
      {address && <>
        <FormulaEditor formula={address.formula} fields={table.fields} example={'"https://example.com/?q=" & ENCODE_URL_COMPONENT({Name})'} takesFocus={false}
          wrong={found && address.formula.trim() ? { message: found.message, at: typeof at === 'number' ? at : null } : null}
          onChange={(formula) => { onChange({ id, label, address: { ...address, formula } }, `address ${id}` /* no text */); }} />
        <p className={styles['soft']}>{t('The formula gives each record its own address. It has to begin with https://, http://, mailto: or tel:. Where it gives nothing, the button is grey.')}</p>
        <FormulaZone value={address.timeZone} onChange={(timeZone) => { onChange({ id, label, address: { ...address, timeZone } }); }} />
      </>}
    </>
  );
}
