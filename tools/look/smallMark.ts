/**
 * The mark for a picture of few pixels: every edge lies between two pixels, so that nothing looks washed out. The same picture as `mark-small.svg`,
 * with each part moved and widened to whole pixels. `size` in pixels.
 */
export function smallMark(size: number): string {
  const unit = size / 32;
  const at = (value: number): number => Math.round(value * unit);
  const wide = (value: number, least = 1): number => Math.max(least, Math.round(value * unit));
  const box = (x: number, y: number, width: number, height: number, fill: string, round = 0): string => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${round}" fill="${fill}"/>`;

  const [floor, leg, board] = [at(27.6), wide(2.6, 2), wide(2.8, 2)];
  const table = { left: at(3), right: at(21), top: at(17) };
  const inside = wide(1.8);
  const soft = Math.min(leg, board) / 2.6;
  const chair = { left: at(22.6), right: at(29), top: at(11), seat: at(20) };
  const post = size < 24 ? 1 : wide(2.4, 2);

  // The width is even or odd like that of the table, so the toast stands in the middle.
  const middle = (table.left + table.right) / 2;
  const half = (value: number): number => { const whole = Math.round(value * unit * 2); return (whole % 2 === (table.right - table.left) % 2 ? whole : whole + 1) / 2; };
  const toast = { top: at(3.6), bottom: table.top, head: half(6.6), body: half(5), neck: at(10.4) };
  const crust = wide(1.6);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${[
    box(0, 0, size, size, '#17634b', 7 * unit),
    slice(middle, toast, 0, '#c9853f', unit), slice(middle, toast, crust, '#f9dfae', unit),
    box(table.left + inside, table.top, leg, floor - table.top, '#fbf6ea', soft), box(table.right - inside - leg, table.top, leg, floor - table.top, '#fbf6ea', soft),
    box(table.left, table.top, table.right - table.left, board, '#fbf6ea', soft),
    box(chair.right - post, chair.top, post, floor - chair.top, '#f2b84b', soft), box(chair.left, chair.seat, post, floor - chair.seat, '#f2b84b', soft),
    box(chair.left, chair.seat, chair.right - chair.left, post, '#f2b84b', soft),
  ].join('')}</svg>`;
}

interface Slice { top: number; bottom: number; /** Half of the width, above and below. */ head: number; body: number; /** Where the wide part ends. */ neck: number }
/** `by`: how far inside of the edge. */
function slice(middle: number, { top, bottom, head, body, neck }: Slice, by: number, fill: string, unit: number): string {
  const [up, down, wide, narrow, turn] = [top + by, bottom - by, head - by, body - by, neck - by / 2];
  const round = Math.min((turn - up) / 2, 3.4 * unit);
  return `<path fill="${fill}" d="M${middle - narrow} ${down}V${turn}H${middle - wide + round}A${round} ${round} 0 0 1 ${middle - wide} ${turn - round}V${up + round}A${round} ${round} 0 0 1 ${middle - wide + round} ${up}`
    + `H${middle + wide - round}A${round} ${round} 0 0 1 ${middle + wide} ${up + round}V${turn - round}A${round} ${round} 0 0 1 ${middle + wide - round} ${turn}H${middle + narrow}V${down}Z"/>`;
}
