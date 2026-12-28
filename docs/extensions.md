# Writing extensions

An extension is a screen of your own inside ShareTable: React components in TypeScript or JavaScript, styled with Tailwind. It can be a page of an interface or stand in a base beside the tables. This page has everything needed to write one. You can hand it to an AI together with what you want to have; the exact types are in `packages/extension-kit/src/typings/extension.d.ts`.

**Only people you trust should write extensions.** The code runs closed off from the network and from the rest of the app, but it reads and changes what was chosen for it with the rights of whoever opens it. Read what an AI has written before you publish it.

## Files

At most 100 files and 2 MB together, ending with .tsx, .ts, .jsx, .js, .css, .json or .svg, in folders if you like.

- `extension.json`: the name, and what the extension needs.
- `App.tsx` (or .jsx, .ts, .js): exports as default the component that people see.
- Any other files. Import them by path: `import { Task } from './Task'`. An `.svg` gives an address for `<img src>`, a `.json` its content. All `.css` files are used by themselves, in the order of their paths, without an import.

Imports reach your own files, `react` and `@sharetable/extension`. Another library can be put in as a `.js` file that is bundled already and needs nothing else. `react-dom` is not there.

## What it needs: `extension.json`

The code never names a real table or field. It names keys, and whoever adds the extension chooses which table and field each key stands for. So one extension works in many bases, and it can't reach anything that wasn't chosen.

| Part | Meaning |
|---|---|
| `name`, `description` | Shown where people choose an extension |
| `needs.tables[]` | `key`, `label`, `help`, `fields`, and `may`: any of `create`, `update`, `delete`. Without `may` it only reads |
| `fields[]` | `key`, `label`, `help`; `types`: which types of fields fit, all if left out; `many: true`: several can be chosen; `optional: true`: works without it |
| `needs.settings[]` | `key`, `label`, `help`, `default`, and `type`: `text`, `number` (with `min` and `max`), `checkbox`, `choice` (with `choices: [{ value, label }]`) or `color` (like `#17614a`) |

Keys begin with a small letter and have only letters and digits. Types of fields: text, longText, number, currency, percent, duration, rating, checkbox, singleSelect, multiSelect, date, dateTime, singleUser, multiUser, attachment, url, email, phone, link, lookup, rollup, count, formula, autonumber, createdTime, modifiedTime, createdBy, modifiedBy.

## What it can use: `@sharetable/extension`

| Name | What it does |
|---|---|
| `useRecords(table, { filter, sort, search, limit })` | Gives `{ records, isLoading, error, hasMore, loadMore, total }` and stays up to date by itself, also when others change something |
| `useCreate(table)` | `await create({ title: 'New' })` gives the id; with a list of values a list of ids |
| `useUpdate(table)` | `await update(record.id, { done: true })`, or a list of `{ id, fields }` |
| `useDelete(table)` | `await remove(record.id)`, or a list of ids |
| `may(table, 'update', field)` | Whether the person may do this here. Hide or disable what is not allowed |
| `useTable(table)`, `useField(table, key)`, `useFields(table, key)` | Names, types and options of what was chosen. `useField` gives null when nobody has chosen one, `useFields` is for keys with `many` |
| `useSettings()`, `usePerson()`, `useTheme()` | The settings of this place, `{ id, name }` of the person, `'light'` or `'dark'` |
| `openRecord(table, id)` | Opens the record in the app |
| `filesOf(record, field)` | The files in a field as a list of `{ id, filename, type, size }`, also in a lookup |
| `<FilePreview record={record} field="files" file={file} className="h-32" />` | A small picture of a file, or a tile with its kind. Give it a height |
| `useFilePreview({ record, field, file })` | The same as `{ address, isLoading, error }` for an `<img>` of your own |
| `openFile({ record, field, file })` | Shows the file large in the app, where people can download it |
| `<CellValue record={record} field="due" />`, `textOf(field, value)` | Draws the value of any field as the app does; the same as text |
| `Button`, `Input`, `Select`, `Dialog` | Plain parts that look like the app. `Button` has `look="main"`, `"plain"`, `"quiet"` or `"danger"`, `Input` and `Select` a `label` |

**Values** are in `record.fields` by key. Where several fields were chosen for a key, take the `handle` that `useFields` gives.

| Field | Reading | Writing |
|---|---|---|
| Text, address, email, phone | text or null | text |
| Number, currency, rating | number or null | number |
| Percent, duration | 0.5 is 50 %; seconds | the same |
| Checkbox | true or null | true or false |
| Date; date with time | `'2026-12-25'`; `'2026-12-25T09:00:00.000Z'` | the same |
| One option; several | `{ id, name, color }`; a list | the `id`; a list of ids |
| One person; several | `{ id, name }`; a list | the `id`; a list of ids |
| Links | list of `{ id, name }` | list of ids of records |
| Files | list of `{ id, filename, type, size }`, see below | not possible |
| Formula and others that are worked out | the result | not possible |

