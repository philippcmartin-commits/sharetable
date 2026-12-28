import { CellValue, textOf, useField, useRecords } from '@sharetable/extension';
import type { RecordItem } from '@sharetable/extension';
import { Files, of, Section } from './parts';

export function Projects({ client }: { client: string }) {
  const hasDate = useField('projects', 'due') !== null;
  const list = useRecords('projects', { filter: [of(client)], sort: hasDate ? 'due' : 'name', limit: 50 });
  return (
    <Section title="Your projects" list={list} empty="No project has been started yet.">
      <ul className="grid gap-4">{list.records.map((project) => <Project key={project.id} project={project} />)}</ul>
    </Section>
  );
}

function Project({ project }: { project: RecordItem }) {
  const { state, due, news } = project.fields;
  return (
    <li className="card grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="min-w-0 font-semibold wrap-anywhere">{project.fields.name || 'Without a name'}</h3>
        {state && <CellValue record={project} field="state" />}
      </div>
      <Progress project={project} />
      {news && <p className="whitespace-pre-wrap wrap-anywhere">{news}</p>}
      {due && <p className="text-sm opacity-75">Done by <CellValue record={project} field="due" /></p>}
      <Files record={project} field="files" />
    </li>
  );
}

/** Shows only what stands in the field. Without a value there is no bar, because nobody knows. */
function Progress({ project }: { project: RecordItem }) {
  const field = useField('projects', 'progress');
  const value: unknown = project.fields.progress;
  if (!field || typeof value !== 'number') return null;
  const text = textOf(field, value);
  // Of a percentage 0.5 is half, of every other number 50. A formula says which one it is only by how it is written.
  const percent = Math.min(100, Math.max(0, text.endsWith('%') ? value * 100 : value));
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-label={`Progress of ${project.fields.name}`} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} className="h-2 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
        <div className="h-full rounded-full bg-own" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-sm tabular-nums">{text.endsWith('%') ? text : `${text} %`}</span>
    </div>
  );
}
