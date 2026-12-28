import type { ChartGroup } from '@sharetable/shared';
import { names } from '../../../look/names.ts';
import type { Groups } from './data/groups.ts';
import { valueText } from './data/measure.ts';
import type { Measure } from './data/measure.ts';
import styles from './ValueTable.module.css';

/** The numbers of a chart as a table. While the chart is shown it is there for screen readers only, and then nothing in it can get the focus. */
export function ValueTable({ groups: { rows, aside, series }, measure, label, groupName, isSeen, openerOf }: {
  groups: Groups; measure: Measure; label: string; groupName: string; isSeen: boolean; openerOf: (group: ChartGroup, isMade: boolean) => (() => void) | null;
}) {
  return (
    <div className={isSeen ? styles['table'] : 'unseen'} {...(isSeen ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}>
      <table>
        <caption className="unseen">{label}</caption>
        <thead><tr><th scope="col">{groupName}</th>{series.map(({ name }, index) => <th key={index} scope="col" className={styles['amount']}>{name}</th>)}</tr></thead>
        <tbody>
          {[...rows, ...aside].map(({ group, name, isMade, values }, index) => {
            const open = isSeen ? openerOf(group, isMade) : null;
            return (
              <tr key={index}>
                <th scope="row">{open ? <button type="button" onClick={open}>{name}</button> : name}</th>
                {values.map((value, line) => <td key={line} className={names(styles['amount'], value === null && styles['nothing'])}>{valueText(value, measure)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
