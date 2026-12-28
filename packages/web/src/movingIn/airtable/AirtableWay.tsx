import { useState } from 'react';
import type { AirtableBases, AirtableLook } from '@sharetable/shared';
import type { WayProps } from '../MovingIn.tsx';
import { ownTimeZone } from '../NewBase.tsx';
import { starterFor } from '../starting.ts';
import { useHeld } from '../useHeld.ts';
import { BaseStep } from './BaseStep.tsx';
import { LookStep } from './LookStep.tsx';
import type { Wanted } from './LookStep.tsx';
import { TokenStep } from './TokenStep.tsx';

/** A base out of Airtable. The token is in the state of this screen and in the requests, and nowhere else. */
export function AirtableWay({ workspaceId, isShown, onBack, onStarted }: WayProps) {
  const [step, setStep] = useState<'token' | 'base' | 'look'>('token');
  const [token, setToken] = useState('');
  /** What Airtable said about this token, also at a later step: it can be deleted or lose a right in between. */
  const [refused, setRefused] = useState<string | null>(null);
  const [bases, setBases] = useState<AirtableBases['bases']>([]);
  const [baseId, setBaseId] = useState<string | null>(null);
  const [look, setLook] = useState<AirtableLook | null>(null);
  const [wanted, setWanted] = useState<Wanted>(() => ({ name: '', timeZone: ownTimeZone(), comments: true }));
  const [start] = useState(() => starterFor(workspaceId));
  useHeld(token !== '');
  const refuse = (message: string): void => { setRefused(message); setStep('token'); };
  const common = { workspaceId, isShown, token, onRefused: refuse };

  if (step === 'token') {
    return (
      <TokenStep {...common} refused={refused} onToken={(next) => { setToken(next); setRefused(null); }} onBack={onBack}
        onBases={(found) => {
          setBases(found);
          if (!found.some(({ id }) => id === baseId)) setBaseId(found.length === 1 ? found[0]?.id ?? null : null);
          setStep('base');
        }} />
    );
  }
  if (step === 'base' || !look) {
    return (
      <BaseStep {...common} bases={bases} baseId={baseId} timeZone={wanted.timeZone} onBase={setBaseId} onBack={() => { setStep('token'); }}
        onLook={(found) => {
          // What was entered for the same base stays.
          if (look?.base.id !== found.base.id) setWanted((before) => ({ ...before, name: found.base.name.trim().slice(0, 255), comments: true }));
          setLook(found);
          setStep('look');
        }} />
    );
  }
  return <LookStep {...common} start={start} look={look} wanted={wanted} onWanted={setWanted} onBack={() => { setStep('base'); }} onStarted={onStarted} />;
}
