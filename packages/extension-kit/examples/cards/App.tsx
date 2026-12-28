import { useState } from 'react';
import { CellValue, Input, Select, may, openRecord, useField, useFields, useRecords, useSettings, useUpdate } from '@sharetable/extension';
import type { Option, RecordItem } from '@sharetable/extension';

export default function App() {
  const { isNarrow } = useSettings<{ isNarrow: boolean }>();
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState('');
  const state = useField('items', 'state');
  const update = useUpdate('items');
  const { records, error, isLoading, hasMore, loadMore } = useRecords('items', { search, sort: 'title', limit: 500 });
  if (!state) return <p className="p-4">Choose a field for the state in the settings.</p>;

  async function move(id: string, option: string) {
    setProblem('');
    try { await update(id, { state: option || null }); } catch (failed) { setProblem((failed as Error).message); }
  }
  const optionOf = (item: RecordItem) => (item.fields.state as Option | null)?.id ?? '';
  const columns = [...state.options, { id: '', name: 'Without a state', color: '' }];
  return (
    <main className="grid gap-3 p-4">
      <Input type="search" label="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
      {(error || problem) && <p role="alert" className="text-red-700 dark:text-red-300">{error || problem}</p>}
      <div className="flex items-start gap-3 overflow-x-auto pb-2" aria-busy={isLoading}>
        {columns.map((column) => {
          const cards = records.filter((item) => optionOf(item) === column.id);
          if (column.id === '' && cards.length === 0) return null;
          return (
            <section key={column.id} className={`${isNarrow ? 'w-52' : 'w-72'} grid shrink-0 gap-2 rounded-lg bg-black/5 p-2 dark:bg-white/10`}>
              <h2 className="px-1 font-semibold">{column.name} ({cards.length})</h2>
              {cards.map((item) => <Card key={item.id} item={item} state={column.id} options={state.options} onMove={(option) => move(item.id, option)} />)}
            </section>
          );
        })}
      </div>
      {hasMore && <button className="justify-self-start underline" onClick={loadMore}>Show more</button>}
    </main>
  );
}

function Card({ item, state, options, onMove }: { item: RecordItem; state: string; options: Option[]; onMove: (option: string) => void }) {
  const details = useFields('items', 'details');
  const title = item.fields.title || 'Without a title';
  return (
    <article className="grid gap-2 rounded-md border border-black/10 bg-white p-3 dark:border-white/15 dark:bg-neutral-900">
      <button className="text-left font-medium hover:underline" onClick={() => openRecord('items', item.id)}>{title}</button>
      {details.map((field) => <div key={field.handle} className="text-sm"><span className="opacity-70">{field.name}: </span><CellValue record={item} field={field.handle} /></div>)}
      {may('items', 'update', 'state') && (
        <Select aria-label={`State of ${title}`} value={state} onChange={(event) => onMove(event.target.value)}
          options={[...(state === '' ? [{ value: '', label: 'Move to…' }] : []), ...options.map(({ id, name }) => ({ value: id, label: name }))]} />
      )}
    </article>
  );
}
