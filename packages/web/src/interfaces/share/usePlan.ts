import { useEffect, useRef, useState } from 'react';
import type { BodyOf, Id, PlanAnswer } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';

const PAUSE_MS = 250;
/** What somebody would see with this plan, as the server works it out. `isCurrent`: it is about the plan that is on the screen now. null: nothing to ask. */
export function usePlan(baseId: Id<'base'>, interfaceId: Id<'interface'>, plan: BodyOf<'planSharing'> | null): { answer: PlanAnswer | null; error: string | null; isCurrent: boolean } {
  const key = plan ? JSON.stringify(plan) : '';
  const [known, setKnown] = useState<{ key: string; answer: PlanAnswer | null; error: string | null }>({ key: '', answer: null, error: null });
  const latest = useRef(plan);
  latest.current = plan;
  useEffect(() => {
    if (key === '') return;
    let isOver = false;
    const timer = setTimeout(() => {
      call('planSharing', { params: { baseId, interfaceId }, body: latest.current! }).then(
        (answer) => { if (!isOver) setKnown({ key, answer, error: null }); },
        (error: unknown) => { if (!isOver) setKnown((before) => ({ key, answer: before.answer, error: messageOf(error) })); },
      );
    }, PAUSE_MS);
    return () => { isOver = true; clearTimeout(timer); };
  }, [key, baseId, interfaceId]);
  return { answer: plan ? known.answer : null, error: plan ? known.error : null, isCurrent: known.key === key && known.error === null };
}
