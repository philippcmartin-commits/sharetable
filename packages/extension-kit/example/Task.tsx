import { useState } from 'react';
import { CellValue, may, openRecord, useFields, useUpdate } from '@sharetable/extension';
import type { RecordItem } from '@sharetable/extension';

export function Task({ task }: { task: RecordItem }) {
  const update = useUpdate('tasks');
  const columns = useFields('tasks', 'columns');
  const [problem, setProblem] = useState('');

  async function finish() {
    try { await update(task.id, { done: true }); } catch (error) { setProblem((error as Error).message); }
  }
  return (
    <li className="card flex items-start gap-3">
      <input type="checkbox" className="mt-1" aria-label={`Done: ${task.fields.title}`} checked={task.fields.done === true} disabled={!may('tasks', 'update', 'done')} onChange={finish} />
      <div className="grid flex-1 gap-1">
        <button className="text-left font-medium hover:underline" onClick={() => openRecord('tasks', task.id)}>{task.fields.title || 'Without a title'}</button>
        <dl className="flex flex-wrap gap-x-4 text-sm opacity-80">
          {columns.map((field) => <div key={field.handle} className="flex gap-1"><dt>{field.name}:</dt><dd><CellValue record={task} field={field.handle} /></dd></div>)}
        </dl>
        {problem && <p role="alert">{problem}</p>}
      </div>
      <CellValue record={task} field="due" />
    </li>
  );
}
