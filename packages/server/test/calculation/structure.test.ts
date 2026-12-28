import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { recalculateByClock } from '../../src/data/calculation/clock.ts';
import { Memory } from '../../src/data/memory/memory.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { Base, count, formula, ids, link, lookup, rollup } from './base.ts';
import type { Spec } from './base.ts';
import { T, c, option, p, studio, t } from './studio.ts';

function filled() {
  const base = studio();
  const acme = base.add(T.clients, { [c.name]: 'Acme' });
  const site = base.add(T.projects, { [p.name]: 'Site', [p.client]: [acme], [p.rate]: 10 });
  const draw = base.add(T.tasks, { [t.name]: 'Draw', [t.project]: [site], [t.hours]: 2, [t.status]: option.open });
  base.events.length = 0;
  const revisions = () => [base.revision(T.clients, acme), base.revision(T.projects, site), base.revision(T.tasks, draw)];
  const change = (fieldId: string, [type, options]: Spec) => base.store.structure(base.id, (db) => { db.prepare('UPDATE fields SET type = ?, options = ? WHERE id = ?').run(type, JSON.stringify(options), fieldId); return { value: null }; });
  const trash = (fieldId: string, at: string | null) => base.store.structure(base.id, (db) => { db.prepare('UPDATE fields SET deleted_at = ? WHERE id = ?').run(at, fieldId); return { value: null }; });
  return { base, acme, site, draw, revisions, change, trash };
}

