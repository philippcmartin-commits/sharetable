/** Records that have a value on its way to the server, from the cells that are waiting (`pendingKey`). */
export const pendingRecords = (cells: ReadonlySet<string>): ReadonlySet<string> => new Set([...cells].map((cell) => cell.split(' ', 1)[0] ?? ''));
