import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * How long a request may take to arrive. A file may take longer than `totalMs`, but in every `fileMs` at least `fileBytes` have to come: whoever sends
 * a byte now and then would keep the space that is set aside for the file. 10 kB per second, which a bad mobile connection still has.
 */
export interface ArrivalLimits { totalMs: number; fileMs: number; fileBytes: number }
export const ARRIVAL: ArrivalLimits = { totalMs: 120_000, fileMs: 60_000, fileBytes: 600_000 };
/** Headers alone. Node looks every 30 seconds. */
export const HEADERS_MS = 60_000;

export interface Arrival { /** From now on it is a file, until the answer is out. */ allowLong(): void }

/** Calls `late` when the limit is over and the request is still not complete. Node has one limit for all requests, so it is switched off there. */
export function watchArrival({ raw }: FastifyRequest, reply: FastifyReply, { totalMs, fileMs, fileBytes }: ArrivalLimits, late: () => void): Arrival {
  let timer: NodeJS.Timeout | undefined;
  let over = false;
  const stop = (): void => { over = true; clearTimeout(timer); };
  const end = (): void => { if (!over && !raw.complete) { stop(); late(); } };
  const total = (): void => { if (over) return; clearTimeout(timer); timer = setTimeout(end, totalMs); timer.unref(); };
  /** The count of the connection, because listening for the data would take it away from whoever reads it. */
  const pace = (seen: number): void => {
    timer = setTimeout(() => {
      const read = raw.socket.bytesRead;
      if (read - seen < fileBytes) end();
      else if (!over) pace(read);
    }, fileMs);
    timer.unref();
  };
  total();
  raw.once('close', stop);
  // Someone could go on sending to a request that was refused long ago.
  reply.raw.once('finish', total);
  return { allowLong() { clearTimeout(timer); pace(raw.socket.bytesRead); } };
}
