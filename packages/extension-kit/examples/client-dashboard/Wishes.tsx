import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, CellValue, Input, may, useCreate, useField, useRecords } from '@sharetable/extension';
import { of, Problem, Section, TextArea } from './parts';

export function Wishes({ client }: { client: string }) {
  const list = useRecords('wishes', { filter: [of(client)], limit: 20 });
  const canWish = may('wishes', 'create');
  return (
    <Section title={canWish ? 'Your wishes' : 'Wishes'} list={list} empty={canWish ? 'You have not sent a wish yet.' : 'There are no wishes yet.'}>
      {canWish && <NewWish client={client} />}
      <ul className="grid gap-2">
        {list.records.map((wish) => (
          <li key={wish.id} className="card flex flex-wrap items-baseline justify-between gap-2">
            <span className="min-w-0 wrap-anywhere">{wish.fields.title || 'Without a title'}</span>
            {wish.fields.state && <CellValue record={wish} field="state" />}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function NewWish({ client }: { client: string }) {
  const create = useCreate('wishes');
  const hasDetails = useField('wishes', 'details')?.editable ?? false;
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');

  async function send(event: FormEvent) {
    event.preventDefault();
    if (isBusy || !title.trim()) return;
    setIsBusy(true);
    setProblem('');
    setSaid('');
    try {
      // The client belongs to it. Without it the rules would not let them see their own wish, and it would be refused.
      await create({ title: title.trim(), client: [client], details: hasDetails && details.trim() ? details.trim() : undefined });
      setTitle('');
      setDetails('');
      setSaid('Thank you, we have your wish.');
    } catch (error) { setProblem((error as Error).message); }
    setIsBusy(false);
  }
  return (
    <form className="card grid gap-3" onSubmit={send}>
      <Input label="What would you like?" required maxLength={200} value={title} onChange={(event) => { setTitle(event.target.value); setSaid(''); }} />
      {hasDetails && <TextArea label="More about it" maxLength={5000} value={details} onChange={(event) => setDetails(event.target.value)} />}
      {problem && <Problem>{problem}</Problem>}
      <Button type="submit" look="main" disabled={isBusy}>Send</Button>
      <p role="status" className="text-sm empty:hidden">{said}</p>
    </form>
  );
}
