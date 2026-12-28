import type { Id, MoveState } from '@sharetable/shared';
import { studio } from '../pages/studio.ts';

/** The studio with short ways to take and restore snapshots. */
export async function snapshotOffice() {
  const s = await studio();
  const all = `${s.inBase}/snapshots`;
  const settled = (): Promise<void> => s.running.parts.moving.settled();
  const finished = async (who: string, move: MoveState): Promise<MoveState> => { await settled(); return s.must(who, 'GET', `/moves/${move.id}`); };
  const inWorkspace = (who: string, role: string) => s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'user', id: s.people.get(who) }, scope: { level: 'workspace', id: s.workspaceId }, role });
  return {
    ...s, all, settled, finished, inWorkspace,
    /** Sessions end meanwhile, so Ada signs in again. */
    async later(ms: number): Promise<void> { s.clock.ms += ms; await s.signIn('ada'); },
    async take(name = 'Before', who = 'ada'): Promise<Id<'snapshot'>> {
      const { status, problem, snapshotId } = await finished(who, await s.must(who, 'POST', all, { name }));
      if (status !== 'ready' || !snapshotId) throw new Error(`${status} ${problem}`);
      return snapshotId;
    },
    async restore(id: string, who = 'ada', name?: string): Promise<Id<'base'>> {
      const { status, problem, baseId } = await finished(who, await s.must(who, 'POST', `${all}/${id}/restore`, name === undefined ? {} : { name }));
      if (status !== 'ready' || !baseId) throw new Error(`${status} ${problem}`);
      return baseId;
    },
    /** The table of the copy with this name, as somebody sees it. */
    async tableIn(baseId: string, name: string, who = 'ada'): Promise<{ id: Id<'table'>; fields: { id: Id<'field'>; name: string }[] } | undefined> {
      const { status, body } = await s.send(who, 'GET', `/bases/${baseId}`);
      return status === 200 ? body.tables.find((table: { name: string }) => table.name === name) : undefined;
    },
  };
}
export type SnapshotOffice = Awaited<ReturnType<typeof snapshotOffice>>;
