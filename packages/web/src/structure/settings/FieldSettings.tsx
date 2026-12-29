import { useMemo } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription } from '@toastable/shared';
import type { Around, FieldDraft, Settings } from '../field/fieldDraft.ts';
import { ButtonSettings } from './ButtonSettings.tsx';
import { DateFormat, DateTimeSettings, ZoneSetting } from './DateSettings.tsx';
import type { WrongFormula } from './FormulaEditor.tsx';
import { FormulaSettings, RollupSettings } from './FormulaSettings.tsx';
import { LinkedSettings } from './LinkedSettings.tsx';
import { LinkSettings } from './LinkSettings.tsx';
import { NumberSettings } from './NumberSettings.tsx';
import { OptionsEditor } from './OptionsEditor.tsx';
import { Check } from './Setting.tsx';
import { WatchedFields } from './WatchedFields.tsx';

/** What can be set for the chosen type. `saved`: the field as it is, null for a new one. */
export function FieldSettings({ base, table, saved, draft, wrong, many, onMany, onChange }: Around & { saved: FieldDescription | null; draft: FieldDraft; wrong: WrongFormula | null;
  /** What stands in "several at once", null while it is closed. */ many: string | null; onMany: (many: string | null) => void; onChange: (options: Settings['options']) => void }) {
  const others = useMemo(() => table.fields.filter(({ id }) => id !== saved?.id), [table.fields, saved?.id]);
  switch (draft.type) {
    case 'longText': return <Check checked={draft.options.rich} onChange={(rich) => { onChange({ rich }); }} hint={t('Bold, lists and links, written as Markdown.')}>{t('With formatting')}</Check>;
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating': return <NumberSettings draft={draft} onChange={onChange} />;
    case 'singleSelect': case 'multiSelect': {
      const isOther = saved !== null && saved.type !== 'singleSelect' && saved.type !== 'multiSelect';
      return <OptionsEditor options={draft.options.options} many={many} onMany={onMany} hint={isOther ? t('Values that are there already become options by themselves.') : undefined}
        onChange={(options) => { onChange({ options }); }} />;
    }
    case 'date': return <DateFormat value={draft.options.format} onChange={(format) => { onChange({ format }); }} />;
    case 'dateTime': return <DateTimeSettings base={base} options={draft.options} onChange={onChange} />;
    case 'link': return <LinkSettings base={base} table={table} saved={saved} options={draft.options} onChange={onChange} />;
    case 'lookup': case 'count': return <LinkedSettings base={base} table={table} options={draft.options} onChange={onChange} />;
    case 'rollup': return <RollupSettings base={base} table={table} options={draft.options} wrong={wrong} onChange={onChange} />;
    case 'formula': return <FormulaSettings fields={others} options={draft.options} wrong={wrong} onChange={onChange} />;
    case 'button': return <ButtonSettings base={base} tableId={table.id} fields={others} options={draft.options} wrong={wrong} onChange={onChange} />;
    case 'createdTime': return (
      <>
        <WithTime value={draft.options.withTime} onChange={(withTime) => { onChange({ ...draft.options, withTime }); }} />
        <ZoneSetting base={base} value={draft.options.timeZone ?? null} onChange={(timeZone) => { onChange({ ...draft.options, timeZone }); }} />
      </>
    );
    case 'modifiedTime': return (
      <>
        <WithTime value={draft.options.withTime} onChange={(withTime) => { onChange({ ...draft.options, withTime }); }} />
        <ZoneSetting base={base} value={draft.options.timeZone ?? null} onChange={(timeZone) => { onChange({ ...draft.options, timeZone }); }} />
        <WatchedFields table={{ ...table, fields: others }} watched={draft.options.watchedFieldIds} onChange={(watchedFieldIds) => { onChange({ ...draft.options, watchedFieldIds }); }} />
      </>
    );
    case 'modifiedBy': return <WatchedFields table={{ ...table, fields: others }} watched={draft.options.watchedFieldIds} onChange={(watchedFieldIds) => { onChange({ watchedFieldIds }); }} />;
    default: return null;
  }
}
const WithTime = ({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) => <Check checked={value} onChange={onChange}>{t('Show the time as well')}</Check>;
