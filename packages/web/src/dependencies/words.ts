import { t } from '@toastable/shared';
import type { AutomationRole, AutomationState, DependencyKind, ExtensionRole, FieldAccess, FieldRole, InVersions, PageRole, SyncRole } from '@toastable/shared';

/*
 * What stands on a line under the name. "It" is the field that was asked about. Each text is whole and never put together from parts, because
 * other languages build their sentences in another way.
 */
export const GROUP_NAMES: Readonly<Record<DependencyKind, string>> = {
  table: t('Tables'), field: t('Fields'), view: t('Views and forms'), page: t('Pages of interfaces'), automation: t('Automations'), sync: t('Syncs'), extension: t('Extensions'), rule: t('Access rules'),
};
export const NAMES_RECORDS = t('Names its records with it');
/** Another field does this with it. */
export const FIELD_USES: Readonly<Record<FieldRole, string>> = {
  formula: t('Has it in its formula'), link: t('Follows this link'), target: t('Shows its values'), condition: t('Has it in its conditions'), watched: t('Watches it for changes'),
  linkedName: t('Shows it as the name of linked records'), otherSide: t('Is the other side of this link'), followedNames: t('Links the names in it'),
};
/** It does this with another field. */
export const USES_FIELD: Readonly<Record<FieldRole, string>> = {
  formula: t('Stands in the formula'), link: t('Is the link that is followed'), target: t('Brings the values'), condition: t('Stands in the conditions'), watched: t('Is watched for changes'),
  linkedName: t('Names the linked records'), otherSide: t('Is the other side of this link'), followedNames: t('Brings the names that are linked'),
};
/** Views, forms and pages. */
export const LOOKS: Readonly<Record<PageRole, string>> = {
  showing: t('Decides by it whether another field is shown'),
  condition: t('Filters by it'), sort: t('Sorts by it'), group: t('Groups by it'), color: t('Takes its colours from it'), stack: t('Makes its stacks from it'), cover: t('Shows it as the cover'),
  start: t('Takes the first day from it'), end: t('Takes the last day from it'),
  question: t('Asks for it'), filledIn: t('Fills it in without asking'), questionCondition: t('Decides by it what is asked'), choices: t('Decides by it which records can be chosen'),
    openLink: t('Is open to others by a link, and uses it there'),
  shown: t('Shows it'), unseen: t('Has it in its list without showing it'), userFilter: t('Lets people filter by it'), measure: t('Calculates with it'),
  chartGroup: t('Groups its chart by it'), chartSplit: t('Splits its chart by it'), button: t('Has it in the address of a button'), extension: t('Gives it to its extension'),
};
export const AUTOMATION_USES: Readonly<Record<AutomationRole, string>> = {
  trigger: t('Waits for it'), triggerCondition: t('Has it in its conditions'), condition: t('Decides by it what happens next'), search: t('Searches by it'), write: t('Writes into it'),
    uniqueKey: t('Looks by it for a record that is there already'),
  sort: t('Sorts by it'), value: t('Takes its value'), script: t('Has its ID in the code'), scriptName: t('Has its name in quotes in the code'),
};
/** Of a draft that doesn't say yet what starts it. */
export const NO_START = t('Start');
export const STARTED_BY_BUTTON = t('Is started by this button');
/** By where the field is and what the other side does. */
export const SYNC_USES = {
  source: { usedBy: { synced: t('Gets its values from here'), condition: t('Goes by it to choose the records'), linkedName: t('Shows it as the name of linked records') }, uses: t('Changes made there come back here') },
  copy: { usedBy: t('Takes over the changes made here'), uses: { synced: t('Is where the values come from'), condition: t('Goes by it to choose the records'), linkedName: t('Brings the names of linked records') } },
} as const satisfies { source: { usedBy: Record<SyncRole, string>; uses: string }; copy: { usedBy: string; uses: Record<SyncRole, string> } };
export const EXTENSION_USES: Readonly<Record<ExtensionRole, string>> = { field: t('Works with it'), condition: t('Filters by it'), sort: t('Sorts by it') };
export const ruleUses = (access: FieldAccess | null): string => {
  switch (access) {
    case null: return t('Which records they see depends on it');
    case 'hidden': return t('Can’t see it');
    case 'readOnly': return t('Can see it and not change it');
    case 'editable': return t('Can change it');
  }
};
export const VERSIONS: Readonly<Record<InVersions, string>> = { published: t('Published'), draft: t('Draft'), both: t('Published and draft') };
/** Nothing is said of an automation that is on. */
export const STATES: Readonly<Record<AutomationState, string | null>> = { on: null, off: t('Switched off'), pausedLoop: t('Paused, ran too often') };
