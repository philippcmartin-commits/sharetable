import { ENGLISH, phrase, spoken } from '@sharetable/shared';
import type { Parcel, Said } from '@sharetable/shared';
import type { Leftovers } from '../../../data/moving/parcel/left.ts';
import { sentences } from '../../../language/said.ts';
import { idFor } from '../ids.ts';
import type { PlannedTable } from '../plan.ts';
import { Names, openNow, WHOLE_TRIGGER } from './names.ts';
import type { Notes } from './names.ts';
import { KEYS_LEFT_OUT, originalOf } from './original.ts';
import { configIn } from './shape.ts';
import type { AutomationThere } from './shape.ts';
import { stepsOf } from './steps.ts';
import { triggerOf } from './triggers.ts';

interface PlanningAutomations { tables: readonly PlannedTable[]; timeZone: string; now: string; left: Leftovers }

/** One automation of theirs as a draft of ours. It never runs before somebody has looked at it and published it. */
export function planAutomation(there: AutomationThere, { tables, timeZone, now, left }: PlanningAutomations): Parcel['automations'][number] | null {
  const say = (what: 'automation' | 'step', how: 'changed' | 'missing', where: Said, why: Said, given?: unknown, setting?: Said): void => {
    const { original, leftOut } = originalOf(given, setting === undefined ? '' : spoken(setting, ENGLISH));
    left.add({ where, what, how, why: leftOut ? sentences(why, KEYS_LEFT_OUT) : why, ...(original === undefined ? {} : { original }) });
  };
  const config = configIn(there.whole);
  if (!config) { say('automation', 'missing', there.name, phrase('Airtable didn’t give the steps in a form that this program can read'), there.whole); return null; }
  const names = new Names(tables, there.id, timeZone);
  const notes: Notes = [];
  const trigger = triggerOf(config.trigger, names, notes, now);
  for (const { setting, why, original } of notes) say('automation', 'changed', phrase('{automation} / Trigger', { automation: there.name }), setting === WHOLE_TRIGGER ? why : openNow(setting, why), original, setting);
  const steps = stepsOf(config.nodes, names, (name, how, why, original, setting) => { say('step', how, { text: '{automation} / {name}', values: { automation: there.name, name } }, why, original, setting); });
  if (config.hasFailureNodes) say('step', 'missing', there.name, phrase('It had steps for the case that it fails. An automation has none here'), there.whole);
  if (there.isOn) say('automation', 'changed', there.name, phrase('It was switched on there. Here it is switched off until somebody publishes it'));
  return { id: idFor('automation', there.id), name: there.name.slice(0, 2000), description: there.description.slice(0, 20_000), section: there.section.slice(0, 200), draft: { trigger, steps }, published: null, parallelRuns: 1 };
}