null empties a cell. A change fails with an `Error` whose message can be shown as it is.

**Conditions** are a list, which means all of them, or `{ match: 'any', items: [...] }`, and these inside each other. Which operators fit which field stands in the types. For dates: `{ field: 'due', operator: 'lt', value: { mode: 'today' } }`, `{ mode: 'daysFromNow', days: 7 }`, `{ mode: 'exactDate', date: '2026-12-25' }`, and with `isWithin`: `{ mode: 'thisWeek' }` or `{ mode: 'nextDays', days: 14 }`. For the person: `{ field: 'owner', operator: 'is', value: { actor: 'currentUser' } }`. Let the server filter and sort: a list has 100 records at first and at most 5000.

## Files

```tsx
{filesOf(project, 'files').map((file) => (
  <button key={file.id} onClick={() => openFile({ record: project, field: 'files', file })}>
    <FilePreview record={project} field="files" file={file} className="h-32 w-32" />
  </button>
))}
```

The code never gets a file or its address. The app fetches it with the rights of the person, draws a picture of at most 640 pixels and hands in that: pictures (PNG, JPEG, GIF, WebP, AVIF), the first page of a PDF, the beginning of a text. Office files, SVG, HTML, videos, files over 25 MB and pictures over 60 million pixels have none, and `FilePreview` shows their kind instead.

- Only files of records that stand in an open `useRecords` list. If a record leaves the list, its files are gone too.
- Three are drawn at once, and at most 60 in ten seconds; more wait. `FilePreview` asks only for what comes near the screen, so prefer it to the hook in long lists.
- `openFile` is for a click. More than five openings in ten seconds end the extension, as with `openRecord`.
- Files can't be added by code. `openRecord` opens the record in the app; there people can add files if the place lets them change the field.

## By link

A page can be shared by link, and then people without an account see the extension. **They can only look**, and the code can find that out beforehand:

- `may(…)` is false for every table, change and field, and `useField(…).editable` too. Hide buttons and forms then. An extension that asks `may` anyway, as above, needs nothing more.
- `usePerson()` has an empty name and an empty ID. A condition with `currentUser` finds nothing.
- `openRecord` does nothing, and every change fails.
- `FilePreview` and `openFile` work. Addresses of files end after some minutes there; the app takes care of that.
- Lists are asked for anew once a minute instead of at once.
- Everybody with the link can read the code and the settings.

## Styles

Write classes of Tailwind 4 into the code. They have to be there as whole words: `on ? 'bg-red-600' : 'bg-green-600'` works, `'bg-' + color` doesn't. In a `.css` file you can use `@theme`, `@utility`, `@layer`, `@apply` and `@custom-variant`. `dark:` follows the app. Plugins and settings that are programs (`@plugin`, `@config`), other `@import` and `url(https://…)` are refused.

## What isn't possible

- **Network.** No fetch, no pictures, fonts or scripts from elsewhere. Put pictures in as `.svg` or `data:`. Fetching from other services is for scripts in automations.
- **Links to other pages**, new windows, `alert`, downloads, printing, the clipboard by code. A click on such a link is stopped.
- **Storage** in the browser. Keep things in a table or in settings.
- **The content of files**: only a small preview, see above.
- Forms work with `onSubmit` as long as they have a button with `type="submit"`.
- Very many changes at once are sent slowly, about 40 messages a second with up to 50 records each. Hand in a list instead of calling in a loop.

Mistakes are shown in the extension with file and line, and whoever can edit it sees them in the app too.

## A complete example

Open tasks of the next days: tick one off, open it, or add a new one.

`extension.json`

```json
{
  "name": "Due soon",
  "description": "Open tasks of the next days. Tick one off, move it, or add a new one.",
  "needs": {
    "tables": [
      {
        "key": "tasks",
        "label": "Tasks",
        "help": "The table with one record for each task",
        "fields": [
          { "key": "title", "label": "Title", "types": ["text", "formula"] },
          { "key": "due", "label": "Due on", "types": ["date"] },
          { "key": "done", "label": "Done", "types": ["checkbox"] },
          { "key": "columns", "label": "More to show", "many": true, "optional": true }
        ],
        "may": ["create", "update"]
      }
    ],
    "settings": [
      { "key": "days", "label": "How many days ahead", "type": "number", "default": 14, "min": 1, "max": 90 },
      { "key": "accent", "label": "Colour", "type": "color", "default": "#17614a" }
    ]
  }
}
```

`App.tsx`

```tsx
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
```

`Task.tsx`

```tsx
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
```

`NewTask.tsx`

```tsx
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
```

`styles.css`

```css
@import "tailwindcss";

@theme {
  --radius-card: 0.75rem;
}
@layer components {
  .card { @apply rounded-card border border-black/10 bg-black/3 p-3 dark:border-white/15 dark:bg-white/5; }
}
```
