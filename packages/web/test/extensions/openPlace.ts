import type { BaseDescription, ExtensionUse } from '@sharetable/shared';
import type { HostQuery } from '@sharetable/extension-kit/host';
import { heldInBase } from '../../src/extensions/frame/held.ts';
import type { AllHeld } from '../../src/extensions/frame/held.ts';
import { wire } from '../../src/extensions/frame/wiring.ts';
import { base, FakeBase, rec, use, when } from './fakeBase.ts';

export const madeUp = (): FakeBase => new FakeBase({
  tblTasks: {
    open1: { fldTitle: 'Paint', fldState: 'open', fldSecret: 'gold', fldHours: 3, fldWho: [{ id: rec('ann'), name: 'Ann' }] }, open2: { fldTitle: 'Build', fldState: 'open', fldSecret: 'tin', fldHours: 1, fldWho: [] },
    shut1: { fldTitle: 'Hide', fldState: 'shut', fldSecret: 'gold', fldHours: 9, fldWho: [] },
  },
  tblPeople: { ann: { fldName: 'Ann', fldTeam: 'red' }, bob: { fldName: 'Bob', fldTeam: 'blue' }, cem: { fldName: 'Cem', fldTeam: 'blue' } },
});

export const TITLE = { title: ['fldTitle'], who: ['fldWho'] };
export const open = when(['fldState', 'is', 'open']);
/** Shows title and people of open tasks. Everything may be changed but what the test takes away. */
export const place = (more: Parameters<typeof use>[2] = {}, shown: Parameters<typeof use>[1] = [{ fieldId: 'fldTitle', editable: true }, { fieldId: 'fldWho', editable: true }, { fieldId: 'fldState', shown: false }]) => (
  use(TITLE, shown, { filter: open, allowCreate: true, allowDelete: true, ...more }));
const query = (more: Partial<HostQuery> = {}): HostQuery => ({ filter: null, sort: [], search: '', limit: 100, ...more });
export function start(chosen: ExtensionUse, inside: BaseDescription = base()) {
  const now: { held: AllHeld } = { held: heldInBase(inside, chosen) };
  const [opened, refused]: [unknown[][], string[]] = [[], []];
  const wiring = wire({ name: 'Board', held: () => now.held, onOpen: (...given) => { opened.push(given); }, onFile: (shown) => { opened.push(['file', shown]); }, onRefused: (text) => { refused.push(text); } });
  // What a list told, one after the other.
  const news: any[] = [];
  return { now, wiring, opened, refused, news, watch: (wanted: Partial<HostQuery> = {}) => wiring.watch('tasks', query(wanted), (one) => { news.push(one); }), titles: () => news.at(-1)?.records?.map(({ fields }: any) => fields.fldTitle) };
}
