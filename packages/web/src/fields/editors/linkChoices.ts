import { t } from '@toastable/shared';
import type { FieldDescription, TableDescription } from '@toastable/shared';
import { call } from '../../api/call.ts';
import { doorIn } from '../../api/door.ts';
import { isByLink } from '../../api/linkDoor.ts';
import type { Choice } from '../../parts/ChoiceList.tsx';
import type { Home } from '../../state/homes.ts';
import { textOf } from '../format.ts';
import { itemsOf, lookOf } from '../look.ts';
import { mayAddLinked } from '../mayAdd.ts';

const UNNAMED = t('Unnamed record');
/** As in a form by link: nobody gets a whole list of names. */
export const isTooShort = ({ base }: Home, search: string): boolean => isByLink(base.id) && search.trim().length < 2;
const linkedTable = ({ base }: Home, field: FieldDescription): TableDescription | undefined =>
  (field.type === 'link' ? base.tables.find(({ id }) => id === field.options.tableId) : undefined);

/** Records that can stand in this field, found by a part of their name. A page of an interface has its own list for it, because its readers needn't know the other table. */
export async function linkChoices(home: Home, field: FieldDescription, search: string): Promise<{ choices: Choice[]; more: boolean; mayAdd: boolean }> {
  const door = doorIn(home.base.id);
  if (door) {
    // The server doesn't search for less from somebody who only has a link.
    if (isTooShort(home, search)) return { choices: [], more: false, mayAdd: false };
    const { baseId, interfaceId, pageId, item, isDraft } = door;
    const answer = await call('searchPageChoices', { params: { baseId, interfaceId, pageId }, body: { fieldId: field.id, search, ...(item === null ? {} : { item }) }, query: isDraft ? { draft: '1' } : {} });
    return { ...answer, choices: answer.choices.map(({ id, name }) => ({ id, name: name || UNNAMED })) };
  }
  const table = linkedTable(home, field);
  if (!table) return { choices: [], more: false, mayAdd: false };
  const primary = table.fields.find(({ id }) => id === table.primaryFieldId);
  const nameOf = (cell: unknown): string => { const [first] = itemsOf(cell as never); return first === undefined || !primary ? UNNAMED : textOf(first, lookOf(primary, home.base)); };
  const { records } = await call('listRecords', { params: { baseId: home.base.id, tableId: table.id }, body: { size: 50, ...(search ? { search } : {}), fields: primary ? [primary.id] : [] } });
  return { choices: records.flatMap((record) => (record ? [{ id: record.id, name: nameOf(primary && record.fields[primary.id]) }] : [])), more: false, mayAdd: mayAddLinked(home, field) };
}
