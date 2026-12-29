import type { BaseDescription, FieldDescription, FieldType, Id, SyncOffer, SyncOfferLink, TableDescription } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import type { Source } from '../../src/syncs/otherBase.ts';
import { alongWishes, broughtBy, canBring, linkedTables, problemAlong, together, wantedOf } from '../../src/syncs/making/along.ts';
import type { Along, Wanted } from '../../src/syncs/making/along.ts';
import { withChosen, withWays } from '../../src/syncs/making/draft.ts';

type Known = [name: string, type: FieldType, link?: SyncOfferLink];
const link = (tableId: Id<'table'>, copy: SyncOfferLink['copy'] = null): SyncOfferLink => ({ tableId, mayGoBack: true, copy });
const [tasks, firms, people]: Id<'table'>[] = ['tblTasks', 'tblFirms', 'tblPeople'];
const tableOf = (id: Id<'table'>, name: string, fields: Known[]) => ({ id, name, primaryFieldId: `fld${name}${fields[0]![0]}`, fields: fields.map(([called, type]) => ({ id: `fld${name}${called}`, name: called, type }) as FieldDescription) }) as TableDescription;
const offerOf = (name: string, fields: Known[]): SyncOffer => ({ isLimited: false, zones: null, missing: [], missingFor: { mayCreate: [], mayDelete: [], mayAddOptions: [] }, fields: fields.map(([called, type, to]) => ({
  fieldId: `fld${name}${called}`, how: to ? 'names' : 'same', type: to ? 'longText' : type, mayGoBack: !to, missing: [], isLimited: false, ...(to ? { link: to } : {}),
})) });
const FIELDS: Record<string, [Id<'table'>, Known[]]> = {
  Tasks: [tasks!, [['Name', 'text'], ['For', 'link', link(firms!)], ['Paid by', 'link', link(firms!)], ['Done by', 'link', link(people!, 'on')], ['Next', 'link', link(tasks!)]]],
  Firms: [firms!, [['Firm', 'text'], ['Tasks', 'link', link(tasks!)], ['Contacts', 'link', link(people!)]]],
  People: [people!, [['Person', 'text']]],
};
const base = { id: 'basWork', tables: Object.entries(FIELDS).map(([name, [id, fields]]) => tableOf(id, name, fields)) } as unknown as BaseDescription;
const wanted = (name: string, ...more: string[]): Wanted => {
  const [id, fields] = FIELDS[name]!;
  const source: Source = { base, table: base.tables.find((one) => one.id === id)!, offer: offerOf(name, fields) };
  const first = wantedOf(source);
  return { ...first, draft: more.reduce((draft, called) => withChosen(draft, first.fields.find((field) => field.name === called)!, true), first.draft) };
};
const along = (...all: Wanted[]): Along => new Map(all.map((one) => [one.source.table.id, one]));

describe('tables that a sync could take along', () => {
  it('are those that a chosen link leads to, each once, and never the table itself', () => {
    expect(linkedTables(wanted('Tasks'))).toEqual([]);
    const linked = linkedTables(wanted('Tasks', 'For', 'Paid by', 'Done by', 'Next'));
    expect(linked.map(({ name, by }) => [name, by])).toEqual([['Firms', ['For', 'Paid by']], ['People', ['Done by']]]);
    expect(linked.map(canBring)).toEqual([true, false]);
  });
  it('go with the link that brings them, and one that is there already never comes twice', () => {
    const chosen = along(wanted('Firms'), wanted('People'));
    expect([...broughtBy(wanted('Tasks', 'For', 'Done by'), chosen).keys()]).toEqual([firms]);
    expect(together(wanted('Tasks'), chosen)).toHaveLength(1);
  });
});
describe('the links between them', () => {
  it('are real ones on both ends, and only then can go back', () => {
    const both = (one: Wanted): Wanted => ({ ...one, draft: withWays(one.draft, one.fields.map((field) => ({ ...field, canGoBack: true, mayGoBack: true })), true) });
    const [main, other] = together(both(wanted('Tasks', 'For', 'Done by')), along(both(wanted('Firms', 'Tasks', 'Contacts'))));
    expect(main!.fields.filter(({ how }) => how === 'link').map(({ name }) => name)).toEqual(['For', 'Paid by', 'Next']);
    expect(other!.fields.filter(({ how }) => how === 'link').map(({ name }) => name)).toEqual(['Tasks']);
    expect(alongWishes([other!])).toMatchObject([{ sourceTableId: firms, fields: [{ goesBack: true }, { goesBack: true }, { goesBack: false }] }]);
    // Without the table they are names again, whatever was chosen before.
    expect(alongWishes(together(both(wanted('Tasks', 'For')), new Map()))[0]!.fields.map(({ goesBack }) => goesBack)).toEqual([true, false]);
  });
});
describe('what is missing', () => {
  it('is said of the table it is missing for', () => {
    const main = wanted('Tasks', 'For');
    expect(problemAlong(main, along(wanted('Firms')))).toBeNull();
    expect(problemAlong(main, new Map([[firms!, null]]))).toEqual({ tableId: firms, text: null });
    const none = wanted('Firms');
    expect(problemAlong(main, along({ ...none, draft: { ...none.draft, which: 'some' } }))).toMatchObject({ tableId: firms, text: expect.stringMatching(/Add a condition/) });
    // One that no link leads to any more doesn't hold anybody up.
    expect(problemAlong(wanted('Tasks'), new Map([[firms!, null]]))).toBeNull();
  });
});
