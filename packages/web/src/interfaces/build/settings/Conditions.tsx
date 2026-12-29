import type { BaseDescription, FilterGroup, TableDescription } from '@toastable/shared';
import { FilterEditor } from '../../../filter/FilterEditor.tsx';
import styles from './Settings.module.css';
import { useFollowed } from './useFollowed.ts';

/** Conditions of a page. `none`: what it means that there are none. */
export function Conditions({ filter, mayUseMe = true, onChange, ...rest }: { base: BaseDescription; table: TableDescription; filter: FilterGroup | null; none: string; mayUseMe?: boolean;
  onChange: (filter: FilterGroup | null) => void }) {
  const { turn, tell } = useFollowed(filter, onChange);
  return <div className={styles['conditions']}><FilterEditor key={turn} {...rest} mayUseMe={mayUseMe} filter={filter} onChange={tell} /></div>;
}
