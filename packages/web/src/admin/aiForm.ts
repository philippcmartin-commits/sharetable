import { t } from '@sharetable/shared';
import type { AiGroup, AiSettings } from '@sharetable/shared';

type AiSwitch = 'isOn' | AiGroup;
export type AiSwitches = Record<AiSwitch, boolean>;
/** Only the switches that somebody moved. */
export type AiDrafts = Partial<AiSwitches>;
type Saved = Pick<AiSettings, 'isOn' | 'groups'>;

const savedSwitches = ({ isOn, groups }: Saved): AiSwitches => ({ isOn, ...groups });
const NAMES: readonly AiSwitch[] = ['isOn', 'read', 'records', 'structure', 'automations', 'publishing', 'scripts'];

/** What the form shows. Scripts stand in automations, so without that group theirs is off, whatever is saved. */
export function shownSwitches(saved: Saved, drafts: AiDrafts): AiSwitches {
  const all = { ...savedSwitches(saved), ...drafts };
  return { ...all, scripts: all.scripts && all.automations };
}
/** Only what differs is sent, so nothing else that somebody changed meanwhile is written back. null: nothing to save. */
export function switchChanges(saved: Saved, drafts: AiDrafts): { isOn?: boolean; groups?: Partial<AiSettings['groups']> } | null {
  const before = savedSwitches(saved);
  if (!NAMES.some((name) => drafts[name] !== undefined && drafts[name] !== before[name])) return null;
  const { isOn, ...groups } = shownSwitches(saved, drafts);
  const changed = Object.fromEntries(Object.entries(groups).filter(([name, value]) => before[name as AiGroup] !== value));
  return { ...(isOn === before.isOn ? {} : { isOn }), ...(Object.keys(changed).length > 0 ? { groups: changed } : {}) };
}
/** Whether something else than what was sent is another one now. */
export function othersChanged(seen: Saved, drafts: AiDrafts, now: Saved): boolean {
  const [expected, is] = [{ ...savedSwitches(seen), ...flat(switchChanges(seen, drafts)) }, savedSwitches(now)];
  return NAMES.some((name) => expected[name] !== is[name]);
}
const flat = (changes: ReturnType<typeof switchChanges>): AiDrafts => ({ ...(changes?.isOn === undefined ? {} : { isOn: changes.isOn }), ...changes?.groups });

/** What a group is worth beside the others as they stand in the form. */
export function groupNote(group: AiGroup, { read, automations, publishing }: AiSwitches): string | null {
  if (group === 'read' && !read) return t('Without this an AI can’t find anything, so the other groups are of little use.');
  if (group === 'publishing' && publishing && !automations) return t('While “Automations” is off, this counts for pages only.');
  if (group === 'scripts' && !automations) return t('Only possible together with “Automations”.');
  return null;
}
