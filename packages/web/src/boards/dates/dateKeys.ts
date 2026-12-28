/** What a key does with the dates of a record. */
interface DateKey { what: 'move' | 'end'; days: number }
export const DATE_KEYS = 'Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown Control+Shift+ArrowLeft Control+Shift+ArrowRight';

/** Shift with an arrow moves by a day, or up and down by a week. With Ctrl as well only the end moves. */
export function dateKey({ key, shiftKey, ctrlKey, metaKey, altKey }: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>): DateKey | null {
  const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[key];
  if (days === undefined || !shiftKey || altKey) return null;
  return { what: ctrlKey || metaKey ? 'end' : 'move', days };
}
