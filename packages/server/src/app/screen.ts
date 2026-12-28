import { createInterface } from 'node:readline/promises';
import { text } from 'node:stream/consumers';
import { StringDecoder } from 'node:string_decoder';

/** Whoever sits at the computer. */
export interface Screen { say(line: string): void; ask(question: string): Promise<string>; /** What is typed isn't shown. */ askHidden(question: string): Promise<string> }

const [ENTER, NEXT_LINE, CTRL_C, CTRL_D, BACKSPACE, DELETE] = ['\r', '\n', '\u0003', '\u0004', '\b', '\u007f'];
/** The terminal. If the answers come from another program instead, each line is one. */
export function terminal({ stdin, stdout }: Pick<NodeJS.Process, 'stdin' | 'stdout'> = process): Screen {
  let lines: Promise<string[]> | null = null;
  const nextLine = async (): Promise<string> => {
    const answer = (await (lines ??= text(stdin).then((all) => all.split(/\r?\n/)))).shift();
    if (answer === undefined) throw new Error('There was no answer.');
    return answer;
  };
  return {
    say(line) { stdout.write(`${line}\n`); },
    async ask(question) {
      if (!stdin.isTTY) { stdout.write(`${question}\n`); return (await nextLine()).trim(); }
      const asking = createInterface({ input: stdin, output: stdout });
      try { return (await asking.question(`${question} `)).trim(); } finally { asking.close(); }
    },
    askHidden(question) {
      if (!stdin.isTTY) { stdout.write(`${question}\n`); return nextLine(); }
      stdout.write(`${question} `);
      return new Promise((resolve, reject) => {
        let typed = '';
        // One sign can come in two parts.
        const decoder = new StringDecoder('utf8');
        const end = (finish: () => void): void => { stdin.off('data', read); stdin.setRawMode(false); stdin.pause(); stdout.write('\n'); finish(); };
        const read = (part: Buffer): void => {
          for (const sign of decoder.write(part)) {
            if (sign === ENTER || sign === NEXT_LINE) { end(() => { resolve(typed); }); return; }
            if (sign === CTRL_C || sign === CTRL_D) { end(() => { reject(new Error('Stopped. Nothing was changed.')); }); return; }
            if (sign === BACKSPACE || sign === DELETE) typed = [...typed].slice(0, -1).join(''); else typed += sign;
          }
        };
        stdin.setRawMode(true);
        stdin.resume();
        stdin.on('data', read);
      });
    },
  };
}
