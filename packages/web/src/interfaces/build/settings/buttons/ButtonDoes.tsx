import { useState } from 'react';
import { t } from '@toastable/shared';
import type { AutomationSummary, Id, PageButton, TableDescription } from '@toastable/shared';
import { call } from '../../../../api/call.ts';
import { Button } from '../../../../parts/Button.tsx';
import { FormError } from '../../../../parts/FormError.tsx';
import { Select } from '../../../../parts/Select.tsx';
import { useSubmit } from '../../../../parts/useSubmit.ts';
import { basePlace, pathOf } from '../../../../state/place.ts';
import { FormulaEditor } from '../../../../structure/settings/FormulaEditor.tsx';
import { FormulaZone } from '../../../../structure/settings/FormulaSettings.tsx';
import { Setting } from '../../../../structure/settings/Setting.tsx';
import { useBuilding } from '../../building.ts';
import { WrittenFields, nextWritten } from './WrittenFields.tsx';
import styles from '../Settings.module.css';

type Does = 'set' | 'start' | 'open' | 'page' | 'copy' | 'remove';
/** A function where the button may have changed since, for example while the server was asked. */
export type NextButton = PageButton | ((now: PageButton) => PageButton);
interface ButtonChoices { /** null: not known, or this person may not choose any. */ automations: readonly AutomationSummary[] | null; pages: readonly (readonly [string, string])[]; reload: () => void }
interface Props { button: PageButton; index: number; table: TableDescription; choices: ButtonChoices; onChange: (next: NextButton, topic?: string) => void }

const doesNow = ({ address, pageId, set, removes, copiesLink }: PageButton): Does => (address ? 'open' : pageId ? 'page' : set ? 'set' : removes ? 'remove' : copiesLink ? 'copy' : 'start');
/** What stays when it does something else: how it looks, what it asks and when it is there. */
function kept({ id, label, color, asks, showIf }: PageButton): Pick<PageButton, 'id' | 'label' | 'color' | 'asks' | 'showIf'> {
  return { id, label, ...(color ? { color } : {}), ...(asks ? { asks } : {}), ...(showIf ? { showIf } : {}) };
}

/** What a click on it does. */
export function ButtonDoes(props: Props) {
  const { button, table, choices: { automations, pages }, onChange } = props;
  const { base } = useBuilding();
  /** Chosen, but there is no automation yet that it could start. */
  const [isStarting, setStarting] = useState(false);
  const does = isStarting ? 'start' : doesNow(button);
  const { address, automationId, pageId, set } = button;
  const [firstOne, firstPage, firstField] = [automations?.[0]?.id, pages[0]?.[0], nextWritten(table, [])];
  const choose = (next: Does): void => {
    const same = kept(button);
    setStarting(next === 'start' && !firstOne);
    if (next === 'set' && firstField) onChange({ ...same, set: [firstField] });
    if (next === 'open') onChange({ ...same, address: address ?? { formula: '', timeZone: base.timeZone } });
    if (next === 'page' && firstPage) onChange({ ...same, pageId: firstPage as Id<'page'> });
    if (next === 'start' && firstOne) onChange({ ...same, automationId: firstOne });
    if (next === 'copy') onChange({ ...same, copiesLink: true });
    if (next === 'remove') onChange({ ...same, removes: true });
  };
  const offered: [Does, string, boolean][] = [
    ['set', t('changes the record'), firstField !== null], ['start', t('starts an automation'), automations !== null], ['page', t('opens a page of this interface, or a form'), pages.length > 0],
    ['open', t('opens an address'), true], ['copy', t('copies the link of the record'), true], ['remove', t('deletes the record'), true],
  ];
  return (
    <>
      <Setting label={t('A click')}><Select<Does> label={t('A click')} value={does} options={offered.filter(([one, , isOffered]) => isOffered || one === does).map(([one, words]) => [one, words] as const)} onChange={choose} /></Setting>
      {isStarting && <NewAutomation {...props} onMade={() => { setStarting(false); }} />}
      {!isStarting && automationId && <Started {...props} automationId={automationId} />}
      {!isStarting && set && <WrittenFields table={table} set={set} onChange={(next, topic) => { onChange({ ...button, set: next }, topic && `${topic} ${button.id}`); }} />}
      {!isStarting && pageId && <Setting label={t('Opens')} hint={t('A page for one record opens with the record of the button.')}>
        <Select<string> label={t('Opens')} value={pageId} options={known(pages, pageId, t('A page that doesn\'t fit'))}
        onChange={(one) => { onChange({ ...button, pageId: one as Id<'page'> }); }} /></Setting>}
      {!isStarting && address && <Address {...props} address={address} />}
      {does === 'copy' && <p className={styles['soft']}>{t('Whoever opens the link needs this page themselves.')}</p>}
      {does === 'remove' && <p className={styles['soft']}>{t('The record goes to the trash. Only people whose role allows deleting see the button.')}</p>}
    </>
  );
}
const known = (options: readonly (readonly [string, string])[], now: string, missing: string) => (options.some(([one]) => one === now) ? options : [[now, missing] as const, ...options]);

