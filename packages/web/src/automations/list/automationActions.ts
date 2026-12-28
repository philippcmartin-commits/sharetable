import { t } from '@sharetable/shared';
import type { AutomationSummary, AutomationView, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { say, tell } from '../../parts/Toasts.tsx';
import { copySteps } from '../draft/newStep.ts';
import { withoutLockedSecrets } from '../draft/scripts.ts';

type AutomationId = Id<'automation'>;
const at = (baseId: Id<'base'>, automationId: AutomationId) => ({ params: { baseId, automationId } });
export const readAutomation = (baseId: Id<'base'>, id: AutomationId): Promise<AutomationView> => call('readAutomation', at(baseId, id));
export const create = (baseId: Id<'base'>, name: string, section: string): Promise<AutomationView> => call('createAutomation', { params: { baseId }, body: { name, section } });
export const describe = (baseId: Id<'base'>, id: AutomationId, next: { name?: string; description?: string; section?: string;
  parallelRuns?: number }): Promise<AutomationView> => call('updateAutomation', { ...at(baseId, id), body: next });
export const move = (baseId: Id<'base'>, id: AutomationId, before: AutomationId | null, section?: string): Promise<unknown> => call('moveAutomation', { ...at(baseId, id),
  body: { before, ...(section === undefined ? {} : { section }) } });
/** `ifRevision`: exactly what is on the screen, and not what somebody else has saved in this moment. */
export const publish = (baseId: Id<'base'>, { id, revision }: AutomationView, andSwitchOn: boolean): Promise<AutomationView> => call('publishAutomation', { ...at(baseId, id),
  body: { ifRevision: revision, andSwitchOn } });
export const switchState = (baseId: Id<'base'>, { id }: Pick<AutomationSummary, 'id'>, on: boolean): Promise<AutomationView> => call('switchAutomation', { ...at(baseId, id), body: { on } });
/** The draft with steps of its own, switched off. `isWhole`: false if its scripts have lost secrets that aren't shared with this person. */
export async function duplicate(baseId: Id<'base'>, id: AutomationId, name: string): Promise<{ id: AutomationId; isWhole: boolean }> {
  const { description, section, draft, lockedScripts } = await readAutomation(baseId, id);
  const own = withoutLockedSecrets(draft, lockedScripts);
  const made = await call('createAutomation', { params: { baseId }, body: { name, description, section, draft: { ...own, steps: copySteps(own.steps) } } });
  return { id: made.id, isWhole: own === draft };
}
export async function remove(baseId: Id<'base'>, { id, name, state }: Pick<AutomationSummary, 'id' | 'name' | 'state'>, onBack: () => void): Promise<void> {
  await call('removeAutomation', at(baseId, id));
  say(state === 'off' ? t('"{name}" is in the trash.', { name }) : t('"{name}" is in the trash and doesn\'t run any more.', { name }), { action: { label: t('Undo'), run: () => {
    tell(call('restore', { params: { baseId }, body: { id } }).then(() => { say(state === 'off' ? t('"{name}" is back.', { name }) : t('"{name}" is back, and switched off.', { name })); onBack(); }));
  } } });
}
