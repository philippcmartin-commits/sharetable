import { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t, tCount } from '@toastable/shared';
import type { BaseDescription, Id, TableDescription, ViewDescription } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { say } from '../parts/Toasts.tsx';
import { Refused } from '../table/Changes.ts';
import type { Entry } from '../table/steps.ts';
import { saidOfCopies } from '../table/duplicating.ts';
import { defaultsFor } from '../table/viewConfig.ts';
import type { ListConfig } from '../table/viewConfig.ts';
import type { OpenTable } from '../view/useOpenTable.ts';

export interface BoardProps<C extends ListConfig = ListConfig> {
  base: BaseDescription; table: TableDescription; view: ViewDescription; open: OpenTable; config: C; search: string; onOpen: (recordId: Id<'record'>) => void;
}
export interface BoardActions {
  /** false: it failed, and the person has been told why or is asked what to do. */ attempt(work: () => Promise<unknown>): Promise<boolean>;
  /** Makes a record with these values and opens it. */ add(values: readonly { fieldId: Id<'field'>; value: unknown }[]): Promise<void>;
  duplicate(id: string): Promise<void>; remove(id: string): Promise<void>;
  /** For screen readers: what a key has done. */ announce(text: string): void;
  /** Undo and redo, as in the grid. `after`: the list is up to date again. */ onKeyDown(event: KeyboardEvent, after?: () => void): void;
}
/** What all boards can do with records. `news` belongs into an element with the role "status". */
export function useBoard(props: BoardProps): { actions: BoardActions; news: string } {
  const [news, setNews] = useState('');
  const latest = useRef(props);
  latest.current = props;
  const actions = useMemo((): BoardActions => {
    const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
      try { return await work() !== false; } catch (error) {
        const field = error instanceof Refused ? latest.current.table.fields.find(({ id }) => id === error.fieldId) : undefined;
        say(field ? t('{where}: {message}', { where: field.name, message: messageOf(error) }) : messageOf(error), { bad: true });
        return false;
      }
    };
    const step = (direction: 'undo' | 'redo', after?: () => void, only?: Entry): void => {
      void attempt(async () => {
        const { data, changes } = latest.current.open;
        const label = await (direction === 'undo' ? changes.undo(only) : changes.redo());
        await data.reopen();
        after?.();
        if (label === null) say(direction === 'undo' ? t('Nothing to undo') : t('Nothing to redo'));
        else say(direction === 'undo' ? t('Undone: {what}', { what: label }) : t('Done again: {what}', { what: label }));
      });
    };
    return {
      attempt,
      async add(values) {
        await attempt(async () => {
          const { table, config, open: { data, changes }, onOpen } = latest.current;
          const [created] = await changes.create([defaultsFor(table, config, values)]);
          if (!created) { say(t('The record was created, but the filter of this view hides it.')); return; }
          data.fresh.made(created.id, 'open');
          await data.reopen(created.id as Id<'record'>);
          if (data.placeOf(created.id) === null) say(t('The record was created, but the filter of this view hides it.'));
          onOpen(created.id as Id<'record'>);
        });
      },
      async duplicate(id) {
        await attempt(async () => {
          const { table, open: { data, changes } } = latest.current;
          const { records: [copy], leftOut } = await changes.duplicate([id]);
          const entry = changes.state.get().undo.at(-1);
          await data.reopen(copy?.id as Id<'record'> | undefined);
          say(saidOfCopies(table, 1, leftOut), { action: { label: t('Undo'), run: () => { step('undo', undefined, entry); } } });
        });
      },
      async remove(id) {
        await attempt(async () => {
          const { data, changes } = latest.current.open;
          if (!await changes.remove([id])) return;
          await data.reopen();
          if (!changes.canBringBack) { say(tCount(1, '{count} record deleted', '{count} records deleted')); return; }
          // Only this, and not what was done after it.
          const entry = changes.state.get().undo.at(-1);
          say(tCount(1, '{count} record moved to the trash', '{count} records moved to the trash'), { action: { label: t('Undo'), run: () => { step('undo', undefined, entry); } } });
        });
      },
      // The same text twice would only be read once.
      announce(text) { setNews((before) => (before === text ? `${text}\u00a0` : text)); },
      onKeyDown(event, after) {
        const key = event.key.toLowerCase();
        if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y') || (event.target as Element).closest('input, textarea')) return;
        event.preventDefault();
        step(key === 'y' || event.shiftKey ? 'redo' : 'undo', after);
      },
    };
  }, []);
  return { actions, news };
}
