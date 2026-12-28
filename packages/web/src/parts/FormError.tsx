import styles from './FormError.module.css';

/** What went wrong with the form as a whole. */
export const FormError = ({ children }: { children: string | null }) => (children ? <p role="alert" className={styles['error']}>{children}</p> : null);
