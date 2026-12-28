import { extensionManifestSchema } from '@sharetable/shared';
import type { ExtensionManifest } from '@sharetable/shared';

/** What an extension asks for, with everything filled in as the server does it. */
export const needs = (tables: object[], settings: object[] = []): ExtensionManifest => extensionManifestSchema.parse({ name: 'Board', needs: { tables, settings } });
export const TASKS = { key: 'tasks', label: 'Tasks', may: ['create', 'update'], fields: [{ key: 'title', label: 'Title', types: ['text'] }, { key: 'hours', label: 'Effort', types: ['number'] }, { key: 'secret', label: 'Notes', optional: true }] };
