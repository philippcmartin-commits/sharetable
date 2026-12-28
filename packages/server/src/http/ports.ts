import type { AccessService, Actor, Id } from '@sharetable/shared';

/** What the HTTP layer needs from the parts below it. Given in when the server is built, so tests can replace each one. */
export interface SignedIn {
  actor: Extract<Actor, { kind: 'user' }>;
  /** The password was entered within the last 10 minutes. */ confirmed: boolean;
  /** A second factor is required and not set up yet. Then only the routes for setting it up work. */ mustSetUpSecondFactor: boolean;
}
export interface Ports {
  access: Pick<AccessService, 'can' | 'canGrant' | 'table'>;
  /** null: unknown, ended or expired. */ session(secret: string): SignedIn | null;
  /** Of a session that this request has shown already. */ sessionAgain(id: Id<'session'>): SignedIn | null;
  csrfMatches(sessionSecret: string, token: string): boolean;
  token(secret: string): Extract<Actor, { kind: 'token' }> | null;
  /** null: does not exist or is in the trash. */ baseOf(tableId: Id<'table'>): Id<'base'> | null;
  /** null as above. */ baseOfInterface(interfaceId: Id<'interface'>): Id<'base'> | null;
  /** null as above. Its interface can be in the trash; ask for the base of that. */ interfaceOf(pageId: Id<'page'>): Id<'interface'> | null;
  audit(entry: AuditEntry): void;
  /** Every transaction that `work` opens saves `companion` too, or nothing. */ together<T>(companion: Companion, work: () => T): T;
  log(entry: LogEntry): void;
  now(): number;
}
export interface Companion { /** Called last inside each transaction. */ save(): void; /** After its COMMIT. */ committed(): void }
export interface AuditEntry { action: string; userId: Id<'user'> | null; targetId: string | null; address: string; details: Record<string, unknown> }
/** Never holds a body, a path with secrets, or a cell value. `notWritten`: instead of a request, how many more there were in this minute, by status. */
export interface LogEntry { at: string; requestId: string; route: string; status: number; ms: number; userId: Id<'user'> | null; error?: string; notWritten?: Record<string, number> }
