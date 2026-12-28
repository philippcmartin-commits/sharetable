import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { AutomationView, CreatedSync, MoveState } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { mailStep, say, studio } from '../automationMail/studio.ts';
import { ask } from '../forms/house.ts';
import { snapshotOffice } from '../moving/snapshotOffice.ts';
import { csvLine } from '../../src/data/files/csv.ts';

/** Ways around the fixes of 2026-12-27, by somebody who read them. */
const NONE = { title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false };

describe('the share of the emails that strangers can use up', () => {
  it('counts also behind a sync into another base', async () => {
    const s = await studio();
    const { office } = s;
    await s.settings({ mailsPerDay: 4 });
    const other = (await office.must('ada', 'POST', `/workspaces/${office.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
    const copy: CreatedSync = await office.must('ada', 'POST', `/bases/${other}/syncs`, { sourceTableId: office.tasks, fields: [{ fieldId: office.name }] });
    const settled = async () => { await office.settled(); await office.running.parts.syncs.quiet(); await office.settled(); await s.round(); };
    await settled();
    const { id }: AutomationView = await office.must('ada', 'POST', `/bases/${other}/automations`, { name: 'Tell', draft: { trigger: { type: 'recordCreated', tableId: copy.tableId }, steps: [mailStep({ to: say('kim@example.com') })] } });
    await office.must('ada', 'POST', `/bases/${other}/automations/${id}/publish`, { andSwitchOn: true });

    const form = await office.must('ada', 'POST', `${office.inBase}/tables/${office.tasks}/views`, { name: 'Form', config: { type: 'form', ...NONE, fields: [ask(office.name)] } });
    await office.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
    const { secret } = await office.must('ada', 'POST', `${office.inBase}/forms/${form.id}/links`, { name: 'Fair' });
    const post = async (path: string, body: object) => (await fetch(`${office.running.url}/api/v1${path}`, { method: 'POST', headers: { origin: office.running.url, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<any>;
    for (let time = 0; time < 5; time += 1) {
      const { startedAt } = await post('/forms/open', { secret });
      office.clock.ms += 20_000;
      await post('/forms/send', { secret, startedAt, key: randomUUID(), trap: '', values: { [office.name]: `x${time}` } });
      await settled();
    }
    expect(s.fake.taken.length).toBeGreaterThan(0);
    expect(s.fake.taken.length).toBeLessThanOrEqual(2);
  }, 30_000);
});

describe('a CSV file that a program parts by another sign', () => {
  /** As spreadsheets and Python's `csv` read it: a quote opens a cell only at its start, and what follows the closing one belongs to the cell. */
  function cellsWith(separator: string, line: string): string[] {
    const cells: string[] = [];
    for (let at = 0; at <= line.length; at += 1) {
      let cell = '';
      if (line[at] === '"') {
        for (at += 1; at < line.length; at += 1) { if (line[at] !== '"') cell += line[at]; else if (line[at + 1] === '"') { cell += '"'; at += 1; } else break; }
        at += 1;
      }
      for (; at < line.length && line[at] !== separator; at += 1) cell += line[at];
      cells.push(cell);
    }
    return cells;
  }
  it.each([[',', ';'], [';', ','], [',', '\t'], [';', '\t']] as const)('written with %j and read by %j has no formula behind a quote', (written, read) => {
    const texts = [`a${read}"=1+1${read}`, `a${read}"@SUM(1)${read}b`, `a${read} "=1+1${read}`, `a${read}""=1+1${read}`];
    const formulas = texts.map((text) => cellsWith(read, csvLine(['Name', text, 'end'], true, written).trimEnd()).filter((cell) => /^\s*[=+@-]/.test(cell)));
    expect(formulas).toEqual(texts.map(() => []));
  });
});

describe('a copy of a base', () => {
  it('gives no more rights to somebody who has theirs through a group', async () => {
    const s = await snapshotOffice();
    const { id: role } = await s.must('ada', 'POST', '/roles', { name: 'Team lead', rank: 85, permissions: ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'interface.edit', 'base.manage', 'access.manage'] });
    await s.person('bob', null);
    const bob = s.people.get('bob')!;
    const { id: group } = await s.must('ada', 'POST', '/groups', { name: 'Leads' });
    await s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'group', id: group }, scope: { level: 'workspace', id: s.workspaceId }, role });
    await s.must('ada', 'PATCH', `/groups/${group}`, { add: [bob] });
    await s.signIn('bob');
    const { id } = await s.must('bob', 'POST', `${s.inBase}/duplicate`, {});
    await s.settled();
    const move: MoveState = await s.must('bob', 'GET', `/moves/${id}`);
    const table = await s.tableIn(move.baseId!, 'Tasks', 'bob');
    expect((await s.send('bob', 'POST', `/bases/${move.baseId}/tables/${table!.id}/exports`, { viewId: null })).status).toBe(403);
    const grant = { principal: { type: 'user', id: bob }, scope: { level: 'base', id: move.baseId } };
    for (const permission of ['export', 'mail.send', 'script.edit']) expect((await s.send('bob', 'PUT', `/bases/${move.baseId}/permissions`, { ...grant, permission })).status).toBe(403);
    expect((await s.send('bob', 'PUT', `/bases/${move.baseId}/access`, { ...grant, role: 'owner' })).status).toBe(403);
  }, 30_000);
});
