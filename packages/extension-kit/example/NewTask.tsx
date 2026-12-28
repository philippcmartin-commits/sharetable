import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Dialog, Input, useCreate } from '@sharetable/extension';

export function NewTask({ onClose }: { onClose: () => void }) {
  const create = useCreate('tasks');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [problem, setProblem] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    try { await create({ title, due: due || null }); onClose(); } catch (error) { setProblem((error as Error).message); }
  }
  return (
    <Dialog title="New task" onClose={onClose}>
      <form className="grid gap-3" onSubmit={save}>
        <Input label="Title" required value={title} onChange={(event) => setTitle(event.target.value)} />
        <Input label="Due on" type="date" value={due} onChange={(event) => setDue(event.target.value)} />
        {problem && <p role="alert">{problem}</p>}
        <Button type="submit" look="main">Add</Button>
      </form>
    </Dialog>
  );
}
