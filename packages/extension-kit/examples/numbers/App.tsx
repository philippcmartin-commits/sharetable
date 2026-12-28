import { textOf, useField, useRecords, useSettings } from '@sharetable/extension';

const format = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

export default function App() {
  const { title, order, color } = useSettings<{ title: string; order: string; color: string }>();
  const group = useField('rows', 'group');
  const { records, isLoading, error, hasMore, total } = useRecords('rows', { limit: 5000 });
  if (error) return <p role="alert" className="p-4">{error}</p>;

  const sums = new Map<string, number>();
  for (const row of records) {
    const name = (group && textOf(group, row.fields.group)) || 'Without a group';
    const amount = typeof row.fields.amount === 'number' ? row.fields.amount : 0;
    sums.set(name, (sums.get(name) ?? 0) + amount);
  }
  const bars = [...sums].sort(([name, sum], [otherName, otherSum]) => (order === 'name' ? name.localeCompare(otherName) : otherSum - sum));
  const largest = Math.max(1, ...bars.map(([, sum]) => sum));
  const all = bars.reduce((sum, [, one]) => sum + one, 0);
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4">
      <header>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-3xl font-semibold tabular-nums">{isLoading ? '…' : format.format(all)}</p>
        {hasMore && <p className="text-sm opacity-70">Only the first {records.length} of {total ?? 'many'} records are added up.</p>}
      </header>
      <ul className="grid gap-2">
        {bars.map(([name, sum]) => (
          <li key={name} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3">
            <span className="truncate">{name}</span>
            <span className="h-5 rounded-sm bg-black/5 dark:bg-white/10"><span className="block h-full rounded-sm" style={{ width: `${Math.max(0, (sum / largest) * 100)}%`, background: color }} /></span>
            <span className="text-right tabular-nums">{format.format(sum)}</span>
          </li>
        ))}
      </ul>
      {!isLoading && bars.length === 0 && <p>There are no records.</p>}
    </main>
  );
}
