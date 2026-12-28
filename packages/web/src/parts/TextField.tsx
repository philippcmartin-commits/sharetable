import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import styles from './TextField.module.css';

/** What belongs to every input: name above, help below, and what is wrong with it. */
export function Labelled({ label, hint, error, children }: {
  label: string; hint?: ReactNode; error?: string | null | undefined; children: (ids: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles['field']}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': error || hint ? `${id}-more` : undefined, 'aria-invalid': error ? true : undefined })}
      {(error || hint) && <p id={`${id}-more`} className={error ? styles['error'] : styles['hint']}>{error || hint}</p>}
    </div>
  );
}
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'className' | 'value'> & {
  label: string; value: string; onChange: (value: string) => void; hint?: ReactNode; error?: string | null | undefined; ref?: Ref<HTMLInputElement>;
};
export const TextField = ({ label, hint, error, onChange, ...rest }: Props) => (
  <Labelled label={label} hint={hint} error={error}>
    {(ids) => <input {...rest} {...ids} className={styles['input']} onChange={(event) => { onChange(event.target.value); }} />}
  </Labelled>
);
