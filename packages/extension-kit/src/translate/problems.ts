/** `file`: empty if it is about the extension as a whole. `line`: from 1 on, 0 if there is none to name. */
export interface Problem { file: string; line: number; text: string }

/** A mistake of the author, for people to read. */
export class Mistake extends Error {
  readonly problem: Problem;
  constructor(file: string, line: number, text: string) {
    super(text);
    this.problem = { file, line, text: text.slice(0, 1000) };
  }
}
export function lineAt(text: string, position: number): number {
  let line = 1;
  for (let at = text.indexOf('\n'); at >= 0 && at < position; at = text.indexOf('\n', at + 1)) line += 1;
  return line;
}
