import type { ClipboardEvent, KeyboardEvent } from 'react';
import type { Lines, Stop } from './lines.ts';
import { blockOf, isSingle, moveFor, moved, only } from './selection.ts';
import type { Block, Selection } from './selection.ts';
import type { TypeAhead } from './typeAhead.ts';
import type { BlockWork } from './useBlock.ts';
import type { GroupSpot } from './useSelection.ts';

interface Wishes {
  selection: Selection | null; lines: Lines; columnCount: number; page: number; block: BlockWork; choose: (next: Selection) => void;
  /** `start`: what was typed. null: edit what is there. */ onEdit: (start: string | null) => void; onOpen: () => void; onClose: () => void; onAdd: (() => void) | null; onColumnMenu: () => void; /** Ticks the record. */ onCheck: () => void;
  /** The head of a group that has the focus. */ group: (GroupSpot & { start: number; isClosed: boolean; onAdd: (() => void) | null; onToggle: () => void }) | null; chooseGroup: (next: GroupSpot) => void;
  /** Has what is typed while a new record is on its way. */ ahead: TypeAhead;
}
/** Everything the keyboard does while no cell is edited. */
export function useKeys({ selection, lines, columnCount, page, block, choose, onEdit, onOpen, onClose, onAdd, onColumnMenu, onCheck, group, chooseGroup, ahead }: Wishes) {
  const chosen: Block | null = selection && blockOf(selection);
  const withControl = (event: KeyboardEvent): (() => void) | null => {
    switch (event.key.toLowerCase()) {
      case 'z': return () => { void block.back(event.shiftKey ? 'redo' : 'undo'); };
      case 'y': return () => { void block.back('redo'); };
      case 'a': return () => { const end = lines.step(0, lines.shown); if (end >= 0) choose({ active: { place: lines.step(-1, 1), column: 0 }, anchor: { place: end, column: columnCount - 1 } }); };
      case 'd': return chosen && (() => {
        // One row alone gets what stands above it, several get what stands in the first one.
        const above = lines.step(chosen.top, -1);
        if (chosen.top !== chosen.bottom) void block.fill({ ...chosen, bottom: chosen.top }, chosen); else if (above !== chosen.top) void block.fill({ ...chosen, top: above, bottom: above }, { ...chosen, top: above });
      });
      default: return null;
    }
  };
  const plain = (event: KeyboardEvent): (() => void) | null => {
    switch (event.key) {
      case 'Enter': return event.shiftKey ? onAdd : () => { onEdit(null); };
      case 'F2': return () => { onEdit(null); };
      case ' ': return event.shiftKey ? onCheck : onOpen;
      case 'Escape': return selection && !isSingle(blockOf(selection)) ? () => { choose({ active: selection.active, anchor: selection.active }); } : onClose;
      case 'Delete': case 'Backspace': return chosen && (() => { void block.clear(chosen); });
      default: return event.key.length === 1 ? () => { onEdit(event.key); } : null;
    }
  };
  /** One line up or down, also onto the head of a group. false: there is no such line. */
  const goBeside = (stop: Stop, column: number, by: 1 | -1): boolean => {
    const next = lines.beside(stop, by);
    if (!next) return false;
    if ('key' in next) chooseGroup({ key: next.key, column }); else choose(only({ place: next.place, column }));
    return true;
  };
  const onGroup = (event: KeyboardEvent, { key, column, start, isClosed, onToggle, onAdd: onAddHere }: NonNullable<Wishes['group']>): (() => void) | null => {
    const isFar = event.ctrlKey || event.metaKey;
    switch (event.key) {
      case 'ArrowDown': case 'ArrowUp': if (!isFar) return () => { goBeside({ key }, column, event.key === 'ArrowDown' ? 1 : -1); }; break;
      case 'ArrowLeft': return () => { if (!isClosed) onToggle(); };
      case 'ArrowRight': return () => { if (isClosed) onToggle(); };
      case 'Enter': return event.shiftKey ? onAddHere ?? onAdd : onToggle;
      case ' ': return onToggle;
      case 'Escape': return onClose;
      case 'Tab': return null;
      default:
    }
    // Further than one line: as from the first record of the group.
    const move = moveFor(event, page);
    return move && lines.shown > 0 ? () => { const from = { place: lines.step(start, 0), column }; choose(only(moved({ active: from, anchor: from }, move, lines, columnCount).active)); } : isFar ? withControl(event) : null;
  };
  return {
    onKeyDown(event: KeyboardEvent<HTMLElement>): void {
      // Buttons and boxes inside of the grid keep their own keys.
      if (event.target !== event.currentTarget || event.nativeEvent.isComposing) return;
      if (ahead.onKey(event)) { event.preventDefault(); return; }
      const isControl = event.ctrlKey || event.metaKey;
      const move = moveFor(event, page);
      if (event.altKey) { if (event.key === 'ArrowDown') { event.preventDefault(); onColumnMenu(); } return; }
      if (group) { const work = onGroup(event, group); if (work) { event.preventDefault(); work(); } return; }
      if (move) {
        // Without a modifier the arrows also stop at the heads of groups.
        if (selection && Math.abs(move.rows) === 1 && !event.shiftKey) { event.preventDefault(); goBeside({ place: selection.active.place }, selection.active.column, move.rows > 0 ? 1 : -1); return; }
        const first = lines.step(-1, 1);
        if (first < 0 || columnCount === 0) return;
        const now = selection ?? { active: { place: first, column: 0 }, anchor: { place: first, column: 0 } };
        const next = selection && moved(now, move, lines, columnCount);
        // Tab leaves the grid at its last column, or when no cell is chosen, so nobody is caught in it.
        if (event.key === 'Tab' && (!next || next.active.column === now.active.column)) return;
        event.preventDefault();
        choose(next ?? now);
        // The first column is always in sight, so choosing it alone would not go to the beginning.
        if (event.key === 'Home') event.currentTarget.scrollLeft = 0;
        return;
      }
      const work = isControl ? withControl(event) : selection && plain(event);
      if (!work) return;
      event.preventDefault();
      work();
    },
    onCopy(event: ClipboardEvent<HTMLElement>): void { if (chosen && event.target === event.currentTarget) { event.preventDefault(); void block.copy(chosen, event.clipboardData); } },
    onCut(event: ClipboardEvent<HTMLElement>): void { if (chosen && !ahead.isWaiting && event.target === event.currentTarget) { event.preventDefault(); void block.copy(chosen, event.clipboardData, true); } },
    onPaste(event: ClipboardEvent<HTMLElement>): void {
      if (ahead.isWaiting) { event.preventDefault(); ahead.add(event.clipboardData.getData('text/plain')); return; }
      if (chosen && event.target === event.currentTarget) { event.preventDefault(); void block.paste(chosen, event.clipboardData); }
    },
  };
}
