import { t } from '@sharetable/shared';
import type { Change, Id } from '@sharetable/shared';
import type { AppSide } from '@sharetable/extension-kit/host';
import { messageOf } from '../../api/ApiError.ts';
import { changesOf } from '../../table/openChanges.ts';
import { wireFiles } from './files/wireFiles.ts';
import type { FileShown } from './files/wireFiles.ts';
import type { AllHeld, Held } from './held.ts';
import { OpenLists } from './OpenLists.ts';
import { needChoices, needWithin } from './within.ts';
import { NotHere, wordsFor } from './words.ts';

interface Wanted {
  /** The name of the extension, for the list of what can be undone. */ name: string;
  /** What it gets now. Asked before every step, because rights can go while it runs. */ held: () => AllHeld;
  onOpen: (table: string, recordId: Id<'record'>) => void; onFile: (shown: FileShown) => void;
  /** What really went wrong, for the person who writes the extension. The extension itself hears less. */ onRefused?: (text: string) => void;
  /** It has changed records of this table. */ onChanged?: (table: string) => void;
}
type Wiring = Pick<AppSide, 'watch' | 'create' | 'update' | 'remove' | 'open' | 'openFile' | 'picture'> & { /** The place has other conditions or rights now. */ renew: () => void; close: () => void };
/** So often rights may change while one change is looked at. */
const MOST_TURNS = 5;

/**
 * What a frame can cause, through the same functions as the rest of the app: undo, live updates and the door of a page come with them. The server can't tell such
 * a request from one of the app. On a page it holds both to the page. In a base this file and `within.ts` are all that holds an extension to its place.
 */
export function wire({ name, held, onOpen, onFile, onRefused, onChanged }: Wanted): Wiring {
  const lists = new OpenLists();
  const heldFor = (table: string): Held => {
    const all = held();
    const found = Object.hasOwn(all, table) ? all[table] : undefined;
    if (!found) throw new NotHere(t('There is no such table here'));
    return found;
  };
  const check = (table: string, change: Change, written: readonly { fields: Readonly<Record<string, unknown>> }[] = []): Held => {
    const found = heldFor(table);
    if (!found.may.includes(change)) throw new NotHere(t('This can not be done here'));
    for (const { fields } of written) if (Object.keys(fields).some((id) => !found.editable.has(id))) throw new NotHere(t('A field can not be changed here'));
    return found;
  };
  /** `prepare` can take a while, and meanwhile somebody can take a right away. So it is looked at again. */
  const change = async <T>(look: () => Held, prepare: (held: Held) => Promise<void>, work: (held: Held) => Promise<T>): Promise<T> => {
    let now: Held | null = null;
    try {
      for (let turn = 0; ; turn += 1) {
        now = look();
        await prepare(now);
        if (look() === now) break;
        if (turn >= MOST_TURNS) throw new NotHere(t('This can not be done now'));
      }
      return await work(now);
    } catch (error) {
      if (!(error instanceof NotHere)) onRefused?.(messageOf(error));
      throw wordsFor(error, now ?? { fields: {} });
    }
  };
  const { close: closeFiles, ...files } = wireFiles({ heldFor, step: change, onFile, onRefused });
  return {
    ...files,
    watch: (table, query, news) => lists.watch(table, Object.hasOwn(held(), table) ? held()[table] : undefined, query, news),
    create: (table, records) => change(() => check(table, 'create', records.map((fields) => ({ fields }))),
      (now) => needChoices(now, records.map((fields) => ({ id: null, fields })), () => undefined),
      async (now) => {
        const made = await changesOf(placeOf(now)).create(records, { label: t('New record by {name}', { name }) });
        lists.again(now);
        onChanged?.(table);
        return made.map(({ id }) => id);
      }),
    update: (table, records) => change(() => check(table, 'update', records),
      async (now) => { await needWithin(now, records.map(({ id }) => id)); await needChoices(now, records, (id) => lists.confirmed(id)); },
      async (now) => { await changesOf(placeOf(now)).edit(records, { label: t('Change by {name}', { name }) }); onChanged?.(table); }),
    remove: (table, ids) => change(() => check(table, 'delete'), (now) => needWithin(now, ids), async (now) => {
      if (!await changesOf(placeOf(now)).remove(ids, t('Deleted by {name}', { name }))) throw new NotHere(t('The person did not want to delete this'));
      lists.again(now);
      onChanged?.(table);
    }),
    open(table, record) {
      change(() => heldFor(table), (now) => needWithin(now, [record]), async () => { onOpen(table, record as Id<'record'>); }).catch((error: unknown) => { onRefused?.(messageOf(error)); });
    },
    renew() { lists.renew(held()); },
    close() { lists.close(); closeFiles(); },
  };
}
const placeOf = ({ base, table }: Held): { baseId: string; tableId: string } => ({ baseId: base.id, tableId: table.id });
