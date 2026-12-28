import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Gate } from '../../gate.ts';
import type { RecordStore } from '../../records/store.ts';
import { seesWholeBase } from '../../structure/reach.ts';
import { missing } from '../../structure/request.ts';

/** A snapshot has everything, also what a rule or a role hides. The route has checked `access.manage` on the base. */
export function needWholeBase(store: RecordStore, gate: Gate, baseId: Id<'base'>): void {
  const schema = store.memory.schema(baseId);
  if (!schema) throw missing();
  if (!seesWholeBase(gate, schema)) throw new AppError('notAllowed', 'Something in this base is hidden from you. This would show it, so somebody who sees everything has to do it');
}
