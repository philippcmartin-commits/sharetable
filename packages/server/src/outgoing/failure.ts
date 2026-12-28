/** `refused`: the address may not be reached, whatever happens. `tooLarge`: more than allowed. `other`: it can go well another time. */
type FailureKind = 'refused' | 'tooLarge' | 'other';
/** A request to another server that was refused or went wrong. The message is written for scripts and their authors. Everybody else goes by the kind. */
export class OutgoingFailure extends Error {
  readonly kind: FailureKind;
  constructor(message: string, kind: FailureKind = 'other') { super(message); this.kind = kind; }
}
