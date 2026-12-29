import { lazy, Suspense, useState, useMemo } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, Id, TableDescription, ViewDescription } from '@toastable/shared';
import { Board } from '../boards/Board.tsx';
import { GridCards } from '../boards/GridCards.tsx';
import { useRemembered } from '../boards/useRemembered.ts';
import { changedFields, columnsOf, movedFields } from '../grid/columns.ts';
import type { Column, GridConfig } from '../grid/columns.ts';
import { openDependencies } from '../dependencies/openDependencies.ts';
import { Grid } from '../grid/Grid.tsx';
import { WIDEST } from '../grid/sizes.ts';
import { summariesFor, summaryName } from '../grid/summaryText.ts';
import { fieldIn, lookOf } from '../fields/look.ts';
import { IconButton } from '../parts/Button.tsx';
import { Loading } from '../parts/Loading.tsx';
import { Menu } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { useMedia } from '../parts/useMedia.ts';
import { basePlace, goTo } from '../state/place.ts';
import { useStore } from '../state/store.ts';
import { AskStructure } from '../structure/AskStructure.tsx';
import { useFieldActions } from '../structure/useFieldActions.ts';
import type { ListConfig } from '../table/viewConfig.ts';
import { fieldMenu } from './fieldMenu.ts';
import { Outdated } from './Outdated.tsx';
import { useOpenTable } from './useOpenTable.ts';
import type { OpenTable } from './useOpenTable.ts';
import { SyncNotice } from '../syncs/SyncNotice.tsx';
import { ViewBar } from './ViewBar.tsx';
import { WidthDialog } from './WidthDialog.tsx';
import styles from './ViewScreen.module.css';

const DependenciesPanel = lazy(() => import('../dependencies/DependenciesPanel.tsx'));
const RecordPanel = lazy(() => import('../record/RecordPanel.tsx'));

const closeDependencies = (): void => { openDependencies.set(null); };

