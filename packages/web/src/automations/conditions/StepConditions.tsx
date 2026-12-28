import { useMemo } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, StepCondition, StepConditionGroup } from '@sharetable/shared';
import { ConditionLine } from '../../filter/ConditionLine.tsx';
import { newCondition, operatorsOf } from '../../filter/conditions.ts';
import { GroupEditor } from '../../filter/GroupEditor.tsx';
import { OneValue } from '../values/OneValue.tsx';
import type { Scope } from '../values/scope.ts';
import { valuesFrom } from './fromStep.tsx';
import { standInFor } from './standIn.ts';

const EMPTY: StepConditionGroup = { match: 'all', items: [] };
/** Conditions of a branch. They look like a filter, but any value can stand on the left side. */
export function StepConditions({ base, scope, group, onChange }: { base: BaseDescription; scope: Scope; group: StepConditionGroup | null | undefined; onChange: (group: StepConditionGroup) => void }) {
  const others = useMemo(() => valuesFrom(scope), [scope]);
  const make = (): StepCondition => ({ left: null as unknown as StepCondition['left'], operator: 'is' });
  return (
    <GroupEditor<StepCondition> group={group ?? EMPTY} onChange={onChange} kind={{
      make, problem: null, none: t('No conditions yet. Add one, or this case never happens.'),
      draw: ({ left, operator, value }, { path, message, onChange: put, onRemove }) => {
        const field = standInFor(left, scope);
        const pick = <OneValue label={t('What is compared')} scope={scope} target={{ takes: 'any' }} value={left} onChange={(next) => {
          const after = standInFor(next, scope);
          // The question stays if it means something for the new value as well.
          const stays = after.type === field.type && JSON.stringify(after.options) === JSON.stringify(field.options) && operatorsOf(after, base).includes(operator);
          const { operator: first, value: begin } = newCondition(after, base);
          put({ left: next as StepCondition['left'], ...(stays ? { operator, ...(value === undefined ? {} : { value }) } : { operator: first, ...(begin === undefined ? {} : { value: begin }) }) });
        }} />;
        return (
          <ConditionLine base={base} field={field} left={pick} name={t('this value')} operator={operator} value={value as never} mayUseMe={false} others={others} path={path} message={message}
            onChange={(rest) => { put({ left, ...rest }); }} onRemove={onRemove} />
        );
      },
    }} />
  );
}
