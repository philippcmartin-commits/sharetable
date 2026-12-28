import type { FromRunner } from '../../shared/src/index.ts';

/** The server ends the runner at a longer line. */
const LONGEST_LINE = 12_000_000;
const NEW_LINE = 10;

/** The way to the server: one JSON on each line, in both directions. */
interface Server {
  /** A line that is JSON already. false: too long, so it was not sent. */ sendLine(line: string): boolean;
  send(message: FromRunner): void;
  /** Resolves when all that was sent has left the process. */ flushed(): Promise<void>;
}
/** `gone` is called when the server closed its end. */
export function connect(line: (text: string) => void, gone: () => void): Server {
  let parts: Buffer[] = [];
  process.stdin.on('data', (data: Buffer) => {
    let rest = data;
    for (let end = rest.indexOf(NEW_LINE); end >= 0; end = rest.indexOf(NEW_LINE)) {
      const whole = Buffer.concat([...parts, rest.subarray(0, end)]).toString('utf8');
      parts = [];
      rest = rest.subarray(end + 1);
      line(whole);
    }
    if (rest.length > 0) parts.push(rest);
  });
  for (const event of ['end', 'close', 'error']) process.stdin.on(event, gone);
  process.stdout.on('error', gone);
  const sendLine = (text: string): boolean => {
    if (text.length * 3 + 1 > LONGEST_LINE && Buffer.byteLength(text) + 1 > LONGEST_LINE) return false;
    process.stdout.write(`${text}\n`);
    return true;
  };
  return {
    sendLine,
    send: (message) => { sendLine(JSON.stringify(message)); },
    flushed: () => new Promise((resolve) => { process.stdout.write('', () => resolve()); }),
  };
}