function Started({ button, choices: { automations }, automationId, onChange }: Props & { automationId: string }) {
  const { base } = useBuilding();
  const all = (automations ?? []).map((one): [string, string] => [one.id, one.state === 'on' ? one.name : t('{name} (switched off)', { name: one.name })]);
  const chosen = automations?.find(({ id }) => id === automationId);
  return (
    <>
      <Setting label={t('Starts')}><Select<string> label={t('Starts')} value={automationId} disabled={!automations} options={known(all, automationId, t('An automation that can\'t be chosen here'))}
        onChange={(one) => { onChange({ ...button, automationId: one as Id<'automation'> }); }} /></Setting>
      {chosen && <p className={styles['soft']}>{chosen.state !== 'on' && t('It is switched off. Say there what it does, then publish it and switch it on.')} <a
        href={pathOf(basePlace(base.id, { part: 'automations', automationId: chosen.id }))}>{t('Open the automation')}</a></p>}
    </>
  );
}
/** One that begins with a click here. What it does is said where automations are built. */
function NewAutomation({ button, table, choices: { reload }, onChange, onMade }: Props & { onMade: () => void }) {
  const { base } = useBuilding();
  const { busy, submit, error } = useSubmit(async () => {
    const { id } = await call('createAutomation', { params: { baseId: base.id }, body: { name: button.label.trim() || t('Button'), draft: { trigger: { type: 'buttonClicked', tableId: table.id }, steps: [] } } });
    onChange((now) => ({ ...kept(now), automationId: id }));
    reload();
    onMade();
  });
  return (
    <>
      <p className={styles['soft']}>{t('No automation begins with "When a button is clicked" in {table} yet.', { table: table.name })}</p>
      <div><Button icon="plus" busy={busy} onClick={submit}>{t('Make one for this button')}</Button></div>
      <FormError>{error}</FormError>
    </>
  );
}
function Address({ button, index, table, address, onChange }: Props & { address: NonNullable<PageButton['address']> }) {
  const { state } = useBuilding();
  const found = state.view.problems.find(({ path }) => path[0] === 'buttons' && path[1] === index && path[2] === 'address');
  const at = found?.path.at(-1);
  return (
    <>
      <FormulaEditor formula={address.formula} fields={table.fields} example={'"https://example.com/?q=" & ENCODE_URL_COMPONENT({Name})'} takesFocus={false}
        wrong={found && address.formula.trim() ? { message: found.message, at: typeof at === 'number' ? at : null } : null}
        onChange={(formula) => { onChange({ ...button, address: { ...address, formula } }, `address ${button.id}` /* no text */); }} />
      <p className={styles['soft']}>{t('The formula gives each record its own address. It has to begin with https://, http://, mailto: or tel:. Where it gives nothing, the button is grey.')}</p>
      <FormulaZone value={address.timeZone} onChange={(timeZone) => { onChange({ ...button, address: { ...address, timeZone } }); }} />
    </>
  );
}
