import { phrase } from '@sharetable/shared';
import type { MoveProblem, Said } from '@sharetable/shared';
import { SaidError } from '../../language/said.ts';
import { WebProblem } from '../web/problem.ts';

/** `address`: it leads nowhere useful. `ownNetwork`: somebody has to allow it first. `gone`: a table or the whole interface isn't there. */
type BaserowTrouble = 'address' | 'ownNetwork' | 'refused' | 'gone' | 'unreachable' | 'broken';
const ENDS: Readonly<Record<BaserowTrouble, MoveProblem>> = { address: 'unreachable', ownNetwork: 'ownNetwork', refused: 'refused', gone: 'gone', unreachable: 'unreachable', broken: 'broken' };

/** Reading Baserow came to nothing. The sentence is for the person who wants to import, and never has anything in it that Baserow sent. */
export class BaserowProblem extends SaidError {
  readonly kind: BaserowTrouble;
  constructor(kind: BaserowTrouble, said: Said) { super(said); this.name = 'BaserowProblem'; this.kind = kind; }
  /** How a move ends because of it. */ get why(): MoveProblem { return ENDS[this.kind]; }

  /** Anything else stays as it is, such as the end of a move. */
  static from(error: unknown): unknown {
    if (!(error instanceof WebProblem)) return error;
    switch (error.kind) {
      case 'refused': return new BaserowProblem('ownNetwork', phrase('This server is in your own network, or its address does not begin with https://. Somebody who manages the settings of this installation can allow it'));
      case 'certificate': return new BaserowProblem('address', phrase('The certificate of this server is not valid, so nobody can tell whose it is'));
      case 'broken': case 'tooLarge': return new BaserowProblem('broken', phrase('This server does not answer like Baserow'));
      default: return new BaserowProblem('unreachable', phrase('This server does not answer. Try again later, or look at the address'));
    }
  }
}