describe('after tables or fields changed', () => {
  it('fills a new formula and leaves history and revisions alone', () => {
    const { base, site, revisions } = filled();
    const before = revisions();
    const extra = newId('field');
    base.store.structure(base.id, () => { base.insertField(T.projects, extra, formula(`{${p.cost}} + 1`)); return { value: null }; });
    expect(base.cell(T.projects, site, extra)).toBe(21);
    expect([revisions(), base.events]).toEqual([before, []]);
    base.set(T.projects, site, { [p.rate]: 1 });
    expect(base.cell(T.projects, site, extra)).toBe(3);
  });
  it('works out what hangs on a changed formula, and its type', () => {
    const { base, acme, site, change } = filled();
    change(p.hours, rollup(p.tasks, t.hours, '"about " & SUM(values)'));
    expect(base.cell(T.projects, site, p.hours)).toBe('about 2');
    expect((base.store.memory.schema(base.id)?.fields.get(p.hours)?.options as { result: string }).result).toBe('text');
    expect(base.cell(T.projects, site, p.cost)).toMatchObject({ error: 'ERROR' });
    expect(base.wrongCells()).toEqual([]);
    change(p.hours, rollup(p.tasks, t.hours, 'SUM(values) * 2'));
    expect([base.cell(T.projects, site, p.cost), base.cell(T.clients, acme, c.hours)]).toEqual([40, 4]);
  });
  it('knows from the history when a field was last edited', () => {
    const { base, draw } = filled();
    base.clock.ms += 60_000;
    base.set(T.tasks, draw, { [t.name]: 'Sketch' });
    base.clock.ms += 60_000;
    base.set(T.tasks, draw, { [t.status]: option.done });
    const [extra, never] = [newId('field'), newId('field')];
    base.store.structure(base.id, () => { base.insertField(T.tasks, extra, formula(`LAST_MODIFIED_TIME({${t.name}})`)); base.insertField(T.tasks, never, formula(`LAST_MODIFIED_TIME({${t.waitsFor}})`)); return { value: null }; });
    expect([base.cell(T.tasks, draw, extra), base.cell(T.tasks, draw, never)]).toEqual(['2026-12-25T10:01:00.000Z', null]);
    base.clock.ms += 60_000;
    base.set(T.tasks, draw, { [t.name]: 'Paint' });
    expect(base.cell(T.tasks, draw, extra)).toBe('2026-12-25T10:03:00.000Z');
  });
  it('and also when an existing formula begins to ask for it', () => {
    const { base, draw, change } = filled();
    const extra = newId('field');
    base.store.structure(base.id, () => { base.insertField(T.tasks, extra, formula('IF(FALSE(), 1)')); return { value: null }; });
    base.clock.ms += 60_000;
    base.set(T.tasks, draw, { [t.name]: 'Sketch' });
    // The result stays empty, so only the time of the edit is new.
    change(extra, formula(`IF(LAST_MODIFIED_TIME({${t.name}}) = 1, 1)`));
    expect(base.records(T.tasks).find(({ id }) => id === draw)?.editedAt).toHaveProperty(t.name, '2026-12-25T10:01:00.000Z');
  });
  it('keeps large tables in memory if no stored cell changed, and shows what the database has', () => {
    const { base, trash } = filled();
    const same = () => {
      const fresh = new Memory(base.db, Infinity).hold(base.id);
      for (const id of Object.values(T)) expect(base.records(id)).toEqual([...fresh?.table(id)?.values() ?? []]);
    };
    const kept = () => Object.values(T).filter((id) => base.store.memory.loadedTables().includes(id)).length;
    same();
    const [text, double] = [newId('field'), newId('field')];
    base.store.structure(base.id, () => { base.insertField(T.projects, text, ['text', {}]); base.insertField(T.projects, double, formula(`{${p.cost}} * 2`)); return { value: null }; });
    expect(kept()).toBe(Object.values(T).length);
    same();
    trash(p.rate, '2026-12-25T11:00:00.000Z');
    expect(kept()).toBe(Object.values(T).length);
    same();
    trash(p.rate, null);
    expect(base.store.memory.loadedTables()).not.toContain(T.projects);
    same();
  });
  it('follows a renamed option', () => {
    const { base, draw, change } = filled();
    change(t.status, ['singleSelect', { options: [{ id: option.open, name: 'Later', color: 'blue' }] }]);
    expect(base.cell(T.tasks, draw, t.statusText)).toBe('Later');
  });
  it('shows another name everywhere when a table gets another primary field', () => {
    const { base, acme, site, draw } = filled();
    base.set(T.projects, site, { [p.name]: 'Site 2' });
    base.store.structure(base.id, (db) => { db.prepare('UPDATE tables SET primary_field_id = ? WHERE id = ?').run(p.name, T.projects); db.prepare('UPDATE tables SET primary_field_id = ? WHERE id = ?').run(t.hours, T.tasks); return { value: null }; });
    expect(base.cell(T.tasks, draw, t.clientText)).toBe('Site 2 for Acme');
    expect(base.cell(T.clients, acme, c.label)).toBe('Acme (2): 2.00');
    expect(base.wrongCells()).toEqual([]);
  });
  it('shows names in the new format and the new time zone of the base', () => {
    const { base, site, draw } = filled();
    const when = newId('field');
    base.store.structure(base.id, (db) => {
      base.insertField(T.projects, when, ['dateTime', { format: 'iso', hour12: false, timeZone: null }]);
      db.prepare('UPDATE tables SET primary_field_id = ? WHERE id = ?').run(when, T.projects);
      return { value: null };
    });
    base.set(T.projects, site, { [when]: '2026-12-25T23:30:00.000Z' });
    expect(base.cell(T.tasks, draw, t.clientText)).toMatch(/^2026-12-26 0?0:30 for Acme$/);
    base.store.structure(base.id, (db) => { db.prepare("UPDATE bases SET time_zone = 'UTC' WHERE id = ?").run(base.id); return { value: null }; });
    expect(base.cell(T.tasks, draw, t.clientText)).toMatch(/^2026-12-25 23:30 for Acme$/);
    base.store.structure(base.id, (db) => { db.prepare("UPDATE fields SET options = json_set(options, '$.format', 'us') WHERE id = ?").run(when); return { value: null }; });
    expect(base.cell(T.tasks, draw, t.clientText)).not.toMatch(/^2026/);
    expect(base.wrongCells()).toEqual([]);
  });
  it('shows an error while a needed field is in the trash, and the value again when it is back', () => {
    const { base, acme, site, trash } = filled();
    trash(t.hours, 't');
    expect(base.cell(T.projects, site, p.hours)).toMatchObject({ error: 'ERROR' });
    expect(base.cell(T.clients, acme, c.label)).toMatchObject({ error: 'ERROR' });
    expect(base.wrongCells()).toEqual([]);
    trash(t.hours, null);
    expect(base.cell(T.clients, acme, c.label)).toBe('Acme (2): Draw');
    base.store.structure(base.id, (db) => { db.prepare("UPDATE tables SET deleted_at = 't' WHERE id = ?").run(T.tasks); return { value: null }; });
    expect(base.cell(T.projects, site, p.hours)).toMatchObject({ error: 'ERROR' });
    expect(base.wrongCells()).toEqual([]);
  });
  it('notices cells that the change rewrote', () => {
    const { base, site, draw } = filled();
    base.store.structure(base.id, (db) => { db.prepare("UPDATE records SET cells = json_set(cells, '$.' || ?, 8) WHERE id = ?").run(t.hours, draw); return { value: null, rewritten: [T.tasks] }; });
    expect([base.cell(T.tasks, draw, t.hours), base.cell(T.projects, site, p.cost)]).toEqual([8, 80]);
  });
  it('undoes everything when the change fails', () => {
    const { base, site } = filled();
    expect(() => base.store.structure(base.id, (db) => { db.prepare("UPDATE fields SET deleted_at = 't' WHERE id = ?").run(t.hours); throw new Error('no'); })).toThrow('no');
    expect([base.cell(T.projects, site, p.hours), base.store.memory.schema(base.id)?.fields.has(t.hours)]).toEqual([2, true]);
  });
});

