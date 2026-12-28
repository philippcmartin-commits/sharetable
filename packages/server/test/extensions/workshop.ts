import type { ExtensionDraft, ExtensionPlaceView, Id } from '@sharetable/shared';
import { snapshotOffice } from '../moving/snapshotOffice.ts';
import { source } from '../pages/studio.ts';

type ExtensionId = Id<'extension'>;
/** What the invented extension asks for: a table with a title, and if there is one a number. */
export const TASKS = {
  key: 'tasks', label: 'Tasks', may: ['update'], fields: [{ key: 'title', label: 'Title', types: ['text'] }, { key: 'effort', label: 'Effort', types: ['number'], optional: true }],
};
export const COLOUR = { key: 'colour', label: 'Colour', type: 'choice', choices: [{ value: 'red', label: 'Red' }, { value: 'blue', label: 'Blue' }] };
export const filesWith = (needs: object, code = 'export default () => null;') => [{ path: 'extension.json', text: JSON.stringify({ name: 'Board', description: 'For builders', needs }) }, { path: 'App.tsx', text: code }];

/** The studio, and Ada, who writes extensions in its workspace. */
export async function workshop() {
  const s = await snapshotOffice();
  const written = `/workspaces/${s.workspaceId}/extensions`;
  const extensionAt = (id: string) => `${written}/${id}`;
  const places = `${s.inBase}/extension-places`;
  const read = (id: string, who = 'ada'): Promise<ExtensionDraft> => s.must(who, 'GET', extensionAt(id));
  const save = async (id: string, files: object, who = 'ada'): Promise<ExtensionDraft> => s.must(who, 'PATCH', extensionAt(id), { files, ifRevision: (await read(id)).revision });
  const release = async (id: string, files: object, note = ''): Promise<ExtensionDraft> => s.must('ada', 'POST', `${extensionAt(id)}/publish`, { ifRevision: (await save(id, files)).revision, note });
  /** The one table as the extension wants it. */
  const wants = (more: object = {}, fields: Record<string, string[]> = { title: [s.name] }) => ({ key: 'tasks', source: source(s.tasks, Object.values(fields).flat() as Id<'field'>[], more), fields });
  const use = (extensionId: string | null, sources: object[] = [wants()], more: object = {}) => ({ extensionId, version: 1 as number | string, sources, settings: {}, ...more });
  return {
    ...s, written, extensionAt, places, readExtension: read, saveFiles: save, release, wants, use,
    /** Published once. */
    async extension(needs: object = { tables: [TASKS], settings: [COLOUR] }, name = 'Board', code?: string): Promise<ExtensionId> {
      const { id } = await s.must('ada', 'POST', written, { name });
      await release(id, filesWith(needs, code));
      return id;
    },
    extensionPage: (extensionId: string | null, sources?: object[], more?: object) => ({ type: 'extension', description: '', ...use(extensionId, sources, more) }),
    async place(chosen: object, name = 'Board'): Promise<Id<'extensionPlace'>> { return (await s.must('ada', 'POST', places, { name, use: chosen })).id; },
    look: (id: string, who = 'ada', inside = places): Promise<ExtensionPlaceView> => s.must(who, 'GET', `${inside}/${id}`),
    /** Another workspace of Ada's, with a base. */
    async elsewhere(): Promise<{ workspaceId: string; baseId: string }> {
      const workspaceId = (await s.must('ada', 'POST', '/workspaces', { name: 'Other studio' })).id as string;
      return { workspaceId, baseId: (await s.must('ada', 'POST', `/workspaces/${workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id };
    },
  };
}
export type Workshop = Awaited<ReturnType<typeof workshop>>;