interface Props { base: BaseDescription; table: TableDescription; view: ViewDescription; saved: ListConfig; recordId: Id<'record'> | null }
/** One view of a table: the bar with its settings, and below it the records. */
export function ViewScreen({ base, table, view, saved, recordId }: Props) {
  const [search, setSearch] = useState('');
  const open = useOpenTable(base, table, view, saved, search);
  if (!open) return <Loading />;
  return <Opened base={base} table={table} view={view} recordId={recordId} open={open} search={search} onSearch={setSearch} />;
}
type OpenedProps = Omit<Props, 'saved'> & { open: OpenTable; search: string; onSearch: (search: string) => void };
function Opened({ base, table, view, recordId, open, search, onSearch }: OpenedProps) {
  const isSmall = useMedia('(max-width: 699px)');
  const [small, setSmall] = useRemembered(view.id, 'small', ['cards', 'columns']);
  // Here and not in the grid, because a narrow window shows cards instead and must not take a dialog away.
  const fieldActions = useFieldActions(base, table, open.draft);
  const show = (next: Id<'record'> | null): void => { goTo(basePlace(base.id, { tableId: table.id, viewId: view.id, recordId: next })); };
  const asked = useStore(openDependencies);
  // Not while somebody else has it in the trash.
  const dependencies = asked && fieldIn(base, asked);
  const props = { base, table, view, open, search, onOpen: show };
  return (
    <>
      <ViewBar base={base} table={table} view={view} open={open} search={search} onSearch={onSearch}>
        {isSmall && open.config.type === 'grid' && (
          <IconButton icon={small === 'cards' ? 'grid' : 'gallery'} label={small === 'cards' ? t('Show as columns') : t('Show as cards')} onClick={() => { setSmall(small === 'cards' ? 'columns' : 'cards'); }} />
        )}
      </ViewBar>
      <Outdated data={open.data} />
      <SyncNotice base={base} table={table} />
      <div className={styles['screen']}>
        <div className={styles['records']}>
          {open.config.type !== 'grid' ? <Board {...props} config={open.config} />
            : isSmall && small === 'cards' ? <GridCards {...props} config={open.config} />
            : <GridScreen base={base} table={table} open={open} isSearched={search !== ''} config={open.config} fieldActions={fieldActions} onOpen={show} onDependencies={(id) => { openDependencies.set(id); if (recordId) show(null); }} />}
        </div>
        {recordId && <Suspense><RecordPanel base={base} table={table} shown={open.config.fields} data={open.data} changes={open.changes} recordId={recordId} viewId={view.id} onOpen={show} onClose={() => { show(null); }} /></Suspense>}
        {dependencies && !recordId && <Suspense><DependenciesPanel base={base} field={dependencies} onClose={closeDependencies} /></Suspense>}
      </div>
      <AskStructure base={base} asking={fieldActions.asking} onClose={fieldActions.onClose} />
    </>
  );
}
interface GridProps extends Pick<Props, 'base' | 'table'> {
  open: OpenTable; config: GridConfig; isSearched: boolean; fieldActions: ReturnType<typeof useFieldActions>; onOpen: (recordId: Id<'record'>) => void; onDependencies: (fieldId: Id<'field'>) => void;
}
function GridScreen({ base, table, open: { data, changes, draft }, config, isSearched, fieldActions: { onAdd, actionsFor }, onOpen, onDependencies }: GridProps) {
  const [menu, setMenu] = useState<{ anchor: Element | DOMRect; items: MenuItem[]; label: string } | null>(null);
  // While an edge is dragged only the screen knows the new width.
  const [width, setWidth] = useState<{ id: string; width: number } | null>(null);
  const shown = useMemo(() => (width ? { ...config, fields: changedFields(table, config.fields, [width.id], { width: width.width }) } : config), [config, width, table]);
  const columns = columnsOf(table, shown.fields);
  const change = (changes: Partial<GridConfig>): void => { draft.change(changes); };
  const [measured, setMeasured] = useState<Column | null>(null);
  const setField = (id: string, changes: Partial<GridConfig['fields'][number]>): void => { change({ fields: changedFields(table, config.fields, [id], changes) }); };
  const openSummary = (field: FieldDescription, anchor: Element | DOMRect): void => {
    const look = lookOf(field, base);
    const now = config.fields.find(({ fieldId }) => fieldId === field.id)?.summary;
    setMenu({ anchor, label: t('Summary of {field}', { field: field.name }), items: [{ label: t('None|summary'), checked: !now, onSelect: () => { setField(field.id, { summary: undefined }); } },
      ...summariesFor(field, look).map((kind) => ({ label: summaryName(kind, look), checked: kind === now, onSelect: () => { setField(field.id, { summary: kind }); } }))] });
  };
  return (
    <>
      <Grid base={base} table={table} data={data} changes={changes} config={shown} isSearched={isSearched} onOpen={onOpen} onSummary={(at, anchor) => { const field = columns[at]?.field; if (field) openSummary(field, anchor); }}
        header={{
          onAddField: onAdd,
          onMenu: (at, anchor) => {
            const column = columns[at];
            if (column) setMenu({ anchor, label: column.field.name, items: fieldMenu({ table, config, column, change, actions: actionsFor(column.field),
              onSummary: () => { openSummary(column.field, anchor); }, onWidth: () => { setMeasured(column); }, onDependencies: () => { onDependencies(column.field.id); } }) });
          },
          onMove: (at, before) => { const id = columns[at]?.field.id; if (id) change({ fields: movedFields(table, config.fields, id, columns[before]?.field.id ?? null) }); },
          onResize: (at, wide, isDone) => {
            const id = columns[at]?.field.id;
            if (!id) return;
            const rounded = Math.min(WIDEST, Math.round(wide));
            setWidth(isDone ? null : { id, width: rounded });
            if (isDone) setField(id, { width: rounded });
          },
        }} />
      {menu && <Menu key={menu.label} anchor={menu.anchor} items={menu.items} label={menu.label} onClose={() => { setMenu(null); }} />}
      {measured && <WidthDialog name={measured.field.name} width={measured.width} onSave={(wide) => { setField(measured.field.id, { width: wide }); }} onClose={() => { setMeasured(null); }} />}
    </>
  );
}