describe('as time passes', () => {
  const [a, b] = [newId('table'), newId('table')];
  const f = ids('name', 'day', 'link', 'today', 'now', 'next', 'soon', 'titles', 'dueToday', 'still');
  const dueToday = { match: 'all', items: [{ fieldId: f.day, operator: 'is', value: { mode: 'today', timeZone: 'Europe/Berlin' } }] };
  const world = () => {
    const base = new Base({
      [a]: { [f.name]: ['text'], [f.day]: ['date', { format: 'iso' }], [f.today]: formula(`{${f.name}} & " " & TODAY()`), [f.next]: formula(`{${f.today}} & "!"`), [f.now]: formula('NOW()'), [f.still]: formula(`{${f.name}}`) },
      [b]: { [f.soon]: ['text'], [f.link]: link(a, null), [f.dueToday]: count(f.link, dueToday), [f.titles]: lookup(f.link, f.next, dueToday) },
    });
    const [one, two] = [base.add(a, { [f.name]: 'One', [f.day]: '2026-12-25' }), base.add(a, { [f.name]: 'Two', [f.day]: '2026-12-26' })];
    const both = base.add(b, { [f.link]: [one, two] });
    base.events.length = 0;
    const tick = async (to: string) => { const since = base.clock.ms; base.clock.ms = Date.parse(to); await recalculateByClock(base.store, base.id, since, base.clock.ms); };
    return { base, one, two, both, tick };
  };
  it('changes only NOW() during the day and the rest at midnight of its zone', async () => {
    const { base, one, two, both, tick } = world();
    expect(base.cell(b, both, f.titles)).toEqual([{ recordId: one, value: 'One 2026-12-25!' }]);
    await tick('2026-12-25T22:55:00Z');
    expect([base.cell(a, one, f.now), base.cell(a, one, f.today), base.cell(b, both, f.dueToday)]).toEqual(['2026-12-25T22:55:00.000Z', 'One 2026-12-25', 1]);
    // Midnight in Berlin is 23:00 UTC.
    await tick('2026-12-25T23:05:00Z');
    expect(base.cell(a, one, f.next)).toBe('One 2026-12-26!');
    expect(base.cell(b, both, f.titles)).toEqual([{ recordId: two, value: 'Two 2026-12-26!' }]);
    expect(base.wrongCells()).toEqual([]);
  });
  it('writes no history, is no edit, and still tells who is listening', async () => {
    const { base, one, tick } = world();
    const stored = () => base.db.prepare('SELECT count(*) AS n FROM events').get()?.['n'];
    const before = [stored(), base.records(a).find((record) => record.id === one)?.modifiedAt];
    await tick('2026-12-26T10:00:00Z');
    expect([stored(), base.records(a).find((record) => record.id === one)?.modifiedAt]).toEqual(before);
    expect(base.events.length).toBeGreaterThan(0);
    expect(base.events.every((event) => event.cause.via === 'clock' && event.seq === 0)).toBe(true);
  });
  it('is no change that someone with the record open could run into', async () => {
    const { base, one, tick } = world();
    const save = (ifRevision: number) => () => updateRecords(base.store, base.gate, { tableId: a, records: [{ id: one, fields: { [f.name]: 'Uno' }, ifRevision }] });
    const seen = base.revision(a, one)!;
    await tick('2026-12-26T10:00:00Z');
    expect([base.revision(a, one), base.cell(a, one, f.today)]).toEqual([seen, 'One 2026-12-26']);
    save(seen)();
    expect(save(seen)).toThrow(/someone else/);
    // An automation that waits for it gets an event. With the revision of the change before, it must not stand in for that one.
    const automation = newId('automation');
    base.db.prepare("INSERT INTO automations (id, base_id, name, draft, live_version, state, position, created_at) VALUES (?, ?, 'A', '{}', 1, 'on', 1, 't')").run(automation, base.id);
    base.db.prepare("INSERT INTO automation_versions VALUES (?, 1, ?, 'published', NULL, 't')").run(automation, JSON.stringify({ trigger: { type: 'recordUpdated', tableId: a }, steps: [] }));
    await tick('2026-12-27T10:00:00Z');
    expect(base.db.prepare("SELECT revision FROM events WHERE json_extract(cause, '$.via') = 'clock' AND record_id = ?").all(one).map((row) => row['revision'])).toEqual([seen + 1]);
    base.db.exec("DELETE FROM events WHERE json_extract(cause, '$.via') <> 'clock'");
    expect(save(seen)).toThrow(/someone else/);
    expect([base.wrongCells(), base.records(a).length]).toEqual([[], 2]);
  });
  it('goes through a large table in slices and leaves others room in between', async () => {
    const { base, tick } = world();
    for (let round = 0; round < 25; round += 1) base.store.transaction(base.id, { userId: null, via: 'import' }, (stage) => {
      for (let index = 0; index < 100; index += 1) stage.create({ id: newId('record'), tableId: a, number: 100 + round * 100 + index, revision: 1, cells: {}, createdAt: stage.now, createdBy: null, modifiedAt: stage.now, modifiedBy: null });
    }, () => undefined);
    let commits = 0;
    base.store.onCommit(() => { commits += 1; });
    const running = tick('2026-12-27T10:00:00Z');
    const during = base.add(a, { [f.name]: 'Quick' });
    base.remove(a, base.records(a).at(-2)!.id);
    await running;
    expect(commits).toBeGreaterThan(4);
    expect(base.cell(a, during, f.today)).toBe('Quick 2026-12-27');
    expect(base.wrongCells()).toEqual([]);
  });
});
