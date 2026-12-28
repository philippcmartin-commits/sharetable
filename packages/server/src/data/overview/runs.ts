import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { Pace } from '../moving/pace.ts';

/** By automation. */
export type Runs = ReadonlyMap<string, { runs: number; failed: number }>;

const RUNS = `SELECT automation_id, sum(queued_at >= ?3) AS runs, sum(queued_at >= ?3 AND status IN ('failed', 'stoppedLoop', 'interrupted')) AS failed, min(queued_at) AS oldest
  FROM runs WHERE seq > ?1 AND seq <= ?2 GROUP BY automation_id`;

/** Runs since a moment, read from the newest backwards until they are older. Anew each time, because how a run ends is only known later. */
export async function countRuns(db: Database, since: string, going: () => void): Promise<Runs> {
  const found = new Map<string, { runs: number; failed: number }>();
  const ends = prepared(db, 'SELECT (SELECT min(seq) FROM runs) AS first, (SELECT max(seq) FROM runs) AS last').get();
  const first = Number(ends?.['first']);
  const pace = new Pace(500, 20_000);
  let [to, isOver] = [Number(ends?.['last']), false];
  while (to >= first && to > 0 && !isOver) {
    going();
    await pace.piece((size) => {
      for (const row of prepared(db, RUNS).all(to - size, to, since)) {
        const id = String(row['automation_id']);
        const known = found.get(id) ?? { runs: 0, failed: 0 };
        found.set(id, { runs: known.runs + Number(row['runs']), failed: known.failed + Number(row['failed']) });
        if (String(row['oldest']) < since) isOver = true;
      }
      to -= size;
    });
  }
  return found;
}
