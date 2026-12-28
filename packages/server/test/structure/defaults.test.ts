import { newId } from '@sharetable/shared';
import type { BodyInput, FieldDefault, Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { createRecords } from '../../src/data/records/write.ts';
import { is } from '../access/world.ts';
import { code, office } from './office.ts';
import { input, workshop } from './workshop.ts';

type FieldId = Id<'field'>;
const value = (one: unknown): FieldDefault => ({ is: 'value', value: one });
const [NOW_, MAKER]: FieldDefault[] = [{ is: 'now' }, { is: 'maker' }];
const choice = (name: string) => ({ id: newId('option'), name, color: 'blue' });
const [red, green, blue] = [choice('Red'), choice('Green'), choice('Blue')] as const;

/** One table with a field, whose default value is `begins`. */
function bench(type: string, options: object, begins: FieldDefault | null) {
  const w = workshop();
  const { id: table, fieldIds: [name] } = w.table('Things');
  const { id: field } = w.field(table, { ...input('Field', type, options), default: begins });
  return { w, table, name: name!, field, made: () => w.cell(table, w.add(table), field), begins: () => w.schema().defaults.get(field) };
}

describe('a new record begins with the default values', () => {
  it.each<[string, object, FieldDefault, unknown]>([
    ['text', {}, value('Draft'), 'Draft'], ['longText', { rich: false }, value('One\nTwo'), 'One\nTwo'], ['url', {}, value('https://example.com'), 'https://example.com'], ['email', {}, value('a@example.com'), 'a@example.com'],
    ['phone', {}, value('+1 555 0100'), '+1 555 0100'], ['number', { precision: 1 }, value(2.5), 2.5], ['currency', { precision: 2, symbol: '€' }, value(10), 10], ['percent', { precision: 0 }, value(0.5), 0.5],
    ['duration', { format: 'h:mm' }, value(3600), 3600], ['rating', { max: 5 }, value(3), 3], ['checkbox', {}, value(true), true],
    ['singleSelect', { options: [red, green] }, value(green.id), green.id], ['singleSelect', { options: [red, green] }, value({ name: 'Red' }), red.id], ['multiSelect', { options: [red, green] }, value([red.id, green.id]), [red.id, green.id]],
    ['date', { format: 'iso' }, value('2026-01-31'), '2026-01-31'], ['dateTime', { format: 'iso', hour12: false, timeZone: null }, value('2026-01-31T10:00:00.000Z'), '2026-01-31T10:00:00.000Z'],
    ['date', { format: 'iso' }, NOW_!, '2026-12-25'], ['dateTime', { format: 'iso', hour12: false, timeZone: null }, NOW_!, '2026-12-25T12:00:00.000Z'],
  ])('%s %j %j', (type, options, begins, expected) => { expect(bench(type, options, begins).made()).toEqual(expected); });
  it('with whoever makes it', () => {
    const [one, many] = [bench('singleUser', {}, MAKER!), bench('multiUser', {}, MAKER!)];
    expect([one.made(), many.made()]).toEqual([one.w.owner, [many.w.owner]]);
  });
  it('with the day of the base, not of the server', () => {
    const { w, made } = bench('date', { format: 'iso' }, NOW_!);
    w.clock.ms = Date.parse('2026-12-25T23:30:00.000Z');
    expect(made()).toBe('2026-12-25');
    w.store.structure(w.base.id, (db) => { db.prepare("UPDATE bases SET time_zone = 'Asia/Tokyo' WHERE id = ?").run(w.base.id); return { value: null, rewritten: [] }; });
    expect(made()).toBe('2026-12-26');
  });
  it('but only where nothing was sent, and an empty value is something', () => {
    const { w, table, field } = bench('text', {}, value('Draft'));
    expect([null, '', 'Mine'].map((sent) => w.cell(table, w.add(table, { [field]: sent }), field))).toEqual([null, null, 'Mine']);
  });
  it('and records that are there stay as they are', () => {
    const { w, table, field } = bench('text', {}, null);
    const id = w.add(table);
    w.update(table, field, { field: { default: value('Draft') } });
    expect([w.cell(table, id, field), w.cell(table, w.add(table), field)]).toEqual([null, 'Draft']);
    w.update(table, field, { field: { default: null } });
    expect(w.cell(table, w.add(table), field)).toBeNull();
    expect(w.wrong()).toEqual([]);
  });
  it('and formulas, history and automations see them', () => {
    const { w, table, field } = bench('number', { precision: 0 }, value(4));
    const double = w.field(table, input('Double', 'formula', { formula: '{Field} * 2' })).id;
    const id = w.add(table);
    expect(w.cell(table, id, double)).toBe(8);
    const history = w.db.prepare('SELECT * FROM events').all();
    expect(JSON.stringify(history)).toContain(field);
    expect(w.wrong()).toEqual([]);
  });
});

describe('what can be a default value', () => {
  it.each<[string, object, FieldDefault, (string | number)[]]>([
    ['text', {}, NOW_!, ['default', 'is']], ['date', { format: 'iso' }, MAKER!, ['default', 'is']], ['rating', { max: 5 }, value(6), ['default', 'value']], ['text', {}, value('x'.repeat(10_001)), ['default', 'value']], ['singleSelect', { options: [red] }, value(green.id), ['default', 'value']],
    ['number', { precision: 0 }, value('Secret 7'), ['default', 'value']], ['attachment', {}, value([]), ['default']], ['autonumber', {}, value(1), ['default']],
  ])('not for %s %j: %j', (type, options, begins, path) => {
    expect(() => bench(type, options, begins)).toThrow(expect.objectContaining({ code: 'invalidValue', path }));
    try { bench(type, options, begins); } catch (error) { expect(String(error)).not.toContain('Secret'); }
  });
  it('not for links', () => {
    const o = office();
    expect(() => o.update(o.projects, o.client, { field: { default: value([]) } })).toThrow(expect.objectContaining({ path: ['default'] }));
  });
  it('only people who can be named there', () => {
    const { w, table, field, made } = bench('singleUser', {}, null);
    const [inside, outside, creator] = [w.user(), w.user(), w.user()];
    w.grant(creator, w.base, 'creator');
    w.grant(inside, w.base, 'viewer');
    const set = (id: string) => code(() => w.update(table, field, { field: { default: value(id) } }, w.as(creator)));
    expect([set(outside), set(newId('user')), set(inside)]).toEqual(['notFound', 'notFound', 'done']);
    expect(made()).toBe(inside);
  });
});

describe('a default value when its field changes', () => {
  const after = (type: string, options: object, begins: FieldDefault, next: [string, object]) => {
    const b = bench(type, options, begins);
    const field = { type: next[0], options: next[1] };
    const dry = b.w.update(b.table, b.field, { field, dryRun: true } as BodyInput<'updateField'>);
    expect(b.begins(), 'a dry run changes nothing').toEqual(begins.is === 'value' ? expect.anything() : begins);
    const { warnings } = b.w.update(b.table, b.field, { field } as BodyInput<'updateField'>);
    expect(warnings).toEqual(dry.warnings);
    return [b.begins()?.is === 'value' ? (b.begins() as { value: unknown }).value : b.begins()?.is, warnings.filter((one) => one.includes('default value')).length];
  };
  it('comes along where it fits', () => {
    expect(after('text', {}, value('12'), ['number', { precision: 0 }])).toEqual([12, 0]);
    expect(after('number', { precision: 0 }, value(12), ['text', {}])).toEqual(['12', 0]);
    expect(after('singleSelect', { options: [red, green] }, value(red.id), ['text', {}])).toEqual(['Red', 0]);
    expect(after('singleSelect', { options: [red, green] }, value(red.id), ['multiSelect', { options: [red, green] }])).toEqual([[red.id], 0]);
    expect(after('date', { format: 'iso' }, NOW_!, ['dateTime', { format: 'iso', hour12: false, timeZone: null }])).toEqual(['now', 0]);
    expect(after('singleUser', {}, MAKER!, ['multiUser', {}])).toEqual(['maker', 0]);
  });
  it('goes where it does not, and that is said', () => {
    expect(after('text', {}, value('many'), ['number', { precision: 0 }])).toEqual([undefined, 1]);
    expect(after('date', { format: 'iso' }, NOW_!, ['text', {}])).toEqual([undefined, 1]);
    expect(after('singleUser', {}, MAKER!, ['text', {}])).toEqual([undefined, 1]);
    expect(after('text', {}, value('x'), ['autonumber', {}])).toEqual([undefined, 1]);
    expect(after('rating', { max: 5 }, value(5), ['rating', { max: 3 }])).toEqual([undefined, 1]);
  });
  it('goes with its option', () => {
    expect(after('singleSelect', { options: [red, green] }, value(red.id), ['singleSelect', { options: [green] }])).toEqual([undefined, 1]);
    expect(after('singleSelect', { options: [red, green] }, value(red.id), ['singleSelect', { options: [red] }])).toEqual([red.id, 0]);
    expect(after('multiSelect', { options: [red, green, blue] }, value([red.id, green.id]), ['multiSelect', { options: [green, blue] }])).toEqual([[green.id], 1]);
  });
  it('can be another one in the same request', () => {
    const { w, table, field, begins } = bench('singleSelect', { options: [red] }, value(red.id));
    expect(w.update(table, field, { field: { type: 'singleSelect', options: { options: [green] }, default: value(green.id) } }).warnings).toEqual([]);
    expect(begins()).toEqual(value(green.id));
  });
  it('comes back with the field from the trash', () => {
    const { w, table, field, made, begins } = bench('text', {}, value('Draft'));
    w.removeField(table, field);
    w.run('UPDATE fields SET deleted_at = NULL WHERE id = ?', field);
    w.store.structure(w.base.id, () => ({ value: null, rewritten: [] }));
    expect([begins(), made()]).toEqual([value('Draft'), 'Draft']);
  });
});

describe('people whose account is gone', () => {
  it('are no default value any more, not even as a text', () => {
    const { w, table, field, made } = bench('multiUser', {}, null);
    const [ann, bob] = [w.user(), w.user()];
    for (const id of [ann, bob]) w.grant(id, w.base, 'editor');
    w.update(table, field, { field: { default: value([ann, bob]) } });
    w.setStatus(ann, 'removed');
    expect(made()).toEqual([bob]);
    w.setStatus(bob, 'removed');
    expect(made()).toBeNull();
    w.update(table, field, { field: { type: 'text', options: {} } });
    expect(made()).toBeNull();
  });
});

describe('who learns and who changes a default value', () => {
  /** The rate of a new client is 777, and Status "Secret". */
  function secret() {
    const o = office();
    o.update(o.clients, o.rate, { field: { default: value(777) } });
    const addAs = (who: Id<'user'>, fields: Record<FieldId, unknown> = {}) => createRecords(o.store, o.as(who).gate, { tableId: o.clients, records: [{ fields }] });
    return { ...o, addAs };
  }
  it('is told to those who may change the table, and to nobody else', () => {
    const o = secret();
    expect(o.fieldFor(o.creator, o.clients, o.rate)?.default).toEqual(value(777));
    for (const who of [o.editor, o.viewer]) expect(JSON.stringify(o.describeFor(who))).not.toContain('777');
    // The revision would say that there is something, and let somebody try out what.
    const without = office();
    const revision = (one: Pick<typeof without, 'fieldFor' | 'clients' | 'rate'>, who: Id<'user'>) => one.fieldFor(who, one.clients, one.rate)?.revision;
    expect(revision(o, o.editor)).toBe(revision(without, without.editor));
    expect(revision(o, o.creator)).not.toBe(revision(without, without.creator));
  });
  it('is not told to a builder who can not see the field', () => {
    const o = secret();
    o.fieldRule(o.creator, o.rate, 'hidden');
    expect(JSON.stringify(o.describeFor(o.creator))).not.toContain('777');
    expect(code(() => o.update(o.clients, o.rate, { field: { default: null } }, o.as(o.creator)))).toBe('notFound');
  });
  it('is written into fields that the maker can neither see nor change, without a word', () => {
    const o = secret();
    o.fieldRule(o.editor, o.rate, 'hidden');
    const answer = o.addAs(o.editor);
    expect(o.cell(o.clients, answer.records[0]!.id, o.rate)).toBe(777);
    expect(JSON.stringify(answer)).not.toMatch(new RegExp(`777|${o.rate}`));
    o.fieldRule(o.creator, o.rate, 'readOnly');
    expect(o.cell(o.clients, o.addAs(o.creator).records[0]!.id, o.rate)).toBe(777);
  });
  it('needs the right to edit the field, because it writes into it', () => {
    const o = secret();
    expect(code(() => o.update(o.clients, o.rate, { field: { default: null } }, o.as(o.editor)))).toBe('notAllowed');
    o.fieldRule(o.creator, o.rate, 'readOnly');
    expect(code(() => o.update(o.clients, o.rate, { field: { default: value(1) } }, o.as(o.creator)))).toBe('notAllowed');
    // Sent back as it is, it is no change.
    expect(code(() => o.update(o.clients, o.rate, { field: { default: value(777), description: 'New' } }, o.as(o.creator)))).toBe('done');
  });
  it('needs the right to manage access if a rule reads the field, because it opens records of others', () => {
    const o = office();
    o.recordRule(o.viewer, { id: o.clients }, is(o.status, 'open'));
    const set = (who: Id<'user'>) => code(() => o.update(o.clients, o.status, { field: { default: value('open') } }, o.as(who)));
    expect([set(o.creator), set(o.owner)]).toEqual(['notAllowed', 'done']);
  });
  it('can keep somebody from making a record, and then the value is not in the answer', () => {
    const o = secret();
    o.fieldRule(o.editor, o.rate, 'hidden');
    o.recordRule(o.editor, { id: o.clients }, is(o.rate, 5));
    const said = (work: () => unknown): string => { try { work(); return ''; } catch (error) { return JSON.stringify([error, String(error)]); } };
    const refusal = said(() => o.addAs(o.editor));
    expect(refusal).not.toBe('');
    expect(refusal).not.toMatch(new RegExp(`777|Rate|${o.rate}`));
    o.update(o.clients, o.rate, { field: { default: value(5) } });
    expect(said(() => o.addAs(o.editor))).toBe('');
  });
  it('needs the right to manage access if a rule reads the field, also through a formula that is broken for now', () => {
    const o = office();
    const label = o.field(o.clients, input('Label', 'formula', { formula: `{${o.rate}} & {${o.status}}` })).id;
    o.recordRule(o.person('viewer'), { id: o.clients }, is(label, 'x'));
    const creator = o.person('creator');
    const set = () => code(() => o.update(o.clients, o.rate, { field: { default: value(5) } }, o.as(creator)));
    expect(set()).toBe('notAllowed');
    o.removeField(o.clients, o.status);
    expect(set()).toBe('notAllowed');
  });
  it('does not save over a default value that somebody else has set in the meantime', () => {
    const o = secret();
    const ifRevision = o.fieldFor(o.creator, o.clients, o.rate)!.revision;
    o.update(o.clients, o.rate, { field: { default: value(8) } });
    expect(code(() => o.update(o.clients, o.rate, { field: { default: null }, ifRevision }, o.as(o.creator)))).toBe('conflict');
  });
});
