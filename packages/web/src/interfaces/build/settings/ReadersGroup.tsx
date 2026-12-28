import { t } from '@sharetable/shared';
import type { PageConfig, TableDescription } from '@sharetable/shared';
import { operatorsOf } from '../../../filter/conditions.ts';
import { ChoiceList } from '../../../parts/ChoiceList.tsx';
import { Check, Setting } from '../../../structure/settings/Setting.tsx';
import { useBuilding } from '../building.ts';
import type { OpenPart } from '../building.ts';
import type { Part } from '../draft/used.ts';
import { Group } from './Group.tsx';

const MOST = 20;
/** What readers may do with the records besides reading them, and how they find something. */
export function ReadersGroup({ part, table, change }: { part: Exclude<Part, { measure: object }>; table: TableDescription; change: OpenPart['change'] }) {
  const { base } = useBuilding();
  const { source } = part;
  const allow = (changes: Partial<typeof source>): void => { change((now) => ({ source: { ...now.source, ...changes } }), t('the change of what readers may do')); };
  const page: Extract<PageConfig, { type: 'list' }> | null = 'userFilters' in part ? part : null;
  const isOne = 'type' in part && part.type === 'record';
  const editable = source.fields.filter((field) => field.editable).length;
  const may = [source.allowCreate && t('add'), source.allowDelete && t('delete'), source.allowComments && t('comment|what somebody may do')].filter(Boolean);
  return (
    <Group id="readers" title={t('Readers can')} brief={may.length > 0 ? may.join(', ') : t('only read')}>
      {!isOne && <Check checked={source.allowCreate} onChange={(allowCreate) => { allow({ allowCreate }); }} hint={source.allowCreate && editable === 0
        ? t('No field can be changed yet, so new records stay empty. Allow it for each field above.') : undefined}>{t('Add records')}</Check>}
      <Check checked={source.allowDelete} onChange={(allowDelete) => { allow({ allowDelete }); }}>{t('Delete records')}</Check>
      <Check checked={source.allowComments} onChange={(allowComments) => { allow({ allowComments }); }} hint={source.allowComments ? t('They see all comments of a record, also those from the table.')
        : undefined}>{t('Read and write comments')}</Check>
      {page && <Check checked={page.search} onChange={(search) => { change(() => ({ search }), t('the change of the search')); }}>{t('Search in the fields that are shown')}</Check>}
      {page && (
        <Setting label={t('Filters that readers can set')} plain hint={t('They only narrow down what the page shows.')}>
          <ChoiceList label={t('Filters that readers can set')} many chosen={page.userFilters} choices={table.fields.filter((field) => operatorsOf(field, base).length > 0).map(({ id, name }) => ({ id,
            name }))}
            onChange={(ids) => { change(() => ({ userFilters: ids.slice(0, MOST) }), t('the change of the filters for readers')); }} />
        </Setting>
      )}
      <p>{t('What a page allows also needs a role that allows it. A Viewer only reads, whatever is set here.')}</p>
    </Group>
  );
}
