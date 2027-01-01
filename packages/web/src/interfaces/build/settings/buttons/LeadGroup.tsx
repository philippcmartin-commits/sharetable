import { safeAddress, t } from '@toastable/shared';
import type { DashboardItem, Id } from '@toastable/shared';
import { HUES } from '../../../../look/hues.ts';
import { ChoiceList } from '../../../../parts/ChoiceList.tsx';
import { Select } from '../../../../parts/Select.tsx';
import { TextField } from '../../../../parts/TextField.tsx';
import { Setting } from '../../../../structure/settings/Setting.tsx';
import { useBuilding, useChange } from '../../building.ts';
import { Group } from '../Group.tsx';

/** What a button on a dashboard opens. There is no record here, so it can't do anything with one. */
export function LeadGroup({ item: { pageId, address, color = 'green' } }: { item: Extract<DashboardItem, { kind: 'button' }> }) {
  const change = useChange();
  const { pages, pageId: here } = useBuilding();
  const fitting = pages.filter(({ id, type }) => id !== here && type !== 'record').map(({ id, name }): [string, string] => [id, name]);
  if (pageId && !fitting.some(([id]) => id === pageId)) fitting.unshift([pageId, t('A page that doesn\'t fit')]);
  const isWrong = pageId === null && address !== '' && safeAddress(address) === null;
  return (
    <Group id="buttons" title={t('Button')}>
      <Setting label={t('Opens')}><Select<string> label={t('Opens')} value={pageId ?? ''} options={[['', t('an address')], ...fitting]}
        onChange={(id) => { change(id === '' ? { pageId: null } : { pageId: id as Id<'page'>, address: '' }, t('the change of a button')); }} /></Setting>
      {pageId === null && <TextField label={t('Address')} value={address} placeholder="https://" /* no text */ maxLength={2000} autoComplete="off" spellCheck={false}
        error={isWrong ? t('It has to begin with https://, http://, mailto: or tel:.') : null}
        onChange={(next) => { change({ address: next.trim() }, t('the change of a button'), 'button address' /* no text */); }} />}
      <Setting label={t('Colour')} plain>
        <ChoiceList label={t('Colour')} many={false} chosen={[color]} choices={HUES.map(([id, name]) => ({ id, name, hue: id }))} onChange={([next]) => { if (next) change({ color: next }, t('the change of a button')); }} />
      </Setting>
    </Group>
  );
}
