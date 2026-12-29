import { useEffect, useState } from 'react';
import { t } from '@toastable/shared';
import { messageOf } from '../../api/ApiError.ts';
import type { Choice } from '../../parts/ChoiceList.tsx';
import { homeOf } from '../../state/homes.ts';
import { itemsOf } from '../look.ts';
import type { CellEditorProps } from '../types.ts';
import { idsIn } from './ChoiceEditor.tsx';
import { whyNoLinked } from '../mayAdd.ts';
import { isTooShort, linkChoices } from './linkChoices.ts';
import { ListEditor } from './ListEditor.tsx';

const NONE = { choices: [], more: false, mayAdd: false };
/** Records of the linked table, found by what is typed. */
export function LinkEditor(props: CellEditorProps) {
  const { field, value, start, onSave } = props;
  const [search, setSearch] = useState(start ?? '');
  const [found, setFound] = useState<{ choices: Choice[]; more: boolean; mayAdd: boolean; /** What was looked for. */ search: string; /** Why there is no answer. */ failed?: string } | null>(null);
  const home = homeOf(field);
  useEffect(() => {
    let isOpen = true;
    const show = (next: typeof NONE | Awaited<ReturnType<typeof linkChoices>>, failed?: string): void => { if (isOpen) setFound({ ...next, search, ...(failed === undefined ? {} : { failed }) }); };
    if (!home) { show(NONE); return undefined; }
    const timer = setTimeout(() => { linkChoices(home, field, search.trim()).then(show, (error: unknown) => { show(NONE, messageOf(error)); }); }, search ? 200 : 0);
    return () => { isOpen = false; clearTimeout(timer); };
  }, [home, field, search]);
  const now = itemsOf(value).flatMap((one) => (typeof one === 'object' && 'name' in one ? [{ id: one.id, name: one.name || t('Unnamed record') }] : []));
  const all = found?.choices ?? [];
  const choices = search ? all : [...now, ...all.filter(({ id }) => !now.some((one) => one.id === id))];
  // Where one record fits, choosing another one replaces it. The cell is a list all the same.
  const many = !(field.type === 'link' && field.options.single);
  const whyNoNew = home && search.trim() ? whyNoLinked(home, field) : undefined;
  const note = home && isTooShort(home, search) ? t('Type at least two letters to search.') : found?.failed ?? (found?.more ? t('There are more. Type a part of the name.') : whyNoNew);
  const save: typeof onSave = (next, after) => { onSave(many || next === null ? next : [next], after); };
  return <ListEditor {...props} many={many} onSave={save} chosen={idsIn(value)} choices={choices} isLoading={found?.search !== search} note={note} onSearch={setSearch}
    asObjects onNew={found?.mayAdd ? () => ({}) : undefined} />;
}
