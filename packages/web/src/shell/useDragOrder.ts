import { useState } from 'react';
import type { DragEvent } from 'react';

interface Target { id: string; isBelow: boolean }
interface DragProps { draggable: true; 'data-drop': 'above' | 'below' | undefined; onDragStart: Handler; onDragOver: Handler; onDragLeave: Handler; onDrop: Handler; onDragEnd: Handler }
type Handler = (event: DragEvent<HTMLElement>) => void;

/** What stands behind `id` once it was dropped above or below `target`. null: the end. undefined: it stays where it is. */
export function dropBefore<T extends string>(ids: readonly T[], id: T, target: T, isBelow: boolean): T | null | undefined {
  const rest = ids.filter((one) => one !== id);
  const at = rest.indexOf(target);
  if (at < 0 || !ids.includes(id)) return undefined;
  const before = rest[at + (isBelow ? 1 : 0)] ?? null;
  return before === (ids[ids.indexOf(id) + 1] ?? null) ? undefined : before;
}

/** Another order by dragging, within one list. The menu of each entry has the same for the keyboard. */
export function useDragOrder<T extends string>(ids: readonly T[], move: (id: T, before: T | null) => void): (id: T, isMovable: boolean) => DragProps | undefined {
  const [dragged, setDragged] = useState<T | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const end = (): void => { setDragged(null); setTarget(null); };
  return (id, isMovable) => {
    if (!isMovable && dragged === null) return undefined;
    const isBelow = (event: DragEvent<HTMLElement>): boolean => { const box = event.currentTarget.getBoundingClientRect(); return event.clientY > box.top + box.height / 2; };
    return {
      draggable: true, 'data-drop': target?.id === id ? (target.isBelow ? 'below' : 'above') : undefined,
      onDragStart(event) { if (!isMovable) { event.preventDefault(); return; } event.stopPropagation(); event.dataTransfer.effectAllowed = 'move'; setDragged(id); },
      onDragOver(event) {
        if (dragged === null) return;
        event.preventDefault();
        const next = { id, isBelow: isBelow(event) };
        const isChange = dropBefore(ids, dragged, id, next.isBelow) !== undefined;
        setTarget((now) => (!isChange ? null : now?.id === id && now.isBelow === next.isBelow ? now : next));
      },
      onDragLeave() { setTarget((now) => (now?.id === id ? null : now)); },
      onDrop(event) {
        if (dragged === null) return;
        event.preventDefault();
        const before = dropBefore(ids, dragged, id, isBelow(event));
        if (before !== undefined) move(dragged, before);
        end();
      },
      onDragEnd: end,
    };
  };
}
