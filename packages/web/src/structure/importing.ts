import { lazy } from 'react';
import type { ComponentType } from 'react';
import type { BaseDescription, Id } from '@sharetable/shared';

/** `tableId` null: the file becomes a new table. */
interface ImportDialogProps { base: BaseDescription; tableId: Id<'table'> | null; onClose: () => void }
/** Vite looks for the file while it builds. As long as it isn't there the list is empty, and the menu doesn't offer it. */
const [load] = Object.values(import.meta.glob<{ ImportDialog: ComponentType<ImportDialogProps> }>('../importing/ImportDialog.tsx'));
export const ImportDialog = load ? lazy(() => load().then((file) => ({ default: file.ImportDialog }))) : null;
