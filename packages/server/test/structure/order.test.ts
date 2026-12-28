import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { createView, movePlace } from '../../src/data/structure/index.ts';
import { code, office } from './office.ts';
import { view } from './workshop.ts';

describe('another order', () => {
  const setUp = () => {
    const o = office();
    const place = { baseId: o.base.id, tableId: o.clients };
    const add = (name: string, who: Id<'user'>, personal = false) => createView(o.context, o.as(who), place, view({}, { name, personal })).id;
    const tables = () => o.describeFor(o.viewer).tables.map(({ name }) => name);
    const views = (who = o.viewer) => o.tableFor(who, o.clients).views.map(({ name }) => name);
    const move = (who: Id<'user'>, id: Id<'table'> | Id<'view'>, before: Id<'table'> | Id<'view'> | null) => code(() => { movePlace(o.context, o.as(who), o.base.id, id, before); });
    return { ...o, add, tables, views, move };
  };
  it('of tables is for those who build, and everyone sees it', () => {
    const { clients, projects, creator, editor, tables, move } = setUp();
    expect(tables()).toEqual(['Clients', 'Projects']);
    expect(move(editor, projects, clients)).toBe('notAllowed');
    expect(move(creator, projects, clients)).toBe('done');
    expect(tables()).toEqual(['Projects', 'Clients']);
    expect(move(creator, projects, null)).toBe('done');
    expect(tables()).toEqual(['Clients', 'Projects']);
  });
  it('of views keeps personal ones of other people where they are, and tells nothing about them', () => {
    const { creator, editor, viewer, add, views, move } = setUp();
    const [b, own, c] = [add('B', creator), add('Own', editor, true), add('C', creator)];
    expect(move(creator, c, b)).toBe('done');
    expect(views()).toEqual(['All records', 'C', 'B']);
    expect(views(editor)).toEqual(['All records', 'C', 'B', 'Own']);
    expect(move(editor, own, c)).toBe('done');
    expect(views(editor)).toEqual(['All records', 'Own', 'C', 'B']);
    expect([move(editor, b, null), move(viewer, own, null)]).toEqual(['notAllowed', 'notFound']);
    expect(move(creator, b, own)).toBe('notFound');
  });
  it('needs something of the same table that is still there', () => {
    const { clients, projects, creator, tableFor, move } = setUp();
    const [ofClients, ofProjects] = [clients, projects].map((id) => tableFor(creator, id).views[0]!.id) as [Id<'view'>, Id<'view'>];
    expect(move(creator, ofClients, ofProjects)).toBe('notFound');
    expect(move(creator, clients, 'tbl00000000000000')).toBe('notFound');
  });
});
