import { t } from '@sharetable/shared';
import { ChoiceList } from '../../parts/ChoiceList.tsx';

const zones = (): string[] => Intl.supportedValuesOf('timeZone');
const nameOf = (zone: string): string => zone.replaceAll('_', ' ');
/** A time zone by its place. `ofBase`: offers the zone of the base as well, which is then null. */
export function TimeZonePicker({ value, ofBase, onChange }: { value: string | null; ofBase?: string; onChange: (zone: string | null) => void }) {
  const all = [...new Set([...(value === null ? [] : [value]), 'UTC', ...zones()])].map((id) => ({ id, name: nameOf(id) }));
  return (
    <ChoiceList label={t('Time zone')} many={false} chosen={[value ?? '']} choices={ofBase === undefined ? all : [{ id: '', name: t('That of the base ({zone})', { zone: nameOf(ofBase) }) }, ...all]}
      onChange={([id]) => { if (id !== undefined) onChange(id === '' ? null : id); }} />
  );
}
