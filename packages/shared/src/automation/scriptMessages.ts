import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import { SCRIPT_MOST } from './runs.ts';
import type { FromRunner, ScriptCallName, ScriptCalls } from './scriptProtocol.ts';

const NAMES = ['selectRecords', 'createRecords', 'updateRecords', 'deleteRecords', 'fetch'] as const satisfies readonly ScriptCallName[];
const place = z.int().nullable();
/** What the server accepts from a runner, which can send anything. Only the outside. What a call asks for is checked when it is carried out, and a mistake there is an answer to the script. */
const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready') }),
  z.object({ type: z.literal('call'), call: z.int().min(0), name: z.enum(NAMES), ask: z.unknown() }),
  z.object({ type: z.literal('log'), level: z.enum(['log', 'info', 'warn', 'error']), text: z.string() }),
  z.object({ type: z.literal('output'), key: z.string(), value: z.unknown() }),
  z.object({ type: z.literal('done'), error: z.object({ name: z.string(), message: z.string(), line: place, column: place }).nullable() }),
]);
export type RunnerMessage = z.infer<typeof messageSchema>;
/** Fails to compile if the messages here and in `scriptProtocol.ts` are no longer the same kinds. */
type SameKinds = FromRunner['type'] extends RunnerMessage['type'] ? RunnerMessage['type'] extends FromRunner['type'] ? true : never : never;
const sameKinds: SameKinds = true;

/** null: this is no message. */
export function readMessage(line: string): RunnerMessage | null {
  try { return sameKinds && (messageSchema.safeParse(JSON.parse(line)).data ?? null); } catch { return null; }
}

const tableId = idSchema('table');
const fields = z.record(idSchema('field'), z.unknown());
/** Of one table. Far more than anybody has. */
const MANY = 5000;
/** For the inside of each call. */
export const SCRIPT_ASKS: { [N in ScriptCallName]: z.ZodType<ScriptCalls[N]['ask']> } = {
  selectRecords: z.object({
    tableId, viewId: idSchema('view').optional(), fieldIds: z.array(idSchema('field')).max(MANY), recordIds: z.array(idSchema('record')).max(SCRIPT_MOST.recordIds).optional(),
    sorts: z.array(z.object({ fieldId: idSchema('field'), direction: z.enum(['asc', 'desc']) })).max(50).optional(),
  }) as z.ZodType<ScriptCalls['selectRecords']['ask']>,
  createRecords: z.object({ tableId, records: z.array(fields) }),
  updateRecords: z.object({ tableId, records: z.array(z.object({ id: idSchema('record'), fields })) }),
  deleteRecords: z.object({ tableId, recordIds: z.array(idSchema('record')) }),
  fetch: z.object({
    url: z.string().max(100_000), method: z.string().max(100), headers: z.array(z.tuple([z.string(), z.string()])).max(1000), bodyBase64: z.string().nullable(), redirect: z.enum(['follow', 'error', 'manual']),
  }),
};
