import { t } from '@sharetable/shared';
import type { AutomationSummary, BaseDescription, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { HUES } from '../../look/hues.ts';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import type { OptionsOf } from '../field/fieldDraft.ts';
import { may } from '../rights.ts';
import { Setting } from './Setting.tsx';

interface Props { base: BaseDescription; tableId: Id<'table'>; options: OptionsOf<'button'>; onChange: (options: OptionsOf<'button'>) => void }
/** Text, colour, and what a click starts. Who may not build automations can't see which one it is, and leaves it as it is. */
export const ButtonSettings = ({ base, tableId, options, onChange }: Props) => (
  <>
    <TextField label={t('Text on the button')} value={options.label} maxLength={60} autoComplete="off" onChange={(label) => { onChange({ ...options, label }); }} />
    <Setting label={t('Colour')} plain>
      <ChoiceList label={t('Colour')} many={false} chosen={[options.color]} choices={HUES.map(([id, name]) => ({ id, name, hue: id }))}
        onChange={([color]) => { if (color) onChange({ ...options, color }); }} />
    </Setting>
    {may(base, 'automation.edit') ? <Started base={base} tableId={tableId} options={options} onChange={onChange} />
      : <p>{options.automationId ? t('It starts an automation. Only people who build automations can choose another one.') : t('It does nothing yet. Somebody who builds automations has to choose what it starts.')}</p>}
  </>
);
function Started({ base, tableId, options, onChange }: Props) {
  const { data, state } = useLoad(`${base.id} ${tableId}`, () => waitingFor(base.id, tableId));
  if (state === 'failed') return <p role="alert">{t('The automations could not be loaded. The button keeps what it starts.')}</p>;
  if (!data) return <p>{t('Loading the automations…')}</p>;
  const known = options.automationId === null || data.some(({ id }) => id === options.automationId);
  const choices: [string, string][] = [['', t('Nothing')], ...data.map(({ id, name, state: now }): [string, string] => [id, now === 'on' ? name : t('{name} (switched off)', { name })])];
  if (!known) choices.push([options.automationId ?? '', t('An automation that doesn\'t wait for this button')]);
  return (
    <Setting label={t('Starts')} hint={data.length > 0 ? undefined : t('No automation waits for a button of this table yet. Make one that begins with "When a button is clicked", then choose it here.')}>
      <Select<string> label={t('Starts')} value={options.automationId ?? ''} options={choices} onChange={(id) => { onChange({ ...options, automationId: id === '' ? null : id as Id<'automation'> }); }} />
    </Setting>
  );
}
/** Those that a click in this table can start. */
async function waitingFor(baseId: Id<'base'>, tableId: Id<'table'>): Promise<AutomationSummary[]> {
  const { automations } = await call('listAutomations', { params: { baseId } });
  return automations.filter(({ trigger, tables }) => trigger === 'buttonClicked' && tables.includes(tableId));
}
