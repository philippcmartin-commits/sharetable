import { list, t, tCount } from '@sharetable/shared';
import type { ApiRecord, BaseDescription, TableDescription } from '@sharetable/shared';
import { useMemo, useRef } from 'react';
import { messageOf } from '../api/ApiError.ts';
import { copyKinds } from '../parts/copyText.ts';
import { say } from '../parts/Toasts.tsx';
import { Refused } from '../table/Changes.ts';
import type { Changes } from '../table/Changes.ts';
import { saidOfCopies } from '../table/duplicating.ts';
import type { Known, TableData } from '../table/TableData.ts';
import { COPIED_TYPE, MOST_CELLS, copyOf, pasted, plainText, planClear, planFill, planPaste } from './blockActions.ts';
import type { Planned, Sheet } from './blockActions.ts';
import type { Block, Spot } from './selection.ts';

interface BlockTools { data: TableData; changes: Changes; base: BaseDescription; table: TableDescription; sheet: Omit<Sheet, 'at'>; /** Shows a cell, for example one that was refused. */ onShow: (spot: Spot) => void }

/** Copy, paste, fill, clear and delete, for a block of any size. */
export function useBlock(tools: BlockTools) {
  const latest = useRef(tools);
  latest.current = tools;
  return useMemo(() => {
    /** Takes back what was just done, but nothing that was done after it. */
    const undoThis = () => {
      const { changes } = latest.current;
      const entry = changes.state.get().undo.at(-1);
      return { label: t('Undo'), run: () => { void run(async () => { const label = await changes.undo(entry); if (label !== null) say(t('Undone: {what}', { what: label }), { topic: 'change' }); }); } };
    };
    const run = async (work: () => Promise<unknown>): Promise<boolean> => {
      try { await work(); return true; } catch (error) {
        const { data, sheet, onShow, table } = latest.current;
        if (error instanceof Refused) {
          const place = error.recordId ? data.placeOf(error.recordId) : null;
          const column = sheet.columns.findIndex(({ field }) => field.id === error.fieldId);
          if (place !== null && column >= 0) onShow({ place, column });
          const field = table.fields.find(({ id }) => id === error.fieldId);
          const where = field && (place === null ? field.name : t('{field}, record {number}', { field: field.name, number: String(place + 1) }));
          const message = where ? t('{where}: {message}', { where, message: error.message }) : error.message;
          const saved = `${/[.!?]$/.test(message) ? '' : '.'} ${t('{saved} of {total} records were saved, the rest is as before.', { saved: error.saved, total: error.total })}`;
          say(error.total > 1 ? message + saved : message, { bad: true, ...(error.saved > 0 ? { action: undoThis() } : {}) });
        } else say(messageOf(error), { bad: true });
        return false;
      }
    };
    /** Loads the records of a block, and keeps them until the work is done. */
    const withBlock = (block: Block, work: (sheet: Sheet) => Promise<unknown>): Promise<boolean> => run(async () => {
      const { data, sheet } = latest.current;
      const places = sheet.lines.places(block.top, block.bottom);
      if (places.length * (block.right - block.left + 1) > MOST_CELLS) throw new Error(t('At most {count} cells at once. Choose a smaller block.', { count: MOST_CELLS }));
      const release = data.hold();
      try { await data.fetch(places); await work({ ...sheet, at: (place) => data.at(place) }); } finally { release(); }
    });
    const carryOut = async ({ edits, created, skipped, leftOut }: Planned, label: string, convertText: boolean): Promise<void> => {
      const { changes, data } = latest.current;
      const part = Symbol(label);
      await changes.edit(edits, { label, convertText, part });
      if (created.length > 0) { await changes.create(created, { label, convertText, part }); data.refresh(); }
      if (skipped.length > 0) {
        const fields = list([...skipped.slice(0, 5), ...(skipped.length > 5 ? [t('more|and more')] : [])]);
        say(latest.current.table.sync ? t('Left as they are, because their values are calculated, come from another base, or you may only read them: {fields}.', { fields })
          : t('Left as they are, because their values are calculated or you may only read them: {fields}.', { fields }));
      }
      if (leftOut > 0) {
        say(latest.current.sheet.mayCreate ? tCount(leftOut, '{count} row left out, because the record is gone.', '{count} rows left out, because the record is gone.')
          : tCount(leftOut, '{count} row left out, because there is no record to go into and you may not create any.', '{count} rows left out, because there is no record to go into and you may not create any.'), { bad: true });
      }
      const many = edits.length + created.length;
      if (many > 1) say(tCount(many, '{what}: {count} record', '{what}: {count} records', { what: label }), { action: undoThis(), topic: 'change' });
    };
    return {
      run,
      /** Within the event if everything is loaded, because only then the clipboard also takes the cells themselves. `isCut`: empties them afterwards, but only if they are on the clipboard. */
      copy(block: Block, clipboard: DataTransfer, isCut = false): Promise<boolean> {
        const { data, sheet } = latest.current;
        const places = sheet.lines.places(block.top, block.bottom);
        const records = places.map((place) => data.at(place));
        const isLoaded = records.every((record) => record !== undefined);
        if (isLoaded) {
          const copied = copyOf(sheet, records, block);
          clipboard.setData('text/plain', plainText(copied));
          clipboard.setData(COPIED_TYPE, JSON.stringify(copied));
          if (!isCut) return Promise.resolve(true);
        }
        return withBlock(block, async (whole) => {
          if (!isLoaded) {
            const text = plainText(copyOf(whole, places.map((place) => whole.at(place) ?? null), block));
            await navigator.clipboard.writeText(text).catch((cause: unknown) => { throw new Error(isCut ? t('The browser didn\'t allow copying. Nothing was cut.') : t('The browser didn\'t allow copying.'), { cause }); });
            if (!isCut) say(tCount(places.length, 'Copied {count} record', 'Copied {count} records'));
          }
          if (isCut) await carryOut(planClear(whole, block), t('Cut|change'), false);
        });
      },
      /** Records with everything that the columns show, wherever they are. */
      copyRecords: (find: () => Promise<readonly Known[]>): Promise<boolean> => run(async () => {
        const records = await find();
        const { sheet } = latest.current;
        if (records.length * sheet.columns.length > MOST_CELLS) throw new Error(t('At most {count} cells at once. Choose a smaller block.', { count: MOST_CELLS }));
        const copied = copyOf(sheet, records, { left: 0, right: sheet.columns.length - 1 });
        if (!await copyKinds({ 'text/plain': plainText(copied), [COPIED_TYPE]: JSON.stringify(copied) })) throw new Error(t('The browser didn\'t allow copying.'));
        say(tCount(records.length, 'Copied {count} record', 'Copied {count} records'));
      }),
      paste(block: Block, clipboard: DataTransfer): Promise<boolean> {
        const content = pasted(clipboard.getData('text/plain'), clipboard.getData(COPIED_TYPE));
        if (content.rows.length === 0) { say(t('There is no text on the clipboard. Files can be pasted into a file field of an opened record.')); return Promise.resolve(false); }
        const { sheet } = latest.current;
        // The rows below the block are written too if there is more to paste than was chosen.
        const last = sheet.lines.step(block.top, content.rows.length - 1);
        return withBlock({ ...block, bottom: Math.max(block.bottom, last) }, (whole) => carryOut(planPaste(whole, block, content), t('Paste|change'), true));
      },
      fill: (source: Block, target: Block): Promise<boolean> => withBlock(target, (whole) => carryOut(planFill(whole, source, target), t('Fill|change'), false)),
      clear: (block: Block): Promise<boolean> => withBlock(block, (whole) => carryOut(planClear(whole, block), t('Clear|change'), false)),
      /** Fails like `changes`, so call it inside of `run`. */
      async duplicate(ids: readonly string[]): Promise<readonly ApiRecord[]> {
        const { changes, table } = latest.current;
        const { records, leftOut } = await changes.duplicate(ids);
        say(saidOfCopies(table, records.length, leftOut), { action: undoThis(), topic: 'change' });
        return records;
      },
      remove: (ids: readonly string[]): Promise<boolean> => run(async () => {
        const { changes } = latest.current;
        if (!await changes.remove(ids)) return;
        latest.current.data.refresh();
        if (changes.canBringBack) say(tCount(ids.length, '{count} record moved to the trash', '{count} records moved to the trash'), { action: undoThis(), topic: 'change' });
        else say(tCount(ids.length, '{count} record deleted', '{count} records deleted'), { topic: 'change' });
      }),
      back: (direction: 'undo' | 'redo'): Promise<boolean> => run(async () => {
        const label = await latest.current.changes[direction]();
        if (label === null) say(direction === 'undo' ? t('Nothing to undo') : t('Nothing to redo'), { topic: 'change' });
        else say(direction === 'undo' ? t('Undone: {what}', { what: label }) : t('Done again: {what}', { what: label }), { topic: 'change' });
      }),
    };
  }, []);
}
export type BlockWork = ReturnType<typeof useBlock>;
