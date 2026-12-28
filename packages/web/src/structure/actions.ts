import { t } from '@sharetable/shared';
import type { BaseDescription, BodyInput, FieldDescription, Id, TableDescription, ViewDescription } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { say, tell } from '../parts/Toasts.tsx';
import { askBeforeOpening } from '../state/openQuestion.ts';
import { basePlace, goTo } from '../state/place.ts';
import { loadBase, loadWorkspaces } from '../state/places.ts';
import { restoreMessages } from '../trash/restoreMessages.ts';
import { draftOf, requestOf } from './field/fieldDraft.ts';
import { copyName } from './freeName.ts';
import { newOptionId } from './settings/optionList.ts';
import { withoutGone } from '../table/viewFields.ts';

const TRIES = 20;
const sayTrashed = (baseId: Id<'base'>, id: Id<'table'> | Id<'field'> | Id<'view'>, name: string): void => {
  say(t('"{name}" is in the trash.', { name }), { action: { label: t('Undo'), run: () => { tell(askBeforeOpening((open) => call('restore', { params: { baseId }, body: { id, open: open as Id<'table'>[] } })).then(async (answer) => {
    await loadBase();
    for (const message of restoreMessages(name, answer)) say(message);
  })); } } });
};

/** What stops working when this is deleted, in sentences from the server: it also knows automations that this person can't see. */
export const readUses = (baseId: Id<'base'>, id: Id<'table'> | Id<'field'> | Id<'view'>): Promise<string[]> => call('readUses', { params: { baseId }, query: { id } }).then(({ warnings }) => warnings);
export async function removeField(baseId: Id<'base'>, { id, tableId, name }: FieldDescription): Promise<void> {
  await call('removeField', { params: { baseId, tableId, fieldId: id } });
  await loadBase();
  sayTrashed(baseId, id, name);
}
/** The server copies the settings together with the values, as they are at one moment. */
export async function duplicateWithValues(baseId: Id<'base'>, { id: fieldId, tableId, name }: FieldDescription): Promise<Id<'field'>> {
  const topic = `copy-${fieldId}`;
  // In a large table it takes a few seconds.
  const slow = setTimeout(() => { say(t('"{name}" is being copied with its values.', { name }), { topic }); }, 800);
  try {
    const { id, warnings } = await call('duplicateField', { params: { baseId, tableId, fieldId }, body: {} });
    await loadBase();
    say(t('"{name}" is copied with its values.', { name }), { topic });
    for (const warning of warnings) say(warning);
    return id;
  } finally { clearTimeout(slow); }
}
/** Only the settings. Options get IDs of their own. */
export async function duplicateField(baseId: Id<'base'>, table: TableDescription, field: FieldDescription): Promise<Id<'field'>> {
  const draft = draftOf(field);
  if (draft.type === 'singleSelect' || draft.type === 'multiSelect') {
    const fresh = new Map(draft.options.options.map(({ id }) => [id as string, newOptionId()]));
    draft.options = { options: draft.options.options.map((option) => ({ ...option, id: fresh.get(option.id)! })) };
    if (draft.default?.is === 'value') draft.default = { is: 'value', value: Array.isArray(draft.default.value) ? draft.default.value.map((id) => fresh.get(id)) : fresh.get(String(draft.default.value)) };
  }
  const taken = table.fields.map(({ name }) => name);
  for (let tries = 1; ; tries += 1) {
    const name = copyName(field.name, taken);
    try {
      const { id, warnings } = await call('createField', { params: { baseId, tableId: table.id }, body: { ...requestOf(draft), name } });
      await loadBase();
      say(t('"{name}" has the same settings and no values yet.', { name }));
      for (const warning of warnings) say(warning);
      return id;
    } catch (error) {
      // Someone who doesn't see all fields can't know that the name is taken.
      if (!(error instanceof ApiError) || error.code !== 'conflict' || !error.path.includes('name') || tries >= TRIES) throw error;
      taken.push(name);
    }
  }
}
/** `before` null: to the end. */
export async function movePlace(baseId: Id<'base'>, ...[id, before]: [Id<'table'>, Id<'table'> | null] | [Id<'view'>, Id<'view'> | null]): Promise<void> {
  await call('movePlace', { params: { baseId }, body: { id, before } as BodyInput<'movePlace'> });
  await loadBase();
}
export async function removeTable(baseId: Id<'base'>, { id, name }: TableDescription): Promise<void> {
  await call('removeTable', { params: { baseId, tableId: id } });
  await loadBase();
  sayTrashed(baseId, id, name);
}
export async function removeBase({ id, name }: BaseDescription): Promise<void> {
  await call('removeBase', { params: { baseId: id } });
  goTo({ page: 'home' });
  await loadWorkspaces();
  say(t('"{name}" is in the trash.', { name }), { action: { label: t('Undo'), run: () => { tell(call('restorePlace', { body: { id } }).then(loadWorkspaces)); } } });
}

type ViewInput = BodyInput<'createView'>;
/** Only what is around the view. What it shows stays as it is on the server, also when somebody else is changing it. */
export async function changeView(baseId: Id<'base'>, table: TableDescription, view: ViewDescription, changes: Partial<Pick<ViewInput, 'name' | 'personal' | 'locked'>>): Promise<void> {
  await call('updateView', { params: { baseId, tableId: table.id, viewId: view.id }, body: changes });
  await loadBase();
}
export async function createView(baseId: Id<'base'>, tableId: Id<'table'>, body: ViewInput): Promise<void> {
  const { id } = await call('createView', { params: { baseId, tableId }, body });
  await loadBase();
  goTo(basePlace(baseId, { tableId, viewId: id }));
}
export async function duplicateView(baseId: Id<'base'>, table: TableDescription, view: ViewDescription, mayShare: boolean): Promise<void> {
  if (!view.config) return;
  const personal = view.personal || !mayShare;
  const config = withoutGone(view.config, table.fields);
  await createView(baseId, table.id, {
    name: copyName(view.name, table.views.map(({ name }) => name)), personal, locked: false,
    // That others see a view in spite of a field they can't see is decided anew for each view.
    config: config.type === 'form' ? config : { ...config, mayReveal: false },
  });
}
export async function removeView(baseId: Id<'base'>, table: TableDescription, { id, name }: ViewDescription): Promise<void> {
  await call('removeView', { params: { baseId, tableId: table.id, viewId: id } });
  await loadBase();
  sayTrashed(baseId, id, name);
}
