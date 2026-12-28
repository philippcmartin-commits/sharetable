import type { BodyOf, Id, PublishClient, PublishPlan } from '@sharetable/shared';
import { choicesOf } from '../../share/draft.ts';
import type { Limit } from '../../share/draft.ts';

/** What was chosen, by client and table. */
export type Chosen = Readonly<Record<string, Limit>>;
type Client = PublishClient;
export const keyOf = ({ kind, id }: Client, index: number, tableId: string): string => `${kind} ${id ?? index} ${tableId}`; // no text
/** A table that they see whole already begins as open. Every other open one waits for a word. */
export const limitFor = (client: Client, index: number, tableId: Id<'table'>, chosen: Chosen): Limit =>
  chosen[keyOf(client, index, tableId)] ?? { sees: client.before.includes(tableId) ? 'all' : '', filter: null };

interface Decided { /** 'choice': an open table without a word. 'condition': "some", but nothing says which. */ gap: 'choice' | 'condition' | null; rules: Omit<BodyOf<'setRecordRule'>, 'open'>[]; open: Id<'table'>[] }
/** What has to be done before and with publishing. `isMeant`: the answer of somebody who can't see or limit who has the interface. */
export function decided({ clients, open }: PublishPlan, chosen: Chosen, isMeant: boolean): Decided {
  if (!clients) return { gap: open.length > 0 && !isMeant ? 'choice' : null, rules: [], open: open.map(({ tableId }) => tableId) };
  const rules: Decided['rules'] = [];
  const whole = new Set<Id<'table'>>();
  let gap: Decided['gap'] = null;
  clients.forEach((client, index) => {
    for (const table of client.tables) {
      if (choicesOf(table).length === 0 || table.sees !== 'all') continue;
      const { sees, filter } = limitFor(client, index, table.tableId, chosen);
      if (sees === 'all') { whole.add(table.tableId); continue; }
      const records = sees === 'none' ? 'none' as const : filter && filter.items.length > 0 ? filter : null;
      if (sees === '') gap ??= 'choice';
      else if (!records) gap ??= 'condition';
      else if (client.id !== null) rules.push({ principal: { type: client.kind === 'group' ? 'group' : 'user', id: client.id } as Decided['rules'][number]['principal'], tableId: table.tableId, records });
    }
  });
  return { gap, rules, open: [...whole] };
}
