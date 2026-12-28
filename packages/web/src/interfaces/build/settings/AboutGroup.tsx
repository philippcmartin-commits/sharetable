import { t, tCount } from '@sharetable/shared';
import type { PageConfig } from '@sharetable/shared';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Select } from '../../../parts/Select.tsx';
import { Labelled, TextField } from '../../../parts/TextField.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { askPage } from '../../askPage.ts';
import { useBuilding, useChange } from '../building.ts';
import { suggestPage } from '../new/suggest.ts';
import { Group } from './Group.tsx';
import styles from './Settings.module.css';

const MARKS = t('You can use **bold**, # headings, - lists and [links](https://…).');
export function Text({ label, value, most, hint, onChange }: { label: string; value: string; most: number; hint?: string; onChange: (text: string) => void }) {
  return <Labelled label={label} hint={hint}>{(ids) => <textarea {...ids} className={styles['area']} rows={3} maxLength={most} value={value} onChange={({ target }) => { onChange(target.value);
    }} />}</Labelled>;
}
/** Name and description of the page, and what a page without records has to say. */
export function AboutGroup({ name }: { name: string }) {
  const { config, base, pages, open, inside, pageId } = useBuilding();
  const change = useChange();
  const write = (key: 'description' | 'text', label: string) => (text: string): void => { change({ [key]: text }, label, key); };
  return (
    <Group id="about" title={t('Name and texts')} brief={name}>
      <div className={styles['row']}><span className={styles['name']}>{name}</span><Button look="quiet" icon="pencil" onClick={() => { askPage({ kind: 'renamePage', baseId: base.id, inside,
        page: { id: pageId, name, type: config.type } }); }}>{t('Rename')}</Button></div>
      <Text label={t('Description')} value={config.description} most={5000} hint={`${t('Stands below the name.')} ${MARKS}`} onChange={write('description', t('the change of the description'))} />
      {config.type === 'overview' && <Text label={t('Text on the page')} value={config.text} most={20_000} hint={MARKS} onChange={write('text', t('the change of the text'))} />}
      {config.type === 'form' && (
        <Setting label={t('Answers go into')} hint={t('With another table the questions begin anew.')}>
          <Select<string> label={t('Answers go into')} value={config.tableId} options={[...(base.tables.some(({ id }) => id === config.tableId) ? [] : [[config.tableId, t('Choose a table')] as const]),
            ...base.tables.map(({ id, name: table }) => [id, table] as const)]} onChange={(id) => {
            const next = suggestPage({ kind: 'form', table: base.tables.find((table) => table.id === id) ?? null, view: null }, name, base, pages);
            if (next) open.edit((now) => ({ ...next, description: now.description }), t('another table'));
          }} />
        </Setting>
      )}
    </Group>
  );
}
/** Of an overview: which pages it leads to, in which order. */
export function PagesGroup({ config }: { config: Extract<PageConfig, { type: 'overview' }> }) {
  const { pages, pageId } = useBuilding();
  const change = useChange();
  const { pageIds } = config;
  const set = (next: typeof pageIds, label: string): void => { change({ pageIds: next }, label); };
  const free = pages.filter(({ id }) => id !== pageId && !pageIds.includes(id));
  return (
    <Group id="pages" title={t('Pages')} brief={tCount(pageIds.length, 'Leads to {count}', 'Leads to {count}')}>
      {pageIds.map((id, index) => {
        const page = pages.find((one) => one.id === id);
        const name = page?.name ?? t('A deleted page');
        return (
          <div key={id} className={styles['row']}>
            <span className={styles['name']}>{name}</span>{page && !page.building?.isPublished && <span className={styles['soft']}>{t('not published yet')}</span>}
            <IconButton icon="up" label={t('Move {name} up', { name })} disabled={index === 0} onClick={() => { set(pageIds.toSpliced(index, 1).toSpliced(index - 1, 0, id), t('the move of a page')); }} />
            <IconButton icon="cross" label={t('Take out {name}', { name })} onClick={() => { set(pageIds.toSpliced(index, 1), t('taking out a page')); }} />
          </div>
        );
      })}
      {free.length > 0 && <Setting label={t('Add a page')}><Select<string> label={t('Add a page')} value="" options={[['', t('Choose a page')], ...free.map(({ id, name }) => [id, name] as const)]}
        onChange={(id) => { const page = free.find((one) => one.id === id); if (page) set([...pageIds, page.id], t('the new page in the list')); }} /></Setting>}
      <p className={styles['soft']}>{t('Readers only see pages that are published.')}</p>
    </Group>
  );
}
export const Title = ({ value, onChange }: { value: string; onChange: (title: string) => void }) => <TextField label={t('Title')} value={value} maxLength={120} autoComplete="off" onChange={onChange} />;
