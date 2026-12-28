import { FRAME_LIMITS, readFrameMessage } from '@sharetable/shared';
import type { FramePicture, FrameQuery, FrameSurroundings, FromFrame, ToFrame } from '@sharetable/shared';

type ListNews = Extract<ToFrame, { kind: 'records' | 'noRecords' }>;
type Asked = Extract<FromFrame, { kind: 'create' | 'update' | 'delete' }>;
type Pictured = Extract<FromFrame, { kind: 'picture' }>;
/** Without the number, which is given here. */
type WithoutNumber<T> = T extends unknown ? Omit<T, 'ask'> : never;

let port: MessagePort | null = null;
let now: FrameSurroundings | null = null;
const watchers = new Set<() => void>();
const lists = new Map<number, (news: ListNews) => void>();
const asks = new Map<number, { resolve(ids: string[]): void; reject(error: Error): void }>();
const pictures = new Map<number, { resolve(picture: FramePicture | null): void; reject(error: Error): void }>();
let lastNumber = 0;

/** Well below what the app takes (`FRAME_LIMITS`), so that a list of 5000 changes is slow and not the end. */
const PACE = { atOnce: 60, perSecond: 40, asks: 10, pictures: 6 };
let left = PACE.atOnce;
let filledAt = performance.now();
let timer: ReturnType<typeof setTimeout> | null = null;
const plain: string[] = [];
const waiting: { ask: number; text: string }[] = [];
let open = 0;
/** A line of their own, and the last one, so that nobody waits for many pictures who wants to save something. */
let waitingPictures: { ask: number; text: string }[] = [];
const openPictures = new Set<number>();

function flush(): void {
  timer = null;
  const at = performance.now();
  left = Math.min(PACE.atOnce, left + ((at - filledAt) / 1000) * PACE.perSecond);
  filledAt = at;
  while (left >= 1) {
    const change = plain.length === 0 && open < PACE.asks ? waiting.shift() : undefined;
    const picture = plain.length === 0 && !change && openPictures.size < PACE.pictures ? waitingPictures.shift() : undefined;
    const next = plain.shift() ?? change?.text ?? picture?.text;
    if (next === undefined) return;
    if (change) open += 1;
    if (picture) openPictures.add(picture.ask);
    port?.postMessage(next);
    left -= 1;
  }
  timer ??= setTimeout(flush, 1000 / PACE.perSecond);
}
/** The app would end the frame because of a message that it doesn't understand, so a mistake of the author is found here. */
function written(message: FromFrame): string {
  const text = JSON.stringify(message);
  if (text.length > FRAME_LIMITS.message) throw new Error('This is too large to be sent at once');
  if (!readFrameMessage(text)) throw new Error(`The app does not understand this: ${text.slice(0, 300)}`);
  return text;
}
export function say(message: FromFrame): void {
  plain.push(written(message));
  timer ??= setTimeout(flush, 0);
}
/** Creates, changes or deletes. Fails with what the app says. */
export function ask(what: WithoutNumber<Asked>): Promise<string[]> {
  lastNumber += 1;
  const number = lastNumber;
  const text = written({ ...what, ask: number } as Asked);
  return new Promise((resolve, reject) => {
    asks.set(number, { resolve, reject });
    waiting.push({ ask: number, text });
    timer ??= setTimeout(flush, 0);
  });
}
/** The preview of a file. null: it has none. `forget`: nobody waits for it any more, so if it hasn't been asked for yet, it never is. */
export function askPicture(what: Omit<Pictured, 'ask' | 'kind'>): { picture: Promise<FramePicture | null>; forget: () => void } {
  lastNumber += 1;
  const number = lastNumber;
  const text = written({ kind: 'picture', ...what, ask: number });
  const picture = new Promise<FramePicture | null>((resolve, reject) => { pictures.set(number, { resolve, reject }); });
  waitingPictures.push({ ask: number, text });
  timer ??= setTimeout(flush, 0);
  return { picture, forget: () => { pictures.delete(number); waitingPictures = waitingPictures.filter(({ ask: one }) => one !== number); } };
}
/** Opens a list and hears of it until it is left. */
export function watch(table: string, query: FrameQuery, hear: (news: ListNews) => void): () => void {
  if (lists.size >= FRAME_LIMITS.lists) throw new Error(`An extension can have ${FRAME_LIMITS.lists} lists open at the same time`);
  lastNumber += 1;
  const list = lastNumber;
  say({ kind: 'watch', list, table, query });
  lists.set(list, hear);
  return () => { lists.delete(list); say({ kind: 'leave', list }); };
}

export const surroundings = (): FrameSurroundings => { if (!now) throw new Error('The extension has not been started yet'); return now; };
export function onSurroundings(changed: () => void): () => void { watchers.add(changed); return () => { watchers.delete(changed); }; }

function hear(message: ToFrame, start: (message: Extract<ToFrame, { kind: 'start' }>) => void): void {
  switch (message.kind) {
    case 'start': now = message.now; start(message); return;
    case 'now': now = message.now; for (const changed of [...watchers]) changed(); return;
    case 'records': case 'noRecords': lists.get(message.list)?.(message); return;
    case 'alive': port?.postMessage(JSON.stringify({ kind: 'alive' })); return;
    case 'picture': case 'refused': case 'done': {
      if (openPictures.delete(message.ask)) {
        const asked = pictures.get(message.ask);
        pictures.delete(message.ask);
        timer ??= setTimeout(flush, 0);
        if (message.kind === 'picture') asked?.resolve(message.picture); else if (message.kind === 'refused') asked?.reject(new Error(message.text));
        return;
      }
      if (message.kind === 'picture') return;
      const asked = asks.get(message.ask);
      asks.delete(message.ask);
      open -= 1;
      timer ??= setTimeout(flush, 0);
      if (message.kind === 'done') asked?.resolve(message.ids); else asked?.reject(new Error(message.text));
    }
  }
}
export function connect(given: MessagePort, start: (message: Extract<ToFrame, { kind: 'start' }>) => void): void {
  port = given;
  port.onmessage = (event: MessageEvent<ToFrame>) => { hear(event.data, start); };
}
