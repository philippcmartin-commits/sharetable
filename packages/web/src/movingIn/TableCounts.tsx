import { useState } from 'react';
import { locale, t, tCount } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import styles from './MovingIn.module.css';

const FIRST = 50;
/** Tables of another program with their numbers. The names are text and nothing else. */
export function TableCounts({ tables, columns }: { tables: readonly { name: string; numbers: readonly number[] }[]; columns: readonly string[] }) {
  const [most, setMost] = useState(FIRST);
  if (tables.length === 0) return <p>{t('There is no table in it.')}</p>;
  const hidden = tables.length - most;
  return (
    <>
      <table className={styles['counts']}>
        <thead><tr><th scope="col">{t('Table')}</th>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{tables.slice(0, most).map(({ name, numbers }, at) => (
          <tr key={at}><th scope="row">{name || t('Without a name')}</th>{numbers.map((number, column) => <td key={column}>{number.toLocaleString(locale())}</td>)}</tr>
        ))}</tbody>
      </table>
      {hidden > 0 && <div><Button onClick={() => { setMost(tables.length); }}>{tCount(hidden, 'Show {count} more', 'Show {count} more')}</Button></div>}
    </>
  );
}
