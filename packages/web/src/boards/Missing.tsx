import { t } from '@sharetable/shared';
import { Empty } from '../parts/Loading.tsx';
import { maySave } from '../table/ViewDraft.ts';
import { DatesPanel, StackPanel } from '../view/settings/BoardPanels.tsx';
import type { Lack } from './fits.ts';
import type { BoardProps } from './useBoard.ts';

const NEEDS = {
  missing: {
    stack: t('This view needs the field that makes the stacks. It was deleted, or you can\'t see it.'), start: t('This view needs the field with the start. It was deleted, or you can\'t see it.'),
    end: t('This view needs the field with the end. It was deleted, or you can\'t see it.'),
  },
  kind: {
    stack: t('This view needs the field that makes the stacks, and the chosen one is of another kind.'), start: t('This view needs the field with the start, and the chosen one is of another kind.'),
    end: t('This view needs the field with the end, and the chosen one is of another kind.'),
  },
} as const;
/** In place of a view that lacks a field: which one, and the setting to choose another. */
export function Missing({ lack: { part, why }, base, table, view, open, config }: BoardProps & { lack: Lack }) {
  const change = (changes: object): void => { open.draft.change(changes); };
  const can = maySave(table, view);
  return (
    <Empty title={why === 'missing' ? t('A field is missing') : t('A field doesn\'t fit')}>
      <p>{NEEDS[why === 'missing' ? 'missing' : 'kind'][part]} {can ? t('Choose another one.') : t('Whoever manages the table can choose another one.')}</p>
      {can && config.type === 'kanban' && <StackPanel table={table} config={config} onChange={change} />}
      {can && (config.type === 'calendar' || config.type === 'timeline') && <DatesPanel base={base} table={table} config={config} onChange={change} />}
    </Empty>
  );
}
