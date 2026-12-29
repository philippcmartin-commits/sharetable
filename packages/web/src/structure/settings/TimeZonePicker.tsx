import { t } from '@toastable/shared';
import { ChoiceList } from '../../parts/ChoiceList.tsx';

const zones = (): string[] => Intl.supportedValuesOf('timeZone');
const nameOf = (zone: string): string => zone.replaceAll('_', ' ');
/** A time zone by its place. `ofBase`: offers the zone of the base as well, which is then null. */
interface Props { label?: string; value: string | null; ofBase?: string; /** What null stands for, if not for the zone of the base. */ none?: string; onChange: (zone: string | null) => void }
export function TimeZonePicker({ label = t('Time zone'), value, ofBase, none, onChange }: Props) {
  const all = [...new Set([...(value === null ? [] : [value]), 'UTC', ...zones()])].map((id) => ({ id, name: nameOf(id) }));
  const first = none ?? (ofBase === undefined ? null : t('As the base: {zone}', { zone: nameOf(ofBase) }));
  return (
    <ChoiceList label={label} many={false} chosen={[value ?? '']} choices={first === null ? all : [{ id: '', name: first }, ...all]}
      onChange={([id]) => { if (id !== undefined) onChange(id === '' ? null : id); }} />
  );
}
