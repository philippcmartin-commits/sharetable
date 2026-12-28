import { t } from '@sharetable/shared';
import type { FieldDescription } from '@sharetable/shared';
import { guess } from '../fields/guess.ts';
import { namesOfNew } from '../fields/newItems.ts';
import { say, tell } from '../parts/Toasts.tsx';
import { homeOf } from '../state/homes.ts';
import type { Changes } from './Changes.ts';
import { linkNew, saidOfNew } from './linkNew.ts';

/** One value that somebody entered: shown at once and undone under the name of the field. `ifRevision`: the record as it was when they began. */
export async function saveCell(changes: Changes, recordId: string, field: FieldDescription, value: unknown, ifRevision?: number): Promise<boolean> {
  const shown = guess(field, value);
  const names = namesOfNew(value);
  const home = names.length > 0 ? homeOf(field) : null;
  const isLink = field.type === 'link';
  const isSaved = await changes.edit([{ id: recordId, fields: { [field.id]: home && !isLink ? byName(value) : value }, ...(ifRevision === undefined ? {} : { ifRevision }) }], {
    label: field.name, ...(shown === undefined ? {} : { shown: () => ({ [field.id]: shown }) }), ...(home && isLink ? { send: linkNew(home, field) } : {}), ...(home && !isLink ? { convertText: true } : {}),
  });
  if (isSaved && home && isLink) {
    const entry = changes.state.get().undo.at(-1);
    say(saidOfNew(home, field, names), { topic: 'change', action: { label: t('Undo'), run: () => { tell(changes.undo(entry)); } } });
  }
  return isSaved;
}
/** Options that aren't there yet go by their name, the others by their ID. The server finds both. */
const byName = (value: unknown): unknown => (Array.isArray(value) ? value.map(byName) : typeof value === 'object' && value !== null && 'name' in value && !('id' in value) ? value.name : value);
