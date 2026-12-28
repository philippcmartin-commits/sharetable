import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import styles from './SearchBox.module.css';

/** Asks only after a short rest, so that the list isn't fetched for every letter. */
export function SearchBox({ label, search, onSearch }: { label: string; search: string; onSearch: (text: string) => void }) {
  const [text, setText] = useState(search);
  useEffect(() => { const timer = setTimeout(() => { onSearch(text.trim()); }, 250); return () => { clearTimeout(timer); }; }, [text, onSearch]);
  return <label className={styles['search']}><Icon name="search" /><span className="unseen">{label}</span><input type="search" value={text} placeholder={t('Search')} onChange={(event) => { setText(event.target.value); }} /></label>;
}
