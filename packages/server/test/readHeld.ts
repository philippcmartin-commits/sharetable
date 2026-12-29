import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

/** Reads a file that a running server may be writing. Windows refuses that for the moment in which the database holds it. */
export async function readHeld(path: string): Promise<Buffer> {
  for (let tries = 0; ; tries += 1) {
    try { return readFileSync(path); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EBUSY' || tries >= 100) throw error;
      await wait(100);
    }
  }
}
