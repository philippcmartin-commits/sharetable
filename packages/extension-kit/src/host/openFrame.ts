import { FRAME_LIMITS, framePicture, readFrameMessage } from '@sharetable/shared';
import type { FromFrame, ToFrame } from '@sharetable/shared';
import { counterOf } from './counting.ts';
import type { AppSide, EndReason, HostFile, Opening, Place, Surroundings } from './given.ts';
import { Handed } from './handed.ts';
import { guardKeyboard } from './keyboard.ts';
import { Naming, Refused } from './naming.ts';

export type * from './given.ts';

interface OpenFrame {
  /** Rights, settings, names or colours have changed. Lists stay open; tell their news again if other fields were chosen. */ update(now: Surroundings): void;
  /** Takes the frame out of the page. */ end(): void;
}
const PULSE_MS = 5000;
type Said<K extends FromFrame['kind']> = Extract<FromFrame, { kind: K }>;
type Changing = Said<'create' | 'update' | 'delete'>;

/**
 * Puts a closed frame into `place` and runs an extension in it. The element is made here and nowhere else, because what it may do hangs on its attributes and
 * they have to be there before it loads anything.
 */
export function openFrame(place: Place, { address, title, code, css, manifest, now, pulseMs = PULSE_MS }: Opening, app: AppSide): OpenFrame {
  const { port1: port, port2: theirs } = new MessageChannel();
  const count = counterOf();
  const lists = new Map<number, { stop: () => void }>();
  const handed = new Handed();
  const [running, drawing] = [new Set<number>(), new Set<number>()];
  let naming = new Naming(manifest, now);
  // At first it waits for the page. Another frame that hangs in the same process can keep even that from coming.
  let [isOver, isLoaded, isShown, isHanging, isWaiting, troubles] = [false, false, false, false, true, 0];

  const frame = place.ownerDocument.createElement('iframe');
  const say = (message: ToFrame, given: ArrayBuffer[] = []): void => { if (!isOver) port.postMessage(message, given); };
  const end = (why: EndReason | null): void => {
    if (isOver) return;
    isOver = true;
    clearInterval(pulse);
    port.onmessage = null;
    port.close();
    unguard();
    frame.remove();
    for (const { stop } of [...lists.values()]) stop();
    lists.clear();
    if (why) app.ended(why);
  };
  const answers = (): void => { isWaiting = false; if (isHanging) { isHanging = false; app.hangs(false); } };
  // It doesn't answer while it hangs. In the meantime it is asked only once.
  const pulse = setInterval(() => {
    if (isWaiting) { if (!isHanging) { isHanging = true; app.hangs(true); } return; }
    isWaiting = true;
    say({ kind: 'alive' });
  }, pulseMs);

  const leave = (list: number): void => { lists.get(list)?.stop(); lists.delete(list); handed.left(list); };
  const watch = ({ list, table, query }: Said<'watch'>): void => {
    leave(list);
    if (lists.size >= FRAME_LIMITS.lists) { end('tooMuch'); return; }
    // An answer can come at once, before `watch` has given back how to stop.
    let isOpen = true;
    let stop: (() => void) | null = null;
    lists.set(list, { stop: () => { isOpen = false; stop?.(); } });
    try {
      stop = app.watch(table, naming.query(table, query), (news) => {
        if (!isOpen || isOver) return;
        if ('trouble' in news) { handed.left(list); say({ kind: 'noRecords', list, text: news.trouble }); return; }
        const records = news.records.slice(0, query.limit);
        handed.told(list, table, records);
        say({ kind: 'records', list, records: records.map((record) => naming.record(table, record)), hasMore: news.hasMore, total: news.total });
      });
    } catch (error) { say({ kind: 'noRecords', list, text: textOf(error) }); }
  };
  const change = async (said: Changing): Promise<string[]> => {
    const { table } = said;
    naming.check(table, said.kind);
    switch (said.kind) {
      case 'create': return app.create(table, said.records.map((fields) => naming.values(table, fields)));
      case 'update': await app.update(table, said.records.map(({ id, fields }) => ({ id, fields: naming.values(table, fields) }))); return [];
      case 'delete': await app.remove(table, said.ids); return [];
    }
  };
  const answer = (said: Changing): void => {
    if (running.size >= FRAME_LIMITS.asks || running.has(said.ask)) { end('tooMuch'); return; }
    running.add(said.ask);
    change(said).then((ids) => { say({ kind: 'done', ask: said.ask, ids }); }, (error: unknown) => { say({ kind: 'refused', ask: said.ask, text: textOf(error) }); }).finally(() => { running.delete(said.ask); });
  };
  const fileOf = ({ table, record, field, file: id }: Said<'picture' | 'openFile'>): HostFile => {
    const fieldId = naming.fieldId(table, field);
    const found = handed.find(table, record, fieldId, id);
    if (!found) throw new Refused('There is no such file here');
    return { record, fieldId, ...found };
  };
  const draw = (said: Said<'picture'>): void => {
    const { ask } = said;
    if (drawing.size >= FRAME_LIMITS.pictures || drawing.has(ask)) { end('tooMuch'); return; }
    drawing.add(ask);
    (async () => app.picture(said.table, fileOf(said)))().then((drawn) => {
      // Drawing takes a while. Meanwhile the record can have left the list, or the file its cell.
      fileOf(said);
      const picture = drawn && framePicture(drawn);
      say({ kind: 'picture', ask, picture }, picture ? [picture.bytes] : []);
    }).catch((error: unknown) => { say({ kind: 'refused', ask, text: textOf(error) }); }).finally(() => { drawing.delete(ask); });
  };
  const hear = (data: unknown): void => {
    // Counted before it is read, so that reading can't be made expensive.
    if (typeof data === 'string' && !count.hears(data.length)) { end('tooMuch'); return; }
    const said = readFrameMessage(data);
    if (!said) { end(typeof data === 'string' && data.length > FRAME_LIMITS.message ? 'tooMuch' : 'unknownMessage'); return; }
    switch (said.kind) {
      case 'shown': if (!isShown) { isShown = true; app.shown(); } return;
      case 'alive': answers(); return;
      case 'trouble': troubles += 1; if (troubles <= FRAME_LIMITS.troubles) app.trouble({ text: said.text, file: said.file, line: said.line }); return;
      case 'watch': watch(said); return;
      case 'leave': leave(said.list); return;
      case 'picture': draw(said); return;
      case 'openFile':
        if (!count.opens()) { end('tooMuch'); return; }
        try { app.openFile(said.table, fileOf(said)); } catch { /* It has no such file (any more). As with a record, nothing opens. */ }
        return;
      case 'open':
        if (!count.opens()) { end('tooMuch'); return; }
        if (naming.surroundings.tables.some((table) => table.key === said.table)) app.open(said.table, said.record);
        return;
      default: answer(said);
    }
  };

  port.onmessage = (event: { data: unknown }) => { if (!isOver) hear(event.data); };
  frame.addEventListener('load', () => {
    if (isOver) return;
    // The page loads once. A second time means that it is another page, or the same without its extension.
    if (isLoaded) { end('left'); return; }
    isLoaded = true;
    answers();
    frame.contentWindow?.postMessage('sharetable', '*', [theirs]);
    say({ kind: 'start', code, css, now: naming.surroundings });
  });
  for (const [name, value] of [['sandbox', 'allow-scripts'], ['allow', ''], ['referrerpolicy', 'no-referrer'], ['title', title], ['src', address]] as const) frame.setAttribute(name, value);
  const cover = place.ownerDocument.createElement('div');
  place.append(frame, cover);
  const unguard = guardKeyboard({ page: place.ownerDocument, frame, cover, onTaken: () => { end('keyboard'); } });

  return { update(next) { naming = new Naming(manifest, next); say({ kind: 'now', now: naming.surroundings }); }, end() { end(null); } };
}
/** Only the message of an error, never where it was. */
const textOf = (error: unknown): string => (error instanceof Refused || error instanceof Error ? error.message : 'This did not work').slice(0, 500);
