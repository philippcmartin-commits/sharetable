/** Where the arrow keys lead. null: this key does nothing here. */
export function nextRow(key: string, now: number | null, count: number): number | null {
  const last = count - 1;
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': return now === null ? 0 : Math.min(last, now + 1);
    case 'ArrowLeft': case 'ArrowUp': return now === null ? last : Math.max(0, now - 1);
    case 'PageDown': return Math.min(last, (now ?? 0) + 10);
    case 'PageUp': return Math.max(0, (now ?? 0) - 10);
    case 'Home': return 0;
    case 'End': return last;
    default: return null;
  }
}
/** The row whose room this is in. */
export const rowAt = (at: number, step: number, count: number): number => Math.max(0, Math.min(count - 1, Math.floor(at / step)));
/** The point that is closest: lines are too thin to be hit. */
export const nearest = (at: number, spots: readonly number[]): number => spots.reduce((best, spot, index) => (Math.abs(spot - at) < Math.abs((spots[best] ?? 0) - at) ? index : best), 0);
/** How far to scroll so that a place is seen with something around it. Not at all if it is already. */
export function scrolledTo(place: number, now: number, height: number): number {
  const around = Math.min(40, height / 3);
  return Math.max(0, Math.min(place - around, Math.max(now, place + around - height)));
}
/** Beside the point, on the side with more room, and always in the window. */
export function hintSpot(point: { x: number; y: number }, hint: { width: number; height: number }, room: { width: number; height: number }): { left: number; top: number } {
  const [away, edge] = [14, 4];
  const left = point.x + away + hint.width + edge <= room.width ? point.x + away : point.x - away - hint.width;
  return { left: Math.max(edge, Math.min(room.width - hint.width - edge, left)), top: Math.max(edge, Math.min(room.height - hint.height - edge, point.y - hint.height / 2)) };
}
