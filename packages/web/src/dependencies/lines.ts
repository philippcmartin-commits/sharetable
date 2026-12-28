import { t } from '@sharetable/shared';
import type { AutomationSpot, DependencyItem, Id } from '@sharetable/shared';
import { STEP_WORDS, TRIGGER_WORDS } from '../automations/steps/stepWords.ts';
import { FIELD_ICONS } from '../fields/fieldTypes.ts';
import type { IconName } from '../parts/Icon.tsx';
import { basePlace, interfacePlace } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { AUTOMATION_USES, EXTENSION_USES, FIELD_USES, LOOKS, NAMES_RECORDS, NO_START, ruleUses, STARTED_BY_BUTTON, STATES, SYNC_USES, USES_FIELD, VERSIONS } from './words.ts';

export type Way = 'usedBy' | 'uses';
interface Spot { key: string; /** The step or the start. */ name: string; does: string; note: string | null }
/** One line of the list, ready to be drawn. */
export interface Line {
  key: string; icon: IconName; name: string; /** The table, interface or base around it. */ where: string | null;
  /** Draft or published, switched off. */ notes: string[]; does: string[]; spots: Spot[];
  /** null: there is no place for it that this person can open. */ to: Place | null;
  /** The field from which one can go on. */ next: { baseId: Id<'base'>; fieldId: Id<'field'>; name: string } | null;
}

/** `baseId`: the base in which was asked. */
export function lineOf(item: DependencyItem, way: Way, baseId: Id<'base'>): Line {
  const line = { key: `${item.kind} ${item.id}`, where: null, notes: [], does: [], spots: [], to: null, next: null };
  switch (item.kind) {
    case 'table': return { ...line, icon: 'table', name: item.name, does: [NAMES_RECORDS], to: basePlace(baseId, { tableId: item.id }) };
    case 'field': return {
      ...line, icon: FIELD_ICONS[item.type], name: item.name, where: item.table.name, does: item.roles.map((role) => (way === 'usedBy' ? FIELD_USES : USES_FIELD)[role]),
      to: basePlace(baseId, { tableId: item.table.id }), next: item.more ? { baseId, fieldId: item.id, name: item.name } : null,
    };
    case 'view': return {
      ...line, icon: item.type, name: item.name, where: item.table.name, notes: item.personal ? [t('Only yours')] : [], does: item.roles.map((role) => LOOKS[role]), to: basePlace(baseId, { tableId: item.table.id, viewId: item.id }),
    };
    case 'page': return {
      ...line, icon: item.type === 'form' ? 'form' : 'screen', name: item.name, where: item.interface.name, notes: [VERSIONS[item.versions]], does: item.roles.map((role) => LOOKS[role]),
      to: interfacePlace(baseId, { interfaceId: item.interface.id, pageId: item.id, isBuilding: item.versions === 'draft' }),
    };
    case 'automation': return {
      ...line, icon: 'bolt', name: item.name, notes: [VERSIONS[item.versions], STATES[item.state]].filter((note) => note !== null), does: item.spots.length === 0 ? [STARTED_BY_BUTTON] : [],
      spots: item.spots.map((spot) => spotOf(spot, spot.versions === item.versions ? null : VERSIONS[spot.versions])), to: basePlace(baseId, { part: 'automations', automationId: item.id }),
    };
    case 'sync': return syncLine(item, way, line);
    case 'extension': return { ...line, icon: 'code', name: item.name, where: item.extension, does: item.roles.map((role) => EXTENSION_USES[role]), to: basePlace(baseId, { part: 'extension', extensionPlaceId: item.id }) };
    case 'rule': return { ...line, icon: 'shield', name: whoIs(item), where: item.table.name, does: [ruleUses(item.access)], to: basePlace(baseId, { part: 'access' }) };
  }
}
function spotOf({ stepId, role, number, type, description }: AutomationSpot, note: string | null): Spot {
  const kind = type === null ? NO_START : { ...TRIGGER_WORDS, ...STEP_WORDS }[type].name;
  return { key: `${stepId} ${role}`, name: [number, description || kind].filter(Boolean).join(' '), does: AUTOMATION_USES[role], note };
}
function syncLine({ id, side, roles, other, field }: Extract<DependencyItem, { kind: 'sync' }>, way: Way, line: Pick<Line, 'notes' | 'spots'>): Line {
  const words = SYNC_USES[side][way];
  const table = other?.tableName ?? t('A table that you can’t open');
  return {
    // A key, no text.
    ...line, key: `sync ${id} ${field?.id ?? ''} ${roles.join(' ')}`, icon: 'repeat', name: field?.name ?? table, where: other ? (field ? `${other.tableName}, ${other.baseName}` : other.baseName) : field ? table : null,
    does: typeof words === 'string' ? [words] : roles.map((role) => words[role]), to: other && basePlace(other.baseId, { tableId: other.tableId }),
    next: other && field ? { baseId: other.baseId, fieldId: field.id, name: field.name } : null,
  };
}
const BUILT_IN: Readonly<Record<string, string>> = { owner: t('Owner'), creator: t('Creator'), editor: t('Editor'), commenter: t('Commenter'), viewer: t('Viewer') };
function whoIs({ who, whoName }: Extract<DependencyItem, { kind: 'rule' }>): string {
  switch (who.type) {
    case 'everyone': return t('Everyone');
    case 'user': return whoName ?? t('Somebody');
    case 'group': return whoName ?? t('A group');
    case 'role': return whoName ?? BUILT_IN[who.id] ?? t('A role');
  }
}
