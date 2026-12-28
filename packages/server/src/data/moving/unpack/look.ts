import { newId } from '@sharetable/shared';
import type { LeftOut, Parcel } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { Leftovers } from '../parcel/left.ts';
import { Renewal } from '../parcel/renew.ts';
import { settleStructure } from './structure.ts';

/** What unpacking would say about the tables and fields of this parcel, together with what the parcel says itself. Nothing is written. */
export async function lookAtStructure(db: Database, parcel: Parcel): Promise<{ left: LeftOut[]; more: number }> {
  const left = new Leftovers();
  for (const one of parcel.left) left.add(one);
  await settleStructure(db, { id: newId('base'), timeZone: parcel.base.timeZone }, parcel, new Renewal(), left);
  return { left: left.entries, more: left.more };
}
