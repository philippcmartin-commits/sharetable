import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { useLoad } from '../parts/useLoad.ts';
import { readUses } from './actions.ts';
import { Notices } from './field/LossReview.tsx';

const UNKNOWN = [t('It could not be checked what uses this.')];
/** `isKnown`: until then nobody should delete it, because the warning may still be on its way. */
export function useUses(baseId: Id<'base'>, id: Id<'table'> | Id<'field'>): { warnings: readonly string[]; isKnown: boolean } {
  const loaded = useLoad(`uses-${id}`, () => readUses(baseId, id));
  return { warnings: loaded.state === 'failed' ? UNKNOWN : loaded.data ?? [], isKnown: loaded.state !== 'loading' };
}
export const Uses = ({ warnings }: { warnings: readonly string[] }) => <div role="status"><Notices warnings={warnings} /></div>;
