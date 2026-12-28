import { t } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import { useScope, useStepChange } from '../editing.ts';
import { OneValue } from '../values/OneValue.tsx';
import { shapeOf } from '../values/scope.ts';
import { UNKNOWN, itemOf, partsOf } from '../values/shapes.ts';
import styles from './Settings.module.css';

type Sort = Extract<DraftStep, { type: 'sortList' }>;
type By = NonNullable<Sort['by']>[number];
const SEPARATOR = '/';
export function SortForm({ step }: { step: Sort }) {
  const scope = useScope(step.id);
  const change = useStepChange(step);
  const by = step.by ?? [];
  const parts = step.list ? partsOf(itemOf(shapeOf(step.list, scope) ?? UNKNOWN), scope.base) : [];
  const options = parts.map(({ path, name }) => [path.join(SEPARATOR), name] as const);
  const put = (index: number, next: By | null): void => { change({ by: next ? by.with(index, next) : by.toSpliced(index, 1) }, 'by'); };
  return (
    <>
      <Setting plain label={t('Which list')}><OneValue label={t('Which list')} scope={scope} target={{ takes: 'list' }} value={step.list} onChange={(list) => { change({ list }, 'list'); }} /></Setting>
      {step.list && (
        <section className={styles['section']} aria-label={t('Order')}>
          <h3>{t('Order')}</h3>
          {parts.length === 0 && <p className={styles['note']}>{t('Only a list of records, people or files can be sorted.')}</p>}
          {by.map((one, index) => {
            const now = one.path.join(SEPARATOR);
            const isKnown = options.some(([id]) => id === now);
            return (
              <div key={index} className={styles['line']}>
                <Select<string> label={index === 0 ? t('Sort by') : t('Then by')} value={now} options={isKnown ? options : [[now, t('A field that is gone')], ...options]}
                  onChange={(path) => { put(index, { ...one, path: path.split(SEPARATOR) }); }} />
                <Select label={t('Direction')} value={one.direction} options={[['asc', t('from first to last')], ['desc', t('from last to first')]]}
                  onChange={(direction) => { put(index, { ...one, direction }); }} />
                <IconButton icon="cross" label={t('Remove this order')} onClick={() => { put(index, null); }} />
              </div>
            );
          })}
          {parts[0] && by.length < 10 && <Button look="quiet" icon="plus"
            onClick={() => { const path = parts.find((part) => !by.some((one) => one.path.join(SEPARATOR) === part.path.join(SEPARATOR)))?.path;
            if (path) change({ by: [...by, { path, direction: 'asc' }] }, 'by'); }}>{by.length === 0 ? t('Sort by a field') : t('Another field')}</Button>}
        </section>
      )}
    </>
  );
}
