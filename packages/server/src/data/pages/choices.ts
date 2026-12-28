import { AppError, NAMED_BY_TEXT, sourcesIn } from '@sharetable/shared';
import type { Id, PageChoices } from '@sharetable/shared';
import { MOST_CHOICES, searchOffer } from '../forms/choices.ts';
import type { ReadBudget } from '../query/budget.ts';
import { questionTurns } from '../query/turns.ts';
import { Sight } from '../records/sight.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { missing } from '../structure/request.ts';
import type { PageRequest } from './building.ts';
import { readConfig, storedPage } from './stored.ts';

interface Asked { interfaceId: Id<'interface'>; pageId: Id<'page'>; draft: boolean; item: number | undefined; fieldId: Id<'field'>; search: string }

/** Records that a link field of this page takes, by name, those that start with the text first. Saving asks the same question again. */
export async function pageChoices(request: PageRequest & { budget: ReadBudget }, { interfaceId, pageId, draft, item, fieldId, search }: Asked): Promise<PageChoices> {
  const { store, budget } = request;
  const stored = storedPage(store.db, interfaceId, pageId);
  const page = readConfig(draft ? stored.draft : stored.published);
  const tableId = page && sourcesIn(page).find((one) => one.item === (item ?? null))?.source.tableId;
  if (!tableId) throw missing();
  const gate = request.gateAt({ via: 'page', pageId, draft, ...(item === undefined ? {} : { item }) });
  const access = gate.table(tableId);
  const { stage, release } = store.look(tableId);
  try {
    const field = stage.schema.fields.get(fieldId);
    const mine = field?.tableId === tableId ? access.fields.get(fieldId) ?? 'hidden' : 'hidden';
    if (!field || mine === 'hidden') throw new AppError('notFound', 'This field does not exist', { path: ['fieldId'] });
    if (field.type !== 'link' || mine !== 'editable') throw new AppError('notAllowed', 'You can read this field but not change it', { path: ['fieldId'] });
    const target = field.options.tableId;
    budget.mustAllow(gate, target, MOST_CHOICES);
    const sight = new Sight(stage, gate);
    // To choose among records without names would be guessing, and a search would find out the names.
    if (!sight.linkNames(target)) return { choices: [], more: false, mayAdd: false };
    const found = await searchOffer(stage, { tableId: target, takes: (record) => sight.offered(field, record) }, search, questionTurns(gate.actor));
    budget.take(gate, target, found.choices.length);
    return { ...found, mayAdd: access.linkChoices?.get(fieldId) !== null && mayMake(gate, stage.schema, target) };
  } finally { release(); }
}
/** By a role of their own. What the page lets them do is about the records it shows, and says nothing about this table. */
function mayMake(gate: Gate, schema: BaseSchema, tableId: Id<'table'>): boolean {
  const own = gate.through({ via: 'base' }).table(tableId);
  const first = schema.tables.get(tableId)?.primaryFieldId;
  const type = first && schema.fields.get(first)?.type;
  return !gate.readOnly && own.permissions.has('record.create') && !!first && own.fields.get(first) === 'editable' && !!type && NAMED_BY_TEXT.has(type);
}
