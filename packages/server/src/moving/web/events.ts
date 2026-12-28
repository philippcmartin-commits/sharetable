import { StringDecoder } from 'node:string_decoder';

/** The data of each message in an event stream (`text/event-stream`), as soon as it is complete. How much there may be is limited by whoever hands the content over. */
export async function* messagesOf(content: AsyncIterable<Buffer>): AsyncGenerator<string> {
  const decoder = new StringDecoder('utf8');
  let open = '';
  let data: string[] = [];
  function* lines(isEnd: boolean): Generator<string> {
    // A \r at the end can be the first half of a line break.
    const parts = open.split(isEnd ? /\r\n|\n|\r/ : /\r\n|\n|\r(?!$)/);
    open = isEnd ? '' : parts.pop() ?? '';
    for (const line of parts) {
      if (line.startsWith('data:')) data.push(line.slice(line[5] === ' ' ? 6 : 5));
      else if (line === '' && data.length > 0) { yield data.join('\n'); data = []; }
    }
  }
  for await (const chunk of content) { open += decoder.write(chunk); yield* lines(false); }
  open += decoder.end();
  yield* lines(true);
  if (data.length > 0) yield data.join('\n');
}
