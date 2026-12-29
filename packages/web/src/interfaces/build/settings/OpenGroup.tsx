import { t } from '@toastable/shared';
import type { Id, PageSource, TableDescription } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Select } from '../../../parts/Select.tsx';
import { say } from '../../../parts/Toasts.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { goTo, interfacePlace } from '../../../state/place.ts';
import { loadInterfaces } from '../../../state/interfaces.ts';
import { freeName } from '../../../structure/freeName.ts';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { useBuilding } from '../building.ts';
import type { OpenPart } from '../building.ts';
import { sourceOf } from '../new/suggest.ts';
import { Group } from './Group.tsx';
import styles from './Settings.module.css';

/** What opens when somebody clicks a record. */
export function OpenGroup({ part, table, change }: { part: OpenPart['part']; table: TableDescription; change: OpenPart['change'] }) {
  const { pages } = useBuilding();
  const { source } = part;
  return (
    <Group id="open" title={t('Opened record')} brief={source.detailPageId ? pages.find(({ id }) => id === source.detailPageId)?.name ?? '' : t('Same fields')}>
      <OpenedOn table={table} source={source} onChange={(detailPageId) => { change((now) => ({ source: { ...now.source, detailPageId } }), t('the change of what opens')); }} />
    </Group>
  );
}
/** The pages for one record of this table. Which table a page shows isn't in the list of pages. */
export function useRecordPages(tableId: Id<'table'>): { data: { id: Id<'page'>; name: string }[] | null } {
  const { base, interfaceId, pages } = useBuilding();
  const records = pages.filter(({ type }) => type === 'record');
  return useLoad(`${tableId} ${records.map(({ id }) => id).join()}`, async () => {
    const read = await Promise.all(records.map(({ id }) => call('readPageDraft', { params: { baseId: base.id, interfaceId, pageId: id } }).catch(() => null)));
    return read.flatMap((page) => (page?.config.type === 'record' && page.config.source.tableId === tableId ? [{ id: page.id, name: page.name }] : []));
  });
}
/** The choice of a page for records of this table, and a way to make one. */
export function OpenedOn({ table, source, onChange: choose }: { table: TableDescription; source: PageSource; onChange: (detailPageId: Id<'page'> | null) => void }) {
  const { base, interfaceId, pages } = useBuilding();
  const fitting = useRecordPages(table.id);
  const { busy, submit, error } = useSubmit(async () => {
    const name = freeName(t('One of {table}', { table: table.name }), pages.map((page) => page.name));
    const shown = source.fields.filter((field) => field.shown).map(({ fieldId }) => fieldId);
    const made = await call('createPage', { params: { baseId: base.id, interfaceId }, body: { name, draft: { type: 'record', description: '', buttons: [], source: sourceOf(table.id,
      shown, { allowComments: source.allowComments }) } } });
    choose(made.id);
    await loadInterfaces();
    say(t('"{name}" opens for a record now. Publish it too, so that readers see it.', { name }), { action: { label: t('Build it'), run: () => { goTo(interfacePlace(base.id, { interfaceId, pageId: made.id,
      isBuilding: true })); } } });
  });
  const known = fitting.data ?? [];
  const isKnown = source.detailPageId === null || known.some(({ id }) => id === source.detailPageId);
  const options: [string, string][] = [['', t('The fields that are shown here')], ...known.map(({ id, name }): [string, string] => [id, name]), ...(isKnown ? [] : [[source.detailPageId ?? '',
    fitting.data ? t('A page that doesn\'t fit') : '…'] as [string, string]])];
  return (
    <>
      <Setting label={t('A click on a record shows')} hint={t('A page of its own can show more fields than the list, and others can be changed there.')}><Select<string> label={t('A click on a record shows')}
        value={source.detailPageId ?? ''} options={options} onChange={(id) => { choose(id === '' ? null : id as Id<'page'>); }} /></Setting>
      <div className={styles['row']}>
        <Button icon="plus" busy={busy} onClick={submit}>{t('Make a page for it')}</Button>
        {source.detailPageId && isKnown && <Button look="quiet" icon="pencil" onClick={() => { goTo(interfacePlace(base.id, { interfaceId, pageId: source.detailPageId, isBuilding: true }));
          }}>{t('Build that page')}</Button>}
      </div>
      <FormError>{error}</FormError>
    </>
  );
}
