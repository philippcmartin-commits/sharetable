import { nextOptionColor, t } from '@sharetable/shared';
import type { ReadCell } from '@sharetable/shared';
import { homeOf } from '../../state/homes.ts';
import { mayAddOption } from '../newItems.ts';
import type { CellEditorProps } from '../types.ts';
import { ListEditor } from './ListEditor.tsx';

export const idsIn = (value: ReadCell | undefined): string[] => (Array.isArray(value) ? value : [value]).flatMap((one) => (typeof one === 'object' && one !== null && 'id' in one ? [one.id] : []));
export function ChoiceEditor(props: CellEditorProps) {
  const { field, value } = props;
  if (field.type !== 'singleSelect' && field.type !== 'multiSelect') return null;
  const { options } = field.options;
  const home = homeOf(field);
  const mayAdd = home !== null && mayAddOption(home, field);
  return <ListEditor {...props} many={field.type === 'multiSelect'} chosen={idsIn(value)} choices={options.map(({ id, name, color }) => ({ id, name, hue: color }))}
    nothing={t('There is no such option. Ask somebody who may change this field to add it.')} onNew={mayAdd ? (count) => ({ hue: nextOptionColor(options.length + count) }) : undefined} />;
}
