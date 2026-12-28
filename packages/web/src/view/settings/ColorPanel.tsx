import { t } from '@sharetable/shared';
import type { BaseDescription, Id, TableDescription } from '@sharetable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { Button, IconButton } from '../../parts/Button.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { HUES } from '../../look/hues.ts';
import type { ListConfig } from '../../table/viewConfig.ts';
import styles from './Settings.module.css';

type Color = ListConfig['color'];
/** The colour at the edge of a record: that of its choice in a field, or by conditions, where the first one that fits counts. */
export function ColorPanel({ base, table, color, onChange }: { base: BaseDescription; table: TableDescription; color: Color; onChange: (color: Color) => void }) {
  const selects = table.fields.filter(({ type }) => type === 'singleSelect');
  const [first] = selects;
  const rules = color?.by === 'conditions' ? color.rules : [];
  const setRules = (next: typeof rules): void => { onChange(next.length > 0 ? { by: 'conditions', rules: next } : null); };
  const by = color?.by ?? 'none';
  return (
    <div className={styles['order']}>
      <Select label={t('Colour by')} value={by} options={[['none', t('No colour')], ...(first ? [['option', t('By a choice')] as const] : []), ['conditions', t('By conditions')]]} onChange={(next) => {
        if (next === 'none') onChange(null);
        if (next === 'option' && first) onChange({ by: 'option', fieldId: first.id });
        if (next === 'conditions') onChange({ by: 'conditions', rules: [{ filter: { match: 'all', items: [] }, color: 'yellow' }] });
      }} />
      {color?.by === 'option' && <Select<Id<'field'>> label={t('Field')} value={color.fieldId} options={selects.map(({ id, name }) => [id, name])} onChange={(fieldId) => { onChange({ by: 'option', fieldId }); }} />}
      {rules.map((rule, index) => (
        <section key={index} className={styles['rule']} aria-label={t('Colour {number}', { number: index + 1 })}>
          <div className={styles['row']}>
            <ChoiceList label={t('Colour')} many={false} chosen={[rule.color]} choices={HUES.map(([id, name]) => ({ id, name, hue: id }))} onChange={([next = rule.color]) => { setRules(rules.with(index, { ...rule, color: next })); }} />
            <IconButton icon="trash" label={t('Remove colour {number}', { number: index + 1 })} onClick={() => { setRules(rules.toSpliced(index, 1)); }} />
          </div>
          <FilterEditor base={base} table={table} mayUseMe filter={rule.filter} onChange={(filter) => { setRules(rules.with(index, { ...rule, filter: filter ?? { match: 'all', items: [] } })); }} />
        </section>
      ))}
      {color?.by === 'conditions' && <Button look="quiet" icon="plus" disabled={rules.length >= 30} onClick={() => { setRules([...rules, { filter: { match: 'all', items: [] }, color: 'blue' }]); }}>{t('Another colour')}</Button>}
    </div>
  );
}
