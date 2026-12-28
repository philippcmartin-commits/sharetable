import styles from './Select.module.css';

/** One of a few fixed values. `label` is only read out: what stands beside it says it for those who see. */
export const Select = <T extends string>({ label, value, options, onChange, disabled = false }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; disabled?: boolean }) => (
  <select aria-label={label} className={styles['select']} value={value} disabled={disabled} onChange={(event) => { onChange(event.target.value as T); }}>
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select>
);
