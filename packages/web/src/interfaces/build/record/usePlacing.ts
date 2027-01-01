import { useCallback } from 'react';
import { t } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { sayWithUndo } from '../../../drafts/sayWithUndo.ts';
import { say as sayBelow } from '../../../parts/Toasts.tsx';
import { editAt, focusSettings, useBuilding, usePartAt } from '../building.ts';
import { partAt, withPart } from '../draft/used.ts';
import type { Part } from '../draft/used.ts';
import { withShown } from '../settings/fieldList.ts';
import { fieldListOf } from '../settings/fieldSettings.ts';
import { useChosenField } from './chosen.ts';
import type { ChosenField } from './chosen.ts';
import { placed, placeIn, rowsNow, seenIn, stepped } from './placing.ts';
import type { Beside, Rows, Way } from './placing.ts';

type FieldId = Id<'field'>;
/** `drawn`: the rows on the screen. Returned is whether something was moved. */
interface Placing {
  move: (id: FieldId, to: Beside) => boolean; step: (id: FieldId, way: Way) => boolean; /** `to` null: at the end. */ add: (id: FieldId, to: Beside | null) => void; remove: (id: FieldId) => boolean;
  choose: (id: FieldId, isAbout?: ChosenField['isAbout']) => void;
}
/** Everything that can be done with the fields of an open record. Each is one step of "Undo". `item`: on a dashboard, whose record it is. */
export function usePlacing(item: number | null, drawn: Rows, nameOf: (id: FieldId) => string): Placing {
  const { open, config, item: openItem, choose: chooseItem, hasRoom, openSettings } = useBuilding();
  const part = usePartAt(item);
  const { choose: chooseField, say } = useChosenField();
  const edit = useCallback((make: (part: Part) => Partial<Part['source']> | null, label: string): void => {
    editAt(open, config, item, (now, at) => {
      const mine = partAt(now, at);
      const changes = mine && make(mine);
      return mine && changes ? withPart(now, at, { source: { ...mine.source, ...changes } }) : now;
    }, label);
  }, [open, config, item]);
  const onScreen = new Set(drawn.flat());
  const isSeen = (id: FieldId): boolean => onScreen.has(id);
  const mark: Placing['choose'] = (fieldId, isAbout) => {
    if (openItem !== item) chooseItem(item);
    chooseField({ item, fieldId, ...(isAbout ? { isAbout } : {}) });
  };
  /** By the draft and not by the screen, which can be a moment behind: two keys shortly after each other are two steps. */
  const put = (id: FieldId, make: (rows: Rows) => Rows): boolean => {
    const moved: { rows?: Rows } = {};
    edit(({ source }) => {
      const before = rowsNow(source, drawn);
      const next = make(before);
      if (next === before) return null;
      moved.rows = next;
      return { rows: next.map((row) => [...row]) };
    }, t('the move of a field'));
    if (!moved.rows) return false;
    mark(id);
    const { row, rows, at, beside } = placeIn(seenIn(moved.rows, isSeen), id);
    say(beside > 1 ? t('{name}: row {row} of {rows}, place {at} of {beside} in it', { name: nameOf(id), row, rows, at, beside }) : t('{name}: row {row} of {rows}', { name: nameOf(id), row, rows }));
    return true;
  };
  return {
    choose: (id, isAbout) => { mark(id, isAbout); if (hasRoom || isAbout) openSettings(); },
    move: (id, to) => put(id, (rows) => placed(rows, id, to, isSeen)), step: (id, way) => put(id, (rows) => stepped(rows, id, way, isSeen)),
    add: (id, to) => {
      edit(({ source }) => {
        const fields = withShown(source.fields, [id], true);
        if (!to) return { fields };
        const rows = rowsNow(source, drawn);
        return { fields, rows: placed(rows, id, to, isSeen).map((row) => [...row]) };
      }, t('showing a field'));
      mark(id);
      say(t('“{name}” is on the page now.', { name: nameOf(id) }));
    },
    remove: (id) => {
      const needed = part && fieldListOf(part).neededBy(id);
      if (needed) { sayBelow(t('“{name}” has to stay on the page, because it is needed for {what}.', { name: nameOf(id), what: needed })); return false; }
      chooseField(null);
      edit(({ source }) => ({ fields: withShown(source.fields, [id], false) }), t('hiding a field'));
      sayWithUndo(t('“{name}” is not on the page any more.', { name: nameOf(id) }), open, { onUndone: focusSettings });
      return true;
    },
  };
}
