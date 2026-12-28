import { describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import { Stage } from '../../src/data/memory/stage.ts';
import { Base, count, formula, ids, link, lookup, number, rollup } from './base.ts';
import { T, c, option, p, studio, t, user } from './studio.ts';

function filled() {
  const base = studio();
  const acme = base.add(T.clients, { [c.name]: 'Acme' });
  const site = base.add(T.projects, { [p.name]: 'Site', [p.client]: [acme], [p.rate]: 10 });
  const draw = base.add(T.tasks, { [t.name]: 'Draw', [t.project]: [site], [t.hours]: 2, [t.status]: option.open });
  const code = base.add(T.tasks, { [t.name]: 'Code', [t.project]: [site], [t.hours]: 3, [t.status]: option.done, [t.done]: true, [t.waitsFor]: [draw] });
  return { base, acme, site, draw, code };
}

describe('values', () => {
  it('works out every type over three tables', () => {
    const { base, acme, site, draw, code } = filled();
    expect(base.cell(T.projects, site, p.hours)).toBe(5);
    expect(base.cell(T.projects, site, p.cost)).toBe(50);
    expect(base.cell(T.projects, site, p.openCount)).toBe(1);
    expect(base.cell(T.projects, site, p.allDone)).toBe(false);
    expect(base.cell(T.projects, site, p.title)).toBe('Site / Acme');
    expect(base.cell(T.projects, site, p.clientLabel)).toEqual([{ recordId: acme, value: 'Acme' }]);
    expect(base.cell(T.clients, acme, c.hours)).toBe(5);
    expect(base.cell(T.clients, acme, c.taskNames)).toEqual([{ recordId: site, value: [draw, code] }]);
    expect(base.cell(T.clients, acme, c.label)).toBe('Acme (5): Draw, Code');
    expect(base.cell(T.tasks, draw, t.clientOf)).toEqual([{ recordId: site, value: ['Acme'] }]);
    expect(base.cell(T.tasks, draw, t.clientText)).toBe('Site / Acme for Acme');
    expect(base.cell(T.tasks, draw, t.statusText)).toBe('todo');
    expect(base.cell(T.tasks, code, t.waitHours)).toBe(2);
    expect(base.cell(T.tasks, code, t.share)).toBe(1.5);
    expect(base.cell(T.tasks, draw, t.share)).toMatchObject({ error: 'DIV_ZERO' });
    expect(base.wrongCells()).toEqual([]);
  });
  it('gives a record without links its empty results', () => {
    const base = studio();
    const lonely = base.add(T.projects, {});
    expect([p.hours, p.cost, p.openCount, p.title, p.clientLabel].map((id) => base.cell(T.projects, lonely, id))).toEqual([0, 0, 0, ' / ', null]);
  });
  it('knows the types of results after saving', () => {
    const base = studio();
    const result = (id: string) => (base.store.memory.schema(base.id)?.fields.get(id as never)?.options as { result: string }).result;
    expect([p.cost, p.hours, p.allDone, t.edited, t.statusText].map(result)).toEqual(['number', 'number', 'checkbox', 'dateTime', 'text']);
  });
});

describe('what a change reaches', () => {
  it('passes a change on over several tables and stops where nothing changes', () => {
    const { base, acme, site, draw, code } = filled();
    base.events.length = 0;
    base.set(T.tasks, draw, { [t.hours]: 4 });
    expect(base.cell(T.clients, acme, c.label)).toBe('Acme (7): Draw, Code');
    expect(base.events.map((event) => event.recordId).sort()).toEqual([acme, site, draw, code].sort());
    base.events.length = 0;
    base.set(T.tasks, draw, { [t.hours]: 1 });
    base.set(T.tasks, code, { [t.hours]: 6 });
    base.events.length = 0;
    // The sum stays 7, so neither project nor client changes.
    const linking = vi.spyOn(Stage.prototype, 'linking');
    base.store.transaction(base.id, { userId: user, via: 'app' }, (stage) => { stage.setCell(T.tasks, draw, t.hours, 2, true); stage.setCell(T.tasks, code, t.hours, 5, true); }, () => undefined);
    expect(base.events.map((event) => event.recordId).sort()).toEqual([draw, code].sort());
    expect(linking.mock.calls.map(([field]) => field.id)).not.toContain(c.projects);
    linking.mockRestore();
  });
  it('gives one event per record, however many of its fields change', () => {
    const { base, site } = filled();
    base.events.length = 0;
    base.set(T.projects, site, { [p.rate]: 20 });
    expect(base.events).toHaveLength(1);
    expect(base.events[0]?.changes).toMatchObject({ [p.rate]: { from: 10, to: 20 }, [p.cost]: { from: 50, to: 100 } });
  });
  it('carries a new name through links, formulas as names and lookups', () => {
    const { base, acme, site, draw } = filled();
    base.set(T.clients, acme, { [c.name]: 'Birch' });
    expect(base.cell(T.projects, site, p.title)).toBe('Site / Birch');
    expect(base.cell(T.tasks, draw, t.clientText)).toBe('Site / Birch for Birch');
    // The lookup shows task records. Its cell keeps their IDs, and the formula behind it must still follow the name.
    base.set(T.tasks, draw, { [t.name]: 'Sketch' });
    expect(base.cell(T.clients, acme, c.label)).toBe('Birch (5): Sketch, Code');
    expect(base.wrongCells()).toEqual([]);
  });
  it('tells records that show a new name only through a lookup', () => {
    const tables = { a: newId('table'), b: newId('table'), c: newId('table') };
    const f = ids('an', 'al', 'alook', 'bn', 'bl', 'cn', 'dn', 'dl', 'dlook');
    const last = newId('table');
    const base = new Base({
      [last]: { [f.dn]: ['text'], [f.dl]: link(tables.a, null), [f.dlook]: lookup(f.dl, f.alook) },
      [tables.a]: { [f.an]: ['text'], [f.al]: link(tables.b, null), [f.alook]: lookup(f.al, f.bl) }, [tables.b]: { [f.bn]: ['text'], [f.bl]: link(tables.c, null) }, [tables.c]: { [f.cn]: ['text'] },
    });
    const third = base.add(tables.c, { [f.cn]: 'Old' });
    const second = base.add(tables.b, { [f.bl]: [third] });
    const first = base.add(tables.a, { [f.al]: [second] });
    const zeroth = base.add(last, { [f.dl]: [first] });
    base.events.length = 0;
    base.set(tables.c, third, { [f.cn]: 'New' });
    expect(base.events.map(({ kind, recordId }) => [kind, recordId])).toEqual([['recordUpdated', third], ['linkedNameChanged', second], ['linkedNameChanged', first], ['linkedNameChanged', zeroth]]);
  });
  it('follows links being moved, records deleted and restored', () => {
    const { base, acme, site, draw } = filled();
    const other = base.add(T.projects, { [p.name]: 'Shop', [p.client]: [acme], [p.rate]: 1 });
    base.set(T.tasks, draw, { [t.project]: [other] });
    expect([base.cell(T.projects, site, p.hours), base.cell(T.projects, other, p.hours)]).toEqual([3, 2]);
    base.remove(T.tasks, draw);
    expect([base.cell(T.projects, other, p.hours), base.cell(T.clients, acme, c.hours)]).toEqual([0, 3]);
    base.set(T.clients, acme, { [c.name]: 'Birch' });
    base.restore(T.tasks, draw);
    expect([base.cell(T.projects, other, p.hours), base.cell(T.clients, acme, c.hours), base.cell(T.tasks, draw, t.clientText)]).toEqual([2, 5, 'Shop / Birch for Birch']);
    base.remove(T.projects, site, other);
    expect(base.cell(T.clients, acme, c.label)).toBe('Birch (0): ');
    expect(base.wrongCells()).toEqual([]);
  });
});

describe('single points', () => {
  it('keeps the time of the last edit per field', () => {
    const { base, draw, site } = filled();
    const start = base.cell(T.tasks, draw, t.edited);
    expect(start).toBe('2026-12-25T10:00:00.000Z');
    base.clock.ms += 60_000;
    base.set(T.tasks, draw, { [t.name]: 'Sketch', [t.status]: option.done });
    expect(base.cell(T.tasks, draw, t.edited)).toBe(start);
    base.set(T.tasks, draw, { [t.hours]: 9 });
    expect(base.cell(T.tasks, draw, t.edited)).toBe('2026-12-25T10:01:00.000Z');
    base.clock.ms += 60_000;
    // A link counts from either side.
    base.set(T.projects, site, { [p.tasks]: [] });
    expect(base.cell(T.tasks, draw, t.edited)).toBe('2026-12-25T10:02:00.000Z');
    expect(base.wrongCells()).toEqual([]);
  });
  it('shows an error where a field needs itself, and saving still works', () => {
    const table = newId('table');
    const f = ids('name', 'a', 'b', 'after');
    const base = new Base({ [table]: { [f.name]: ['text'], [f.after]: formula(`{${f.a}} & "!"`), [f.a]: formula(`{${f.b}}`), [f.b]: formula(`{${f.a}}`) } });
    const id = base.add(table, { [f.name]: 'x' });
    expect([f.a, f.b, f.after].map((field) => base.cell(table, id, field))).toEqual([expect.objectContaining({ error: 'CIRCULAR' }), expect.objectContaining({ error: 'CIRCULAR' }), expect.objectContaining({ error: 'CIRCULAR' })]);
  });
  it('shows an error for a text that got too long, and saving still works', () => {
    const table = newId('table');
    const f = ids('name', 'long');
    const base = new Base({ [table]: { [f.name]: ['text'], [f.long]: formula(`REPT({${f.name}}, 1000000)`) } });
    expect(base.cell(table, base.add(table, { [f.name]: 'xyz' }), f.long)).toMatchObject({ error: 'ERROR' });
  });
  it('shows an error for a date at the very end of time', () => {
    const table = newId('table');
    const f = ids('name', 'end');
    const base = new Base({ [table]: { [f.name]: ['text'], [f.end]: formula('DATEADD("2026-09-13", 273734, "years")', 'America/New_York') } });
    expect(base.cell(table, base.add(table, {}), f.end)).toMatchObject({ error: 'ERROR' });
  });
  it('reads fields of its own table only', () => {
    const [a, b] = [newId('table'), newId('table')];
    const f = ids('an', 'wrong', 'bn');
    const base = new Base({ [a]: { [f.an]: ['text'], [f.wrong]: formula(`{${f.bn}}`) }, [b]: { [f.bn]: ['text'] } });
    expect(base.cell(a, base.add(a, {}), f.wrong)).toMatchObject({ error: 'ERROR' });
  });
  it('leaves empty cells out of a lookup', () => {
    const { base, site, code } = filled();
    const nameless = base.add(T.projects, { [p.name]: 'No client' });
    base.set(T.tasks, code, { [t.project]: [nameless] });
    expect(base.cell(T.tasks, code, t.clientOf)).toBeNull();
    base.set(T.projects, site, { [p.client]: [] });
    expect(base.cell(T.projects, site, p.clientLabel)).toBeNull();
  });
  it('counts a filter without a match, blanks in rollups and errors of linked records', () => {
    const [a, b] = [newId('table'), newId('table')];
    const f = ids('an', 'al', 'all', 'filled', 'n', 'bad', 'badLook', 'bn', 'value', 'inverse');
    const base = new Base({
      [a]: { [f.an]: ['text'], [f.al]: link(b, null), [f.all]: rollup(f.al, f.value, 'COUNTALL(values)'), [f.filled]: rollup(f.al, f.value, 'COUNTA(values)'), [f.n]: count(f.al, { match: 'all', items: [{ fieldId: f.value, operator: 'gt', value: 100 }] }), [f.bad]: rollup(f.al, f.inverse, 'SUM(values)'), [f.badLook]: lookup(f.al, f.inverse) },
      [b]: { [f.bn]: ['text'], [f.value]: number, [f.inverse]: formula(`1 / {${f.value}}`) },
    });
    const [one, two] = [base.add(b, { [f.value]: 4 }), base.add(b, {})];
    const id = base.add(a, { [f.al]: [one, two] });
    expect([f.all, f.filled, f.n].map((field) => base.cell(a, id, field))).toEqual([2, 1, 0]);
    expect(base.cell(a, id, f.bad)).toMatchObject({ error: 'DIV_ZERO' });
    expect(base.cell(a, id, f.badLook)).toEqual([{ recordId: one, value: 0.25 }, { recordId: two, value: expect.objectContaining({ error: 'DIV_ZERO' }) }]);
  });
});
