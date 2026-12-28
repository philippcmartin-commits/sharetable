import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { Choice } from '../../parts/ChoiceList.tsx';
import { isBehindPage } from '../../api/door.ts';
import { homeOf } from '../../state/homes.ts';
import { peopleOf } from '../../state/people.ts';
import { itemsOf } from '../look.ts';
import type { CellEditorProps } from '../types.ts';
import { idsIn } from './ChoiceEditor.tsx';
import { ListEditor } from './ListEditor.tsx';

export function PeopleEditor(props: CellEditorProps) {
  const [people, setPeople] = useState<Choice[] | null>(null);
  const baseId = homeOf(props.field)?.base.id;
  useEffect(() => {
    let isOpen = true;
    if (baseId) peopleOf(baseId).then((all) => { if (isOpen) setPeople(all); }, () => { if (isOpen) setPeople([]); });
    return () => { isOpen = false; };
  }, [baseId]);
  // Someone who can't open the base any more stays in the cell until somebody takes them out.
  const now = itemsOf(props.value).flatMap((one) => (typeof one === 'object' && 'name' in one ? [{ id: one.id, name: one.name }] : []));
  const others = now.filter(({ id }) => !people?.some((one) => one.id === id));
  const note = people?.length === 0 && others.length === 0 && baseId && isBehindPage(baseId) ? t('There is nobody to choose on this page.') : undefined;
  return <ListEditor {...props} note={note} many={props.field.type === 'multiUser'} chosen={idsIn(props.value)} choices={[...others, ...(people ?? [])]} isLoading={people === null} asObjects />;
}
