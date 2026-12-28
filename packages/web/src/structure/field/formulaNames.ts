/** A field name as a formula takes it. */
export const inBraces = (name: string): string => `{${name.replace(/[\\}]/g, '\\$&')}}`;

/** Names in braces in the text of a formula, without what stands between quotation marks. The server writes every field like this. */
export function namesInFormula(formula: string): Set<string> {
  const found = new Set<string>();
  for (let at = 0; at < formula.length; at += 1) {
    const open = formula[at];
    if (open !== '"' && open !== "'" && open !== '{') continue;
    const close = open === '{' ? '}' : open;
    let name = '';
    for (at += 1; at < formula.length && formula[at] !== close; at += 1) {
      if (formula[at] === '\\') at += 1;
      name += formula[at] ?? '';
    }
    if (open === '{') found.add(name);
  }
  return found;
}
