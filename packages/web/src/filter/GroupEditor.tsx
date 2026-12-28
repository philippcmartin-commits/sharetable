import type { ReactNode } from 'react';
import { isGroup, MAX_FILTER_DEPTH, t } from '@sharetable/shared';
import type { Group } from '@sharetable/shared';
import { Button, IconButton } from '../parts/Button.tsx';
import { Select } from '../parts/Select.tsx';
import type { Problem } from './conditions.ts';
import styles from './FilterEditor.module.css';

/** What a condition gets from the group around it. `message`: what is missing in it, if somebody has asked. */
export interface AroundCondition<Leaf> { path: string; message: string | null; onChange: (leaf: Leaf) => void; onRemove: () => void }
/** What the groups don't know about their conditions. The left side can be a field or anything else. */
interface ConditionKind<Leaf> {
  /** null: there is nothing to ask for. */ make: () => Leaf | null; draw: (leaf: Leaf, around: AroundCondition<Leaf>) => ReactNode;
  /** What it means that there are no conditions. */ none: string; problem: Problem | null;
}
/** Conditions with "and" and "or", nested. `path`: where the group stands, with a dot at the end. */
export function GroupEditor<Leaf extends object>({ kind, group, depth = 1, path = '', onChange, onRemove = null }: {
  kind: ConditionKind<Leaf>; group: Group<Leaf>; depth?: number; path?: string; onChange: (group: Group<Leaf>) => void; onRemove?: (() => void) | null;
}) {
  const { make, draw, none, problem } = kind;
  const own = depth > 1 ? path.slice(0, -1) : null;
  const isPossible = make() !== null;
  const put = (index: number, item: Group<Leaf>['items'][number] | null): void => { onChange({ ...group, items: item ? group.items.with(index, item) : group.items.toSpliced(index, 1) }); };
  const add = (wrap: (leaf: Leaf) => Group<Leaf>['items'][number]): void => { const leaf = make(); if (leaf) onChange({ ...group, items: [...group.items, wrap(leaf)] }); };
  return (
    <div role="group" aria-label={depth === 1 ? t('Filter') : t('Group of conditions')} className={styles[depth === 1 ? 'top' : 'group']}>
      {group.items.length === 0 && <p className={styles['none']}>{none}</p>}
      {group.items.map((item, index) => (
        // The place in the list is what identifies a condition: two can be the same.
        <div key={index} className={styles['row']}>
          <div className={styles['match']}>
            {index === 0 ? <span>{t('Where|condition')}</span> : index === 1
              ? <Select label={t('How the conditions belong together')} value={group.match} options={[['all', t('and')], ['any', t('or')]]} onChange={(match) => { onChange({ ...group, match }); }} />
              : <span>{group.match === 'all' ? t('and') : t('or')}</span>}
          </div>
          {isGroup(item)
            ? <GroupEditor kind={kind} group={item} depth={depth + 1} path={`${path}${index}.`} onChange={(next) => { put(index, next); }} onRemove={() => { put(index, null); }} />
            : draw(item, { path: `${path}${index}`, message: problem?.path === `${path}${index}` ? problem.message : null, onChange: (next) => { put(index, next); }, onRemove: () => { put(index, null); } })}
        </div>
      ))}
      <div className={styles['adds']} data-value={own ?? undefined}>
        <Button look="quiet" icon="plus" disabled={!isPossible} onClick={() => { add((leaf) => leaf); }}>{t('Condition')}</Button>
        {depth < MAX_FILTER_DEPTH && <Button look="quiet" icon="plus" disabled={!isPossible} onClick={() => { add((leaf) => ({ match: group.match === 'all' ? 'any' : 'all', items: [leaf] })); }}>{t('Group')}</Button>}
        {onRemove && <IconButton icon="trash" label={t('Remove this group')} onClick={onRemove} />}
      </div>
      {own !== null && problem?.path === own && <p role="alert" className={styles['problem']}>{problem.message}</p>}
    </div>
  );
}
