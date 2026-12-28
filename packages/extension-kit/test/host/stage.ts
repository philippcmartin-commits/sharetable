import type { ExtensionManifest, ToFrame } from '@sharetable/shared';
import { extensionManifestSchema } from '@sharetable/shared';
import { openFrame } from '../../src/host/openFrame.ts';
import type { AppSide, ChosenField, Opening, Place } from '../../src/host/given.ts';

export const manifest: ExtensionManifest = extensionManifestSchema.parse({
  name: 'Tasks', needs: {
    tables: [
      { key: 'tasks', label: 'Tasks', may: ['create', 'update'], fields: [{ key: 'title', label: 'Title' }, { key: 'columns', label: 'More', many: true, optional: true }, { key: 'due', label: 'Due', optional: true }] },
      { key: 'people', label: 'People', fields: [{ key: 'name', label: 'Name' }] },
    ],
    settings: [{ key: 'days', label: 'Days', type: 'number', default: 7, min: 1, max: 30 }],
  },
});
export const field = (id: string, more: Partial<ChosenField> = {}): ChosenField => ({ id, name: `Name of ${id}`, type: 'text', look: { as: 'text' }, editable: true, ...more });
export const now: Opening['now'] = {
  tables: { tasks: { name: 'Projects', may: ['create', 'update', 'delete'], fields: { title: [field('fldTitle')], columns: [field('fldOne'), field('fldTwo', { editable: false })] } }, people: { name: 'Staff', may: ['update'], fields: { name: [field('fldName')] } } },
  settings: { days: 99, other: 'not in the manifest' }, person: { id: 'usrAda', name: 'Ada' }, theme: 'dark', timeZone: 'Europe/Berlin',
};
export const REC = 'recAAAAAAAAAAAAAA';

/** A frame without a browser: whoever plays it has the other end of the port and says what it wants. */
export async function play(app: Partial<AppSide> = {}, more: Partial<Opening> = {}, loads = true) {
  const calls: [string, ...unknown[]][] = [];
  const note = (name: string) => (...given: unknown[]): void => { calls.push([name, ...given]); };
  const attributes = new Map<string, string>();
  const heard: ToFrame[] = [];
  let load = (): void => {};
  let port: MessagePort | undefined;
  let isThere = false;
  const element = { isConnected: true, style: { position: '', inset: '', display: '' }, focus() {}, matches: () => false, closest: () => null };
  const cover = { ...element, setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {} };
  const frame = {
    ...element,
    setAttribute(name: string, value: string) { if (isThere) throw new Error('Too late: the element is in the page'); attributes.set(name, value); },
    addEventListener(_type: 'load', on: () => void) { load = on; }, remove() { isThere = false; calls.push(['removed']); },
    contentWindow: { postMessage(_message: unknown, _target: string, [given]: MessagePort[]) { port = given; if (port) port.onmessage = ({ data }: { data: ToFrame }) => { heard.push(data); }; } },
  };
  const place: Place = {
    // Without a window nobody has a keyboard. `tools/browser/flows/extensionKeys.ts` tries that with a real one.
    ownerDocument: { createElement: ((name: string) => (name === 'iframe' ? frame : cover)) as Place['ownerDocument']['createElement'], activeElement: null, defaultView: null, hasFocus: () => false, addEventListener() {}, removeEventListener() {} },
    append() { isThere = true; },
  };
  const side: AppSide = {
    watch: (...given) => { note('watch')(...given.slice(0, 2)); return () => { calls.push(['stopped']); }; }, create: async (...given) => { note('create')(...given); return [REC]; }, update: async (...given) => { note('update')(...given); },
    remove: async (...given) => { note('remove')(...given); }, open: note('open'), openFile: note('openFile'), picture: async (...given) => { note('picture')(...given); return null; }, trouble: note('trouble'), shown: note('shown'), hangs: note('hangs'), ended: note('ended'), ...app,
  };
  const opened = openFrame(place, { address: '/frame', title: 'Tasks', code: 'code', css: 'css', manifest, now, ...more }, side);
  if (loads) load();
  const settle = async (): Promise<void> => { for (let turn = 0; turn < 6; turn += 1) await new Promise((resolve) => { setTimeout(resolve, 2); }); };
  await settle();
  return {
    opened, calls, heard, attributes, load: () => { load(); }, settle, named: (name: string) => calls.filter(([one]) => one === name),
    /** Exactly this, whatever it is. */ async raw(...messages: unknown[]) { for (const message of messages) port?.postMessage(message); await settle(); },
    async say(...messages: object[]) { for (const message of messages) port?.postMessage(JSON.stringify(message)); await settle(); },
    [Symbol.dispose]() { opened.end(); port?.close(); },
  };
}
