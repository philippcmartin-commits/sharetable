import { ENGLISH, spoken } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

/** Every error the API returns. The status belongs to the code, so a route can't pick a wrong one. */
const API_ERRORS = {
  invalidRequest: 400, invalidValue: 422, notSignedIn: 401, passwordNeeded: 401, secondFactorNeeded: 401, wrongCsrfToken: 403,
  notAllowed: 403, notFound: 404, tooSlow: 408, conflict: 409, alreadyRunning: 409, idempotencyMismatch: 409, tooLarge: 413, wrongFileType: 415,
  tooManyRequests: 429, readLimitReached: 429, serverError: 500, busy: 503,
} as const;
export type ApiErrorCode = keyof typeof API_ERRORS;

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode; message: string;
    /** Place of the problem in the request, for example ["records", 3, "fields", "Status"]. After "formula" comes the first wrong character, counted from 0. */ path?: (string | number)[];
    /** Seconds. Also sent as the Retry-After header. */ retryAfter?: number;
    /** For serverError: find the entry in the server log with this. No other internals are sent. */ requestId?: string;
  };
}

/**
 * Something the user may not see is answered with notFound, exactly like something that does not exist.
 * notAllowed is only for objects the user can see but not change.
 */
export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly path: (string | number)[] | undefined;
  readonly retryAfter: number | undefined;
  /** For whoever gets it, in their language. `message` is always English: for programs, the log and tests. */ readonly said: Said;
  constructor(code: ApiErrorCode, said: Said, extra: { path?: (string | number)[]; retryAfter?: number } = {}) {
    super(spoken(said, ENGLISH));
    this.said = said;
    this.name = 'AppError';
    this.code = code;
    this.path = extra.path;
    this.retryAfter = extra.retryAfter;
  }
  get status(): number { return API_ERRORS[this.code]; }
}
