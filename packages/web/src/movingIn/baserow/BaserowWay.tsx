import { useState } from 'react';
import type { BaserowLook } from '@sharetable/shared';
import type { WayProps } from '../MovingIn.tsx';
import { ownTimeZone } from '../NewBase.tsx';
import { starterFor } from '../starting.ts';
import { useHeld } from '../useHeld.ts';
import { NOTHING_ENTERED } from './baserowTexts.ts';
import type { Entered } from './baserowTexts.ts';
import { DatabaseStep } from './DatabaseStep.tsx';
import { LoginStep } from './LoginStep.tsx';
import { LookStep } from './LookStep.tsx';
import type { Wanted } from './LookStep.tsx';

/** `at`: which part of the first step the server refused. */
export interface Refused { at: 'address' | 'login'; message: string }

/** A database out of Baserow. The login is in the state of this screen and in the requests, and nowhere else. */
export function BaserowWay({ workspaceId, isShown, onBack, onStarted }: WayProps) {
  const [step, setStep] = useState<'login' | 'database' | 'look'>('login');
  const [entered, setEntered] = useState<Entered>(NOTHING_ENTERED);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [databases, setDatabases] = useState<BaserowLook['databases']>([]);
  const [databaseId, setDatabaseId] = useState<number | null>(null);
  const [look, setLook] = useState<NonNullable<BaserowLook['database']> | null>(null);
  const [wanted, setWanted] = useState<Wanted>(() => ({ name: '', timeZone: ownTimeZone(), matchPeople: true, hosts: {} }));
  const [start] = useState(() => starterFor(workspaceId));
  useHeld(entered.address !== '' || entered.token !== '' || entered.password !== '');
  const common = { workspaceId, isShown, entered, onRefused: (next: Refused): void => { setRefused(next); setStep('login'); } };

  if (step === 'login') {
    return (
      <LoginStep {...common} refused={refused} onEntered={(next) => { setEntered(next); setRefused(null); }} onBack={onBack}
        onDatabases={(found) => {
          setDatabases(found);
          if (!found.some(({ id }) => id === databaseId)) setDatabaseId(found.length === 1 ? found[0]?.id ?? null : null);
          setStep('database');
        }} />
    );
  }
  if (step === 'database' || !look) {
    return (
      <DatabaseStep {...common} databases={databases} databaseId={databaseId} onDatabase={setDatabaseId} onBack={() => { setStep('login'); }}
        onLook={(found) => {
          // What was entered for the same database stays.
          if (look?.id !== found.id || look.name !== found.name) setWanted((before) => ({ ...before, name: found.name.trim().slice(0, 255), hosts: {} }));
          setLook(found);
          setStep('look');
        }} />
    );
  }
  return <LookStep {...common} start={start} look={look} wanted={wanted} onWanted={setWanted} onBack={() => { setStep('database'); }} onStarted={onStarted} />;
}
