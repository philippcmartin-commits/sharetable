/** JSON as text. Its output is also valid JavaScript for the values the examples hold. */
export const jsonText = (value: unknown, space?: number): string => JSON.stringify(value, null, space) ?? 'null';

/** `text` as one word of a POSIX shell command: in single quotes, each quote closed, escaped and reopened. */
export const shellSingle = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

/** `value` as a Python literal over several lines. The texts are written as in JSON: Python knows all of its escapes but one, "\\/", which is not used. */
export function pythonLiteral(value: unknown, step = 4, depth = 0): string {
  const line = (more: number): string => `\n${' '.repeat(step * (depth + more))}`;
  const block = (open: string, parts: string[], close: string): string =>
    parts.length === 0 ? open + close : `${open}${parts.map((part) => `${line(1)}${part},`).join('')}${line(0)}${close}`;
  if (value === null || value === undefined) return 'None'; // no text
  if (typeof value === 'boolean') return value ? 'True' : 'False'; // no text
  if (Array.isArray(value)) return block('[', value.map((part) => pythonLiteral(part, step, depth + 1)), ']');
  if (typeof value === 'object') return block('{', Object.entries(value).map(([key, part]) => `${jsonText(key)}: ${pythonLiteral(part, step, depth + 1)}`), '}');
  return jsonText(value);
}
