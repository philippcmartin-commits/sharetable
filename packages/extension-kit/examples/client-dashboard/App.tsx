import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Select, useRecords, useSettings } from '@sharetable/extension';
import { Decided, Waiting } from './Reviews';
import { Projects } from './Projects';
import { Wishes } from './Wishes';

export default function App() {
  const { greeting, accent } = useSettings<{ greeting: string; accent: string }>();
  // The rules for records decide what comes here: a client gets one record, somebody of the team gets all.
  const { records: clients, isLoading, error } = useRecords('clients', { sort: 'name', limit: 500 });
  const [chosen, setChosen] = useState('');
  const client = clients.find(({ id }) => id === chosen) ?? clients[0];

  if (error) return <p role="alert" className="p-6">{error}</p>;
  if (!client) return isLoading ? <p role="status" className="p-6 opacity-70">One moment…</p> : <p className="p-6">There is nothing here for you yet. Please ask whoever sent you here.</p>;
  return (
    <main className="mx-auto grid max-w-5xl gap-8 px-4 py-6 sm:px-6 sm:py-8" style={{ '--own': accent } as CSSProperties}>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b-4 border-own pb-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">{[greeting, client.fields.name].filter(Boolean).join(' ')}</h1>
        {clients.length > 1 && <Select label="Look at it for" value={client.id} onChange={(event) => setChosen(event.target.value)} options={clients.map(({ id, fields }) => ({ value: id, label: String(fields.name ?? 'Without a name') }))} />}
      </header>
      {/* Another client is another page: nothing that somebody has begun to write stays. */}
      <div key={client.id} className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-8"><Waiting client={client.id} /><Projects client={client.id} /></div>
        <div className="grid gap-8"><Wishes client={client.id} /><Decided client={client.id} /></div>
      </div>
    </main>
  );
}
