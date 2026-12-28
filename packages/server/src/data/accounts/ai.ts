import type { AiConnection as Shown, AiUse, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

interface AiCallRow { tokenId: Id<'token'>; tokenName: string; userId: Id<'user'>; /** undefined: this call didn't say. */ program: string | null | undefined; at: string; calls: number }

type AiConnection = Omit<Shown, 'reach'>;
/** Use of tokens by programs with an AI, and what these are told about a base. `since`: the first day that counts, like "2026-12-01". */
export function aiTables(db: Database) {
  const connect = db.prepare(`INSERT INTO ai_connections (token_id, token_name, user_id, program, last_at) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (token_id) DO UPDATE SET token_name = ?2, last_at = ?5, program = CASE WHEN ?6 THEN ?4 ELSE program END`);
  const count = db.prepare('INSERT INTO ai_calls (token_id, day, calls) VALUES (?1, ?2, ?3) ON CONFLICT (token_id, day) DO UPDATE SET calls = calls + ?3');
  const CALLS = '(SELECT coalesce(sum(n.calls), 0) FROM ai_calls n WHERE n.token_id = c.token_id AND n.day >= ?1) AS calls';
  const all = db.prepare(`SELECT c.*, u.name AS owner, EXISTS (SELECT 1 FROM api_tokens t WHERE t.id = c.token_id) AS there, ${CALLS}
    FROM ai_connections c JOIN users u ON u.id = c.user_id WHERE c.last_at >= ?1 ORDER BY c.last_at DESC, c.token_id`);
  const ofUser = db.prepare(`SELECT c.*, ${CALLS} FROM ai_connections c WHERE c.last_at >= ?1 AND c.user_id = ?2`);
  const removeOldCalls = db.prepare('DELETE FROM ai_calls WHERE day < ?');
  const removeOld = db.prepare('DELETE FROM ai_connections WHERE last_at < ?');
  const instructions = db.prepare('SELECT text FROM base_ai_instructions WHERE base_id = ?');
  const setInstructions = db.prepare('INSERT INTO base_ai_instructions (base_id, text) VALUES (?, ?) ON CONFLICT (base_id) DO UPDATE SET text = excluded.text');
  const removeInstructions = db.prepare('DELETE FROM base_ai_instructions WHERE base_id = ?');
  const useIn = (row: Record<string, unknown>): AiUse => ({ program: row['program'] as string | null, lastAt: String(row['last_at']), calls: Number(row['calls']) });
  return {
    used({ tokenId, tokenName, userId, program, at, calls }: AiCallRow): void {
      connect.run(tokenId, tokenName, userId, program ?? null, at, program === undefined ? 0 : 1);
      if (calls > 0) count.run(tokenId, at.slice(0, 10), calls);
    },
    connections: (since: string): AiConnection[] => all.all(since).map((row) => ({
      tokenId: row['token_id'] as Id<'token'>, tokenName: String(row['token_name']), isThere: row['there'] === 1, owner: { id: row['user_id'] as Id<'user'>, name: String(row['owner']) }, ...useIn(row),
    })),
    useOf: (userId: Id<'user'>, since: string): Map<Id<'token'>, AiUse> => new Map(ofUser.all(since, userId).map((row) => [row['token_id'] as Id<'token'>, useIn(row)])),
    removeOld(since: string): void { removeOldCalls.run(since); removeOld.run(since); },
    /** Empty: nobody has written any. */ instructionsOf: (baseId: Id<'base'>): string => String(instructions.get(baseId)?.['text'] ?? ''),
    setInstructions(baseId: Id<'base'>, text: string): void { if (text === '') removeInstructions.run(baseId); else setInstructions.run(baseId, text); },
  };
}
