/** No setting and no cell of ours is nested nearly as deep. Deeper ones could only be there to make a program that walks through them run out of stack. */
const DEEPEST = 100;

function isDeeper(value: unknown, left: number): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if (left === 0) return true;
  for (const one of Object.values(value)) if (isDeeper(one, left - 1)) return true;
  return false;
}
/** null: this is no JSON, or it is nested too deep. */
export function readJson(text: string): { value: unknown } | null {
  let value: unknown;
  try { value = JSON.parse(text); } catch (error) { if (error instanceof SyntaxError || error instanceof RangeError) return null; throw error; }
  return isDeeper(value, DEEPEST) ? null : { value };
}
