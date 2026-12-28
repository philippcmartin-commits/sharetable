import type { OutgoingFailure } from '../../../outgoing/failure.ts';
import { StepFailure } from '../../running/failures.ts';

/** A request of a script that was refused or went wrong. The message is for the script and its author. */
export class FetchFailure extends StepFailure {
  static from = ({ message }: OutgoingFailure): FetchFailure => new FetchFailure(message);
}
