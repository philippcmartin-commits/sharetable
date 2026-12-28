import type { ExtensionFile } from '@sharetable/shared';

export const MANIFEST = { name: 'List of tasks', needs: { tables: [{ key: 'tasks', label: 'Tasks', fields: [{ key: 'title', label: 'Title', types: ['text'] }, { key: 'columns', label: 'Columns', many: true, optional: true }], may: ['create', 'update'] }], settings: [{ key: 'accent', label: 'Colour', type: 'color' }] } };
/** An extension with these files, and a manifest and a start if they are not among them. */
export function extension(files: Record<string, string>): ExtensionFile[] {
  const all: Record<string, string> = { 'extension.json': JSON.stringify(MANIFEST), 'App.tsx': 'export default function App() { return <b className="p-4">x</b>; }', ...files };
  return Object.entries(all).map(([path, text]) => ({ path, text }));
}
