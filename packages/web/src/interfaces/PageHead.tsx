import type { ReactNode } from 'react';
import { RichText } from '../parts/RichText.tsx';
import styles from './PageHead.module.css';

/** The name of the page, what can be done with all of it (`children`), and what whoever made it says about it. */
export function PageHead({ name, description, children, isTitle = true }: { name: string; description: string; children?: ReactNode; /** false: what is below has a title of its own. */ isTitle?: boolean }) {
  return (
    <header className={styles['head']}>
      <div className={styles['bar']}>{isTitle ? <h1>{name}</h1> : <p>{name}</p>}{children}</div>
      {description.trim() !== '' && <div className={styles['about']}><RichText text={description} /></div>}
    </header>
  );
}
