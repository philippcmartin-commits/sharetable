import { t } from '@sharetable/shared';
import type { BaseDescription, Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isPassing } from '../api/patiently.ts';
import { say } from '../parts/Toasts.tsx';
import { basePlace, goTo } from '../state/place.ts';
import { loadBase } from '../state/places.ts';

const [MOST_TRIES, AGAIN_MS] = [60, 5000];
/** A table was asked for and no answer came. The name is free in a base, so a table with it that wasn't there before was made by that request. */
export interface Asked { baseId: Id<'base'>; name: string; /** All tables of before. */ known: ReadonlySet<string> }

/** Looks whether the table is there after all, as soon as the server can be reached, and tells: nobody would know where an empty table comes from. */
export async function tellLeftBehind({ baseId, name, known }: Asked): Promise<void> {
  let base: BaseDescription | null = null;
  for (let tries = 0; !base && tries < MOST_TRIES; tries += 1) {
    if (tries > 0) await new Promise((resolve) => { setTimeout(resolve, AGAIN_MS); });
    try { base = await call('readBase', { params: { baseId } }); } catch (error) { if (!isPassing(error)) return; }
  }
  const table = base?.tables.find((one) => one.name === name && !known.has(one.id));
  if (!table) return;
  void loadBase();
  const action = { label: t('Open it|table'), run: () => { goTo(basePlace(baseId, { tableId: table.id })); } };
  say(t('The first try of the import made the table "{name}", without records. Delete it if you don\'t need it.', { name }), { bad: true, topic: 'left behind', action });
}
