import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '@sharetable/shared';

interface HashCost { memoryKib: number; passes: number; parallelism: number }
/** OWASP asks for at least 19 MiB with 2 passes. This is more than twice the memory, about 0.1 s per try. */
export const HASH_COST: HashCost = { memoryKib: 47_104, passes: 2, parallelism: 1 };

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** `stored` null: nobody has this address. Empty: the person has no password. Both take as long as a real check and are always false. */
  verify(stored: string | null, password: string): Promise<boolean>;
  /** True if it was made with another cost than today's. Then hash the password again at sign-in. */
  isOutdated(stored: string): boolean;
}

const LENGTH = 32;
/** The rest of the server needs threads and memory too. */
const AT_ONCE = 2;
const MAX_WAITING = 50;

/** Hashes in other threads, so the server keeps answering. The cost is stored with each hash, so it can be raised at any time. */
export function passwordHasher(cost: HashCost = HASH_COST): PasswordHasher {
  let running = 0;
  const waiting: (() => void)[] = [];
  async function derive(password: string, salt: Buffer, { memoryKib, passes, parallelism }: HashCost): Promise<Buffer> {
    if (running >= AT_ONCE) {
      if (waiting.length >= MAX_WAITING) throw new AppError('busy', 'The server is busy. Try again in a moment.', { retryAfter: 5 });
      await new Promise<void>((resolve) => { waiting.push(resolve); });
    } else running += 1;
    try {
      const message = Buffer.from(password.normalize('NFKC'), 'utf8');
      return await new Promise((resolve, reject) => {
        argon2('argon2id', { message, nonce: salt, memory: memoryKib, passes, parallelism, tagLength: LENGTH }, (error, key) => { if (error) reject(error); else resolve(key); });
      });
    } finally {
      // The place goes directly to the next one, so nobody can slip in between.
      const next = waiting.shift();
      if (next) next(); else running -= 1;
    }
  }
  return {
    async hash(password) {
      const salt = randomBytes(16);
      return write(cost, salt, await derive(password, salt, cost));
    },
    async verify(stored, password) {
      if (!stored) { await derive(password, randomBytes(16), cost); return false; }
      const { cost: used, salt, key } = read(stored);
      return timingSafeEqual(await derive(password, salt, used), key);
    },
    isOutdated(stored) {
      const { cost: used } = read(stored);
      return used.memoryKib !== cost.memoryKib || used.passes !== cost.passes || used.parallelism !== cost.parallelism;
    },
  };
}

/** The usual text form of Argon2 hashes. */
const write = (cost: HashCost, salt: Buffer, key: Buffer): string =>
  `$argon2id$v=19$m=${cost.memoryKib},t=${cost.passes},p=${cost.parallelism}$${plain(salt)}$${plain(key)}`;
const plain = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '');
function read(stored: string): { cost: HashCost; salt: Buffer; key: Buffer } {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/.exec(stored);
  const key = Buffer.from(match?.[5] ?? '', 'base64');
  if (!match || key.length !== LENGTH) throw new Error('Stored password hash has an unknown form');
  return { cost: { memoryKib: Number(match[1]), passes: Number(match[2]), parallelism: Number(match[3]) }, salt: Buffer.from(match[4] ?? '', 'base64'), key };
}
