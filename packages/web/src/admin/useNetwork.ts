import { useEffect, useState } from 'react';
import type { NetworkAnswer, NetworkInput } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isSettled } from './networkForm.ts';

/** Who can reach the server, and changing it. `settled`: the door is as it should be, or says why not. */
export function useNetwork(first: NetworkAnswer): { now: NetworkAnswer; settled: boolean; set: (input: NetworkInput) => Promise<NetworkAnswer> } {
  const [now, setNow] = useState(first);
  const settled = isSettled(now);
  // The server answers before it opens the door, or the answer could be lost with the old one.
  useEffect(() => {
    if (settled) return;
    const timer = setInterval(() => { call('readNetwork').then(setNow, () => { /* The next look may work. */ }); }, 500);
    return () => { clearInterval(timer); };
  }, [settled]);
  return { now, settled, async set(input) { const answer = await call('setNetwork', { body: input }); setNow(answer); return answer; } };
}
