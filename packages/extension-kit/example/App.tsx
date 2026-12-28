import { useState } from 'react';
import { Button, may, useRecords, useSettings } from '@sharetable/extension';
import { NewTask } from './NewTask';
import { Task } from './Task';

export default function App() {
  const { days, accent } = useSettings<{ days: number; accent: string }>();
  const [isAdding, setIsAdding] = useState(false);
  const { records, isLoading, error, hasMore, loadMore, total } = useRecords('tasks', {
    filter: [{ field: 'done', operator: 'is', value: false }, { field: 'due', operator: 'isWithin', value: { mode: 'nextDays', days } }],
    sort: 'due',
    limit: 50,
  });

  return (
    <main className="mx-auto grid max-w-2xl gap-3 p-4">
      <header className="flex items-center justify-between border-b-4 pb-2" style={{ borderColor: accent }}>
        <h1 className="text-lg font-semibold">Due in the next {days} days{total !== null && ` (${total})`}</h1>
        {may('tasks', 'create') && <Button look="main" onClick={() => setIsAdding(true)}>New task</Button>}
      </header>
      {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
      {!isLoading && !error && records.length === 0 && <p>Nothing is due. Enjoy your day.</p>}
      <ul className="grid gap-2">{records.map((task) => <Task key={task.id} task={task} />)}</ul>
      {hasMore && <Button onClick={loadMore}>Show more</Button>}
      {isAdding && <NewTask onClose={() => setIsAdding(false)} />}
    </main>
  );
}
