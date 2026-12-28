import { cutShort, DEPENDENCY_LIMITS, numbersOf } from '@sharetable/shared';
import type { AutomationDraft, AutomationRole, AutomationSpot, AutomationState, DependencyItem, DraftStep, DraftTrigger, Id, InVersions } from '@sharetable/shared';
import { namesOneOf } from '../automations/scripts.ts';
import { prepared } from '../memory/statements.ts';
import { Roles } from './roles.ts';
import { namedInText } from './uses.ts';
import type { Asking, FieldId, Part, Use } from './uses.ts';

/** With the version that runs, and as text: most of them name none of the wanted fields. */
const AUTOMATIONS = `SELECT a.id, a.name, a.state, a.draft, v.definition FROM automations a LEFT JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
  WHERE a.base_id = ? AND a.deleted_at IS NULL ORDER BY a.position, a.id`;
type Place = Omit<AutomationSpot, 'role' | 'versions'> & { roles: Roles<AutomationRole>; step: DraftStep | null };

interface Stored { id: Id<'automation'>; name: string; state: AutomationState; draft: string; /** null: never published. */ live: string | null }
const read = new WeakMap<Asking, Stored[]>();
/** Once for each request. */
function storedIn(asking: Asking): Stored[] {
  const known = read.get(asking);
  if (known) return known;
  const found = prepared(asking.db, AUTOMATIONS).all(asking.schema.id).map((row): Stored => ({
    id: row['id'] as Id<'automation'>, name: String(row['name']), state: row['state'] as AutomationState, draft: String(row['draft']), live: row['definition'] === null ? null : String(row['definition']),
  }));
  read.set(asking, found);
  return found;
}
const isTold = ({ may, schema }: Asking): boolean => may('automation.edit', { level: 'base', id: schema.id });
const namesOf = ({ draft, live }: Stored, wanted: ReadonlySet<FieldId>): Set<FieldId> => new Set([...namedInText(draft, wanted), ...namedInText(live, wanted)]);

/** By ID, also in the code of a script. A button uses the automation that it starts. */
export const automationUses: Part = (asking, wanted) => {
  const automations = storedIn(asking);
  const byText = automations.flatMap((one): Use[] => {
    const named = namesOf(one, wanted);
    if (named.size === 0) return [];
    const versions = versionsOf(one);
    return [...named].flatMap((fieldId) => useOf(asking, one, fieldId, spotsOf(versions, ({ roles }) => roles.of(fieldId))));
  });
  const byButton = [...wanted].flatMap((fieldId): Use[] => {
    const field = asking.schema.fields.get(fieldId);
    if (field?.type !== 'button' || field.options.automationId === null) return [];
    const started = automations.find(({ id }) => id === field.options.automationId);
    const item: DependencyItem | null = started && isTold(asking) ? { kind: 'automation', id: started.id, name: started.name, state: started.state, versions: started.live === null ? 'draft' : 'published', spots: [] } : null;
    return [{ fieldId, way: 'uses', kind: 'automation', item }];
  });
  return [...byText, ...byButton];
};
/** By a name in quotes in a script, which can also mean something else. Not said of an automation that surely uses the field. */
export const scriptGuesses: Part = (asking, wanted) => storedIn(asking).flatMap((one): Use[] => {
  if (!hasIn(one, '"runScript"')) return [];
  const sure = namesOf(one, wanted);
  const names = [...wanted].flatMap((id) => { const field = sure.has(id) ? undefined : asking.schema.fields.get(id); return field && hasIn(one, longestPart(field.name)) ? [field] : []; });
  if (names.length === 0) return [];
  const versions = versionsOf(one);
  return names.flatMap(({ id: fieldId, name }) => {
    const spots = spotsOf(versions, ({ step }) => (step?.type === 'runScript' && namesOneOf(step, [name]) ? ['scriptName'] : []));
    return useOf(asking, one, fieldId, spots).map((use) => ({ ...use, isGuess: true }));
  });
});
const hasIn = ({ draft, live }: Stored, part: string): boolean => draft.includes(part) || live?.includes(part) === true;
/** Of a name, without anything that is written in another way in code or in JSON. Without it in the text, the whole name can't be there either. */
const longestPart = (name: string): string => (name.match(/[\p{L}\p{N} ]+/gu) ?? []).reduce((longest, part) => (part.length > longest.length ? part : longest), '');
function useOf(asking: Asking, { id, name, state }: Stored, fieldId: FieldId, spots: readonly AutomationSpot[]): Use[] {
  if (spots.length === 0) return [];
  return [{ fieldId, way: 'usedBy', kind: 'automation', item: isTold(asking) ? { kind: 'automation', id, name, state, versions: allVersions(spots), spots: spots.slice(0, DEPENDENCY_LIMITS.spots) } : null }];
}
interface Versions { published: readonly Place[]; draft: readonly Place[] }
function versionsOf({ draft, live }: Stored): Versions {
  const inDraft = placesIn(JSON.parse(draft) as AutomationDraft);
  return { draft: inDraft, published: live === null ? [] : live === draft ? inDraft : placesIn(JSON.parse(live) as AutomationDraft) };
}

