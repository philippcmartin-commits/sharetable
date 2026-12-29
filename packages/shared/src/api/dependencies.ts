import type { FieldAccess, rulePrincipalSchema } from '../access/rules.ts';
import type { DraftStep, DraftTrigger } from '../automation/draft.ts';
import type { FieldType } from '../model/fields.ts';
import type { Id } from '../model/ids.ts';
import type { PageConfig } from '../model/pages.ts';
import type { ViewConfig } from '../model/views.ts';
import type { AutomationState } from './automations.ts';
import type { SyncPlace } from './syncs.ts';

/** What hangs together with a field (decision 022). Codes, names and IDs only: the words are the app's. */
export const DEPENDENCY_LIMITS = { /** In one group. */ items: 500, /** Of one automation. */ spots: 50 } as const;

/**
 * `link`: the lookup, rollup or count follows this link. `target`: it brings the value of this field. `linkedName`: names the records that a link shows.
 * `otherSide`: the field at the other end of a link. `followedNames`: a link in a copy follows the names in it (decision 020).
 */
export type FieldRole = 'formula' | 'link' | 'target' | 'condition' | 'watched' | 'linkedName' | 'otherSide' | 'followedNames';
/** `showing`: decides whether another field is shown in the window of a record. */
export type LookRole = 'condition' | 'showing' | 'sort' | 'group' | 'color' | 'stack' | 'cover' | 'start' | 'end';
/** `filledIn`: never asked, the form writes a value there. `choices`: decides which linked records can be chosen. `openLink`: stands in the form that a link opens, as it was published. */
export type FormRole = 'question' | 'filledIn' | 'questionCondition' | 'choices' | 'openLink';
/** `unseen`: in the list of the page, but not shown. `button`: in the address that a button opens. `extension`: handed to the extension on it. */
export type PageRole = LookRole | FormRole | 'shown' | 'unseen' | 'userFilter' | 'measure' | 'chartGroup' | 'chartSplit' | 'button' | 'extension';
/** `value`: a setting takes the value of the field. `scriptName`: its name stands in quotes in the code, which can also mean something else. */
export type AutomationRole = 'trigger' | 'triggerCondition' | 'condition' | 'search' | 'write' | 'uniqueKey' | 'sort' | 'value' | 'script' | 'scriptName';
export type SyncRole = 'synced' | 'condition' | 'linkedName';
export type ExtensionRole = 'field' | 'condition' | 'sort';

/** For what has a draft and something that others use already. */
export type InVersions = 'published' | 'draft' | 'both';
/** One place in an automation. */
export interface AutomationSpot {
  role: AutomationRole; /** null: the trigger. */ stepId: Id<'step'> | null; /** As on its card, "2b.1". Empty for the trigger. */ number: string;
  type: DraftStep['type'] | DraftTrigger['type']; /** What somebody called the step. Can be empty. */ description: string; versions: InVersions;
}
interface Named<K extends 'table' | 'field' | 'interface'> { id: Id<K>; name: string }

interface DependencyItems {
  /** The field names the records of its table. */ table: Named<'table'>;
  field: Named<'field'> & { type: FieldType; table: Named<'table'>; roles: FieldRole[]; /** Going on from there, in the same direction, there is something to see. */ more: boolean };
  view: { id: Id<'view'>; name: string; type: ViewConfig['type']; table: Named<'table'>; personal: boolean; roles: (LookRole | FormRole)[] };
  page: { id: Id<'page'>; name: string; type: PageConfig['type']; interface: Named<'interface'>; versions: InVersions; /** The person may open the draft. */ mayBuild: boolean; roles: PageRole[] };
  automation: { id: Id<'automation'>; name: string; state: AutomationState; versions: InVersions; spots: AutomationSpot[] };
  /** `side`: where the asked field is. `field`: the one that belongs to it on the other side, if the person can see it. `goesBack`: changes in the copy go to the source. */
  sync: { id: Id<'sync'>; side: 'source' | 'copy'; roles: SyncRole[]; goesBack: boolean; /** null: the person can't open it, or it is gone. */ other: SyncPlace | null; field: Named<'field'> | null };
  /** A place beside the tables. */ extension: { id: Id<'extensionPlace'>; name: string; /** null: none is chosen, or it is gone. */ extension: string | null; roles: ExtensionRole[] };
  rule: {
    id: Id<'rule'>; table: Named<'table'>; who: ReturnType<typeof rulePrincipalSchema.parse>; /** Of a person, a group or a role of one's own, as long as they are there. */ whoName: string | null;
    /** null: it is a rule for records, and the field stands in its conditions. */ access: FieldAccess | null;
  };
}
export type DependencyKind = keyof DependencyItems;
export type DependencyItem = { [K in DependencyKind]: { kind: K } & DependencyItems[K] }[DependencyKind];
/** `count`: all that the person may see. `items`: the first of them. */
export type DependencyGroup = { [K in DependencyKind]: { kind: K; count: number; items: ({ kind: K } & DependencyItems[K])[]; hasMore: boolean } }[DependencyKind];
/** Groups without an item are left out. */
export interface DependencySide {
  count: number; groups: DependencyGroup[];
  /** There is something that the person can't see, or that is gone. Only told to people who may change the field; for everyone else it is always false. */ hidden: boolean;
}
export interface FieldDependencies {
  field: Named<'field'> & { type: FieldType; table: Named<'table'> };
  usedBy: DependencySide; uses: DependencySide;
  /** Automations with a script that has the name of the field in quotes. A guess, so it isn't counted above. */ mayUse: DependencySide;
}
