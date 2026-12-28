import { spoken, t, tCount } from '@sharetable/shared';
import type { ColumnChange } from '@sharetable/shared';

/** What is different in a column of the file once it is in the table. */
export interface Changed extends ColumnChange { column: number }
const LONGEST = 60;
const short = (text: string): string => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text);

/** Values that came in, but not quite as they stand in the file. */
export function ChangedList({ changed, columnNames, className }: { changed: readonly Changed[]; columnNames: readonly string[]; className: string | undefined }) {
  if (changed.length === 0) return null;
  return (
    <>
      <p>{t('Some values are not quite as they are in the file:')}</p>
      <ul className={className} aria-label={t('Values that are different')}>
        {changed.map(({ column, why, count, examples: [first] }) => (
          <li key={`${column} ${why}`}>
            {tCount(count, '{column}: {count} value. {why}.', '{column}: {count} values. {why}.', { column: columnNames[column] ?? t('Column {number}', { number: column + 1 }), why: spoken(why) })}
            {first && ` ${t('The first is “{value}”.', { value: short(first.value) })}`}
          </li>
        ))}
      </ul>
    </>
  );
}
