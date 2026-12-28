/**
 * Why it didn't work, for the audit log and for what an admin reads. `address`: may not be reached, or is no HTTPS. `answer`: something else than expected came back.
 * `issuer`: the metadata belong to another one. `method`: it takes no client secret. `code`: it didn't give a token. `token`: the ID token failed a check, and `check` says which.
 */
type ProviderReason = 'address' | 'unreachable' | 'certificate' | 'tooLarge' | 'answer' | 'issuer' | 'method' | 'code' | 'token';
export type TokenCheck = 'form' | 'algorithm' | 'key' | 'signature' | 'issuer' | 'audience' | 'party' | 'expired' | 'issuedAt' | 'notYet' | 'nonce' | 'subject';

/** Something between us and the provider. It never has a part of an answer in it, and no code, token or secret. */
export class ProviderProblem extends Error {
  readonly reason: ProviderReason;
  readonly check: TokenCheck | null;
  constructor(reason: ProviderReason, check: TokenCheck | null = null) { super(check ? `${reason}: ${check}` : reason); this.reason = reason; this.check = check; }
}
