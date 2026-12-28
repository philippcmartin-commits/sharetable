import { describe, expect, it } from 'vitest';
import type { CoveredTable, FilterGroup, Id, PublishClient, PublishPlan } from '@sharetable/shared';
import { decided, keyOf, limitFor } from '../../../src/interfaces/build/publish/decided.ts';
import type { Chosen } from '../../../src/interfaces/build/publish/decided.ts';

const filter = { match: 'all', items: [{ fieldId: 'fldA', operator: 'is', value: 'Acme' }] } as unknown as FilterGroup;
const table = (id: string, sees: CoveredTable['sees'] = 'all', fixed = false): CoveredTable => ({ tableId: id as Id<'table'>, name: id, sees, as: 'records', totals: [], fixed });
const client = (kind: PublishClient['kind'], id: string | null, tables: CoveredTable[], before: string[] = []): PublishClient => ({ kind, id: id as Id<'group'> | null, name: id, members: 1, tables, before: before as Id<'table'>[] });
const plan = (...clients: PublishClient[]): PublishPlan => ({ clients, count: clients.length, open: [], links: null });
const acme = client('group', 'acme', [table('jobs'), table('bills')]);
const cleo = client('person', 'cleo', [table('jobs')]);
const said = (...all: [PublishClient, number, string, Chosen[string]][]): Chosen => Object.fromEntries(all.map(([who, index, id, limit]) => [keyOf(who, index, id), limit]));

describe('what is decided before publishing', () => {
  it('waits for a word about every open table of everybody', () => {
    expect(decided(plan(acme), {}, true).gap).toBe('choice');
    const jobs = said([acme, 0, 'jobs', { sees: 'none', filter: null }]);
    expect(decided(plan(acme), jobs, true)).toEqual({ gap: 'choice', rules: [{ principal: { type: 'group', id: 'acme' }, tableId: 'jobs', records: 'none' }], open: [] });
    const both = { ...jobs, ...said([acme, 0, 'bills', { sees: 'all', filter: null }]) };
    expect(decided(plan(acme), both, false)).toMatchObject({ gap: null, open: ['bills'] });
    // What was said about the group doesn't count for a person.
    expect(decided(plan(acme, cleo), both, true).gap).toBe('choice');
  });
  it('makes a rule for each of them, and names a table that stays open for one', () => {
    const chosen = said([acme, 0, 'jobs', { sees: 'some', filter }], [acme, 0, 'bills', { sees: 'none', filter: null }], [cleo, 1, 'jobs', { sees: 'all', filter: null }]);
    expect(decided(plan(acme, cleo), chosen, false)).toEqual({ gap: null, open: ['jobs'], rules: [{ principal: { type: 'group', id: 'acme' }, tableId: 'jobs', records: filter }, { principal: { type: 'group', id: 'acme' }, tableId: 'bills', records: 'none' }] });
    expect(decided(plan(cleo), said([cleo, 0, 'jobs', { sees: 'none', filter: null }]), false).rules).toEqual([{ principal: { type: 'user', id: 'cleo' }, tableId: 'jobs', records: 'none' }]);
  });
  it('does not take "some" without a condition for a limit', () => {
    for (const none of [null, { match: 'all', items: [] } as unknown as FilterGroup]) expect(decided(plan(cleo), said([cleo, 0, 'jobs', { sees: 'some', filter: none }]), true)).toEqual({ gap: 'condition', rules: [], open: [] });
  });
  it('begins with what they see already, and asks nothing about what a rule limits', () => {
    const old = client('group', 'acme', [table('jobs'), table('bills', 'some', true), table('notes', 'none', true)], ['jobs']);
    expect(limitFor(old, 0, 'jobs' as Id<'table'>, {}).sees).toBe('all');
    expect(decided(plan(old), {}, false)).toEqual({ gap: null, rules: [], open: ['jobs'] });
  });
  it('makes no rule for an open invite, but asks about it', () => {
    const invites = [client('invite', null, [table('jobs', 'all', true)]), client('invite', null, [table('jobs', 'all', true)])] as const;
    const one = said([invites[0], 0, 'jobs', { sees: 'all', filter: null }]);
    expect(decided(plan(...invites), one, false).gap).toBe('choice');
    expect(decided(plan(...invites), { ...one, ...said([invites[1], 1, 'jobs', { sees: 'all', filter: null }]) }, false)).toEqual({ gap: null, rules: [], open: ['jobs'] });
  });
  it('needs a yes from somebody who may not know who has the interface', () => {
    const told: PublishPlan = { clients: null, count: 2, open: [{ tableId: 'jobs' as Id<'table'>, name: 'Jobs' }], links: null };
    expect(decided(told, {}, false).gap).toBe('choice');
    expect(decided(told, {}, true)).toEqual({ gap: null, rules: [], open: ['jobs'] });
    expect(decided({ ...told, open: [] }, {}, false).gap).toBeNull();
  });
});
