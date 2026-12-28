import { t } from '@sharetable/shared';
import type { BaseDescription, Id, PageType } from '@sharetable/shared';
import { ExtensionToAdd } from '../../../extensions/choosing/ExtensionToAdd.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import { Select } from '../../../parts/Select.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { PAGE_ICONS } from '../../pageIcons.ts';
import { viewsFor } from './suggest.ts';
import { nameFor } from './wish.ts';
import type { PageWish } from './wish.ts';
import styles from './New.module.css';

const KINDS: readonly (readonly [PageType, string, string])[] = [
  ['list', t('A list of records'), t('As a table, a board, a calendar or a gallery.')], ['dashboard', t('A dashboard'), t('Numbers, charts, lists and texts.')], ['form', t('A form'), t('People send in new records.')],
  ['record', t('One record'), t('Everything about one record at a time.')], ['overview', t('An overview'), t('A text and the way to other pages.')],
  ['extension', t('An extension'), t('Whatever somebody has written for this workspace.')],
];
/** The question what a page should show. The rest is suggested from the answer. */
export function NewPageFields({ base, wish, taken, onChange }: { base: BaseDescription; wish: PageWish; /** Names of the other pages. */ taken: readonly string[];
  onChange: (wish: PageWish) => void }) {
  const table = base.tables.find(({ id }) => id === wish.tableId);
  const views = table && (wish.kind === 'list' || wish.kind === 'record') ? viewsFor(table) : [];
  return (
    <>
      <fieldset className={styles['kinds']}>
        <legend>{t('What should the page show?')}</legend>
        {KINDS.map(([kind, label, text]) => {
          const isImpossible = kind !== 'overview' && kind !== 'extension' && base.tables.length === 0;
          return (
            <label key={kind} data-chosen={wish.kind === kind || undefined}>
              <input type="radio" name="kind" value={kind} checked={wish.kind === kind} disabled={isImpossible} onChange={() => { onChange({ ...wish, kind }); }} />
              <Icon name={PAGE_ICONS[kind]} /><span><strong>{label}</strong><small>{text}</small></span>
            </label>
          );
        })}
      </fieldset>
      {base.tables.length === 0 && <p>{t('There is no table yet that you can open, so there are no records to show.')}</p>}
      {wish.kind === 'extension' && <ExtensionToAdd baseId={base.id} chosen={wish.extension} onChange={(extension) => { onChange({ ...wish, extension }); }} />}
      {wish.kind !== 'overview' && wish.kind !== 'extension' && base.tables.length > 0 && (
        <Setting label={wish.kind === 'form' ? t('Answers go into') : t('Records of')}><Select<string> label={wish.kind === 'form' ? t('Answers go into') : t('Records of')} value={wish.tableId ?? ''}
          options={base.tables.map(({ id, name }) => [id, name])}
          onChange={(id) => { onChange({ ...wish, tableId: id as Id<'table'>, viewId: null }); }} /></Setting>
      )}
      {views.length > 1 && (
        <Setting label={t('Begin like the view')} hint={t('With its fields, order and conditions. Later changes of the view don\'t change the page.')}><Select<string> label={t('Begin like the view')}
          value={wish.viewId ?? views[0]?.id ?? ''} options={views.map(({ id, name }) => [id, name])}
          onChange={(id) => { onChange({ ...wish, viewId: id as Id<'view'> }); }} /></Setting>
      )}
      <TextField label={t('Name of the page')} value={wish.name ?? nameFor(wish, base, taken)} maxLength={255} autoComplete="off" onChange={(name) => { onChange({ ...wish, name }); }} />
    </>
  );
}