/** A draft can have gaps and anything in them, so nothing is read here, only searched for IDs. */
function placesIn({ trigger, steps }: AutomationDraft): Place[] {
  const numbers = numbersOf(steps);
  const every = (level: readonly DraftStep[]): DraftStep[] => level.flatMap((step) => [step, ...(step.type === 'repeat' ? every(step.steps) : step.type === 'conditional' ? step.branches.flatMap((branch) => every(branch.steps)) : [])]);
  return [
    { stepId: null, number: '', type: trigger.type, description: '', roles: inTrigger(trigger), step: null },
    ...every(steps).map((step): Place => ({ stepId: step.id, number: numbers.get(step.id) ?? '', type: step.type, description: cutShort(String(step.description ?? ''), 255), roles: inStep(step), step })),
  ];
}
type Settings = Readonly<Record<string, unknown>>;
const idsIn = (part: unknown): FieldId[] => (JSON.stringify(part ?? null).match(/fld[A-Za-z0-9]{14}/g) ?? []) as FieldId[];
function inTrigger(trigger: DraftTrigger): Roles<AutomationRole> {
  const { fieldId, fieldIds, ...rest }: Settings = { ...trigger };
  return new Roles<AutomationRole>().add('trigger', ...idsIn([fieldId, fieldIds])).add('triggerCondition', ...idsIn(rest));
}
function inStep(step: DraftStep): Roles<AutomationRole> {
  // What somebody wrote about it is no use, and the steps inside are asked on their own.
  const { description: _about, steps: _inside, branches, fields, uniqueBy, by, code, ...values }: Settings = { ...step };
  const written: Settings = typeof fields === 'object' && fields !== null ? { ...fields } : {};
  const whens = Array.isArray(branches) ? branches.map((branch: Settings) => branch['when']) : [];
  return new Roles<AutomationRole>().add('write', ...idsIn(Object.keys(written))).add('uniqueKey', ...idsIn(uniqueBy)).add(step.type === 'sortList' ? 'sort' : 'search', ...idsIn(by))
    .add('condition', ...idsIn(whens)).add('script', ...idsIn(code)).add('value', ...idsIn([Object.values(written), values]));
}

/** The same place in both versions is told once, with its number and text from the draft: that is what the editor shows. */
function spotsOf({ published, draft }: Versions, rolesOf: (place: Place) => AutomationRole[]): AutomationSpot[] {
  const spots = new Map<string, AutomationSpot>();
  const go = (places: readonly Place[], versions: InVersions): void => {
    for (const place of places) for (const role of rolesOf(place)) {
      const key = `${place.stepId} ${role}`;
      const { stepId, number, type, description } = place;
      const known = spots.get(key);
      if (known) known.versions = 'both'; else spots.set(key, { role, stepId, number, type, description, versions });
    }
  };
  go(draft, 'draft');
  go(published, 'published');
  return [...spots.values()];
}
function allVersions(spots: readonly AutomationSpot[]): InVersions {
  const found = new Set(spots.map(({ versions }) => versions));
  return found.has('both') || found.size > 1 ? 'both' : [...found][0] ?? 'draft';
}
