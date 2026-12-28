/**
 * `refused`: this address is not on the list, or leads into the local network. `certificate`: nobody can tell whose server it is. `unreachable`: no usable answer for as long as
 * it was tried, also because the server asked to wait longer than that. `broken`: an answer that can't be read. `tooLarge`: more than allowed. `status`: a file was not handed out.
 */
export type WebTrouble = 'refused' | 'certificate' | 'unreachable' | 'broken' | 'tooLarge' | 'status';

/** A request to another server that led to nothing. It names the host and never the whole address, a header or a part of the answer, because those can hold secrets. */
export class WebProblem extends Error {
  readonly kind: WebTrouble;
  readonly host: string;
  /** Of the last answer, if there was one. */ readonly status: number | null;
  constructor(kind: WebTrouble, host: string, status: number | null = null) {
    super(`${host}: ${kind}${status === null ? '' : ` (${status})`}`);
    this.name = 'WebProblem';
    this.kind = kind;
    this.host = host;
    this.status = status;
  }
}

/** Worth another try. `waitMs`: as long as the server asked for. `most`: so many tries, however much time is left. */
export class Again extends Error {
  readonly problem: WebProblem;
  readonly waitMs: number | null;
  readonly most: number;
  constructor(problem: WebProblem, { waitMs = null, most = Infinity }: { waitMs?: number | null; most?: number } = {}) { super(problem.message); this.problem = problem; this.waitMs = waitMs; this.most = most; }
}
