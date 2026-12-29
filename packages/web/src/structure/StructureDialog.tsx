import { lazy, Suspense } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, TableDescription } from '@toastable/shared';
import { fieldIn } from '../fields/look.ts';
import { BaseAsFile } from '../moving/BaseAsFile.tsx';
import { NameDialog } from '../parts/NameDialog.tsx';
import { changeView } from './actions.ts';
import type { Asking } from './asking.ts';
import { BaseSettings, DeleteBase } from './BaseDialogs.tsx';
import { DeleteView } from './DeleteView.tsx';
import DuplicateBase from './DuplicateBase.tsx';
import { DuplicateTable } from './DuplicateTable.tsx';
import { DeleteField } from './field/DeleteField.tsx';
import { DescribeField } from './field/DescribeField.tsx';
import { FieldDialog } from './field/FieldDialog.tsx';
import { ExportTable } from './ExportTable.tsx';
import { ImportDialog } from './importing.ts';
import { NewView } from './NewView.tsx';
import { DeleteTable, NewTable, TableSettings } from './TableDialogs.tsx';

const LinkingDialog = lazy(() => import('../syncs/linking/LinkingDialog.tsx'));
const BaseLook = lazy(() => import('./BaseLook.tsx'));
const ShareTables = lazy(() => import('../interfaces/share/tables/ShareTables.tsx'));
const NewSync = lazy(() => import('../syncs/making/NewSync.tsx'));

export default function StructureDialog({ base, asking, onClose }: { base: BaseDescription; asking: Asking; onClose: () => void }) {
  const shared = { base, onClose };
  // Someone else may have changed the table since the menu opened.
  const fresh = (table: TableDescription): TableDescription => base.tables.find(({ id }) => id === table.id) ?? table;
  const freshField = <F extends FieldDescription | null>(field: F): F => (field && (fieldIn(base, field.id) as F | null)) ?? field;
  switch (asking.kind) {
    case 'field': return <FieldDialog {...shared} table={fresh(asking.table)} field={freshField(asking.field)} onSaved={asking.onSaved} />;
    case 'describeField': return <DescribeField {...shared} table={fresh(asking.table)} field={freshField(asking.field)} />;
    case 'deleteField': return <DeleteField {...shared} table={fresh(asking.table)} field={freshField(asking.field)} onSaved={asking.onSaved} />;
    case 'linking': return <Suspense><LinkingDialog {...shared} table={fresh(asking.table)} field={freshField(asking.field)} what={asking.what} onSaved={asking.onSaved} /></Suspense>;
    case 'newTable': return <NewTable {...shared} />;
    case 'newSync': return <Suspense><NewSync {...shared} /></Suspense>;
    case 'import': return ImportDialog && <ImportDialog {...shared} tableId={asking.table?.id ?? null} />;
    case 'table': return <TableSettings {...shared} table={fresh(asking.table)} />;
    case 'duplicateTable': return <DuplicateTable {...shared} table={fresh(asking.table)} />;
    case 'deleteTable': return <DeleteTable {...shared} table={fresh(asking.table)} />;
    case 'newView': return <NewView {...shared} table={fresh(asking.table)} />;
    case 'renameView': return <NameDialog title={t('Rename view')} name={asking.view.name} onClose={onClose} onSave={(name) => changeView(base.id, fresh(asking.table), asking.view, { name })} />;
    case 'deleteView': return <DeleteView {...shared} table={fresh(asking.table)} view={asking.view} warnings={asking.warnings} />;
    case 'export': return <ExportTable {...shared} table={fresh(asking.table)} view={asking.view} />;
    case 'shareByLink': return <Suspense><ShareTables {...shared} table={asking.table && fresh(asking.table)} /></Suspense>;
    case 'base': return <BaseSettings {...shared} />;
    case 'baseLook': return <Suspense><BaseLook {...shared} /></Suspense>;
    case 'duplicateBase': return <DuplicateBase {...shared} />;
    case 'baseAsFile': return <BaseAsFile {...shared} />;
    case 'deleteBase': return <DeleteBase {...shared} />;
  }
}
