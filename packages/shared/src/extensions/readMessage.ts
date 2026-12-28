import { isShallow } from '../model/depth.ts';
import { MAX_CONDITIONS, MAX_FILTER_DEPTH } from '../model/filterGroups.ts';
import { OPERATORS } from '../model/operators.ts';
import { FRAME_LIMITS } from './messages.ts';
import type { FromFrame } from './messages.ts';

/*
 * By hand and not with zod, because the app loads this and zod is too large for it (`tools/check-web.ts`). Each check says what a value is allowed to be;
 * an object with one property more than its check names is refused.
 */
type Check = (value: unknown) => boolean;
const text = (most: number, least = 0): Check => (value) => typeof value === 'string' && value.length >= least && value.length <= most;
const like = (pattern: RegExp): Check => (value) => typeof value === 'string' && pattern.test(value);
const oneOf = (...values: readonly unknown[]): Check => (value) => values.includes(value);
const whole = (most: number, least = 0): Check => (value) => Number.isSafeInteger(value) && (value as number) >= least && (value as number) <= most;
const orNull = (check: Check): Check => (value) => value === null || check(value);
const list = (check: Check, most: number, least = 0): Check => (value) => Array.isArray(value) && value.length >= least && value.length <= most && value.every(check);
const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const having = (parts: Record<string, Check>, maybe: Record<string, Check> = {}): Check => (value) => isPlain(value)
  && Object.entries(parts).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]))
  && Object.entries(value).every(([key, part]) => Object.hasOwn(parts, key) || (Object.hasOwn(maybe, key) && maybe[key]?.(part) === true));

const number = whole(1_000_000_000);
const tableKey = like(/^[a-z][A-Za-z0-9]{0,39}$/);
const handle = like(/^[a-z][A-Za-z0-9]{0,39}(?:\/\d{1,3})?$/);
const record = like(/^rec[A-Za-z0-9]{14}$/);
const file = like(/^att[A-Za-z0-9]{14}$/);
/** What a cell or a condition can be compared with. What fits the field is the server's to say. */
const value: Check = (one) => one !== undefined && isShallow(one, 6);
const cells: Check = (one) => isPlain(one) && Object.keys(one).length <= 200 && Object.entries(one).every(([key, part]) => handle(key) && value(part));

const condition = having({ field: handle, operator: oneOf(...OPERATORS) }, { value });
const group = (depth: number): Check => having({ match: oneOf('all', 'any'), items: list((item) => condition(item) || (depth < MAX_FILTER_DEPTH && group(depth + 1)(item)), 100) });
const conditionsIn = (item: unknown): number => (isPlain(item) && Array.isArray(item['items']) ? item['items'].reduce<number>((sum, one) => sum + conditionsIn(one), 0) : 1);
const filter: Check = (one) => group(1)(one) && conditionsIn(one) <= MAX_CONDITIONS;
const query = having({
  filter: orNull(filter), sort: list(having({ field: handle, direction: oneOf('asc', 'desc') }), 10), search: text(200), limit: whole(FRAME_LIMITS.records, 1),
});

const ask = { ask: number, table: tableKey };
const { changed } = FRAME_LIMITS;
const MESSAGES: { [K in FromFrame['kind']]: Check } = {
  shown: having({ kind: text(20) }),
  alive: having({ kind: text(20) }),
  trouble: having({ kind: text(20), text: text(FRAME_LIMITS.trouble), file: orNull(text(200)), line: orNull(whole(10_000_000)) }),
  watch: having({ kind: text(20), list: number, table: tableKey, query }),
  leave: having({ kind: text(20), list: number }),
  open: having({ kind: text(20), table: tableKey, record }),
  openFile: having({ kind: text(20), table: tableKey, record, field: handle, file }),
  picture: having({ kind: text(20), ...ask, record, field: handle, file }),
  create: having({ kind: text(20), ...ask, records: list(cells, changed, 1) }),
  update: having({ kind: text(20), ...ask, records: list(having({ id: record, fields: cells }), changed, 1) }),
  delete: having({ kind: text(20), ...ask, ids: list(record, changed, 1) }),
};

/** null: this is none of our messages, so whatever sent it isn't our frame. */
export function readFrameMessage(data: unknown): FromFrame | null {
  if (typeof data !== 'string' || data.length > FRAME_LIMITS.message) return null;
  let said: unknown;
  try { said = JSON.parse(data); } catch { return null; }
  if (!isPlain(said) || typeof said['kind'] !== 'string' || !Object.hasOwn(MESSAGES, said['kind'])) return null;
  return MESSAGES[said['kind'] as FromFrame['kind']](said) ? said as unknown as FromFrame : null;
}
