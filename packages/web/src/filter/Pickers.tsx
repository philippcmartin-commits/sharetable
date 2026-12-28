import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, Operand } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { ChoiceList } from '../parts/ChoiceList.tsx';
import type { Choice } from '../parts/ChoiceList.tsx';
import { peopleOf } from '../state/people.ts';

const ME = 'me';
const MY_GROUPS = 'groups';
/** People by name, and "me" where that has a meaning. */
export function PeoplePicker({ baseId, many, value, mayUseMe, onChange }: { baseId: Id<'base'>; many: boolean; value: Operand | undefined; mayUseMe: boolean; onChange: (value: Operand | undefined) => void }) {
  const [people, setPeople] = useState<Choice[] | null>(null);
  useEffect(() => { let isOpen = true; void peopleOf(baseId).then((all) => { if (isOpen) setPeople(all); }, () => { if (isOpen) setPeople([]); }); return () => { isOpen = false; }; }, [baseId]);
  const actor = typeof value === 'object' && 'actor' in value ? (value.actor === 'currentUser' ? ME : MY_GROUPS) : null;
  const special: Choice[] = mayUseMe ? [{ id: ME, name: t('Me') }, ...(many ? [{ id: MY_GROUPS, name: t('Everyone in my groups') }] : [])] : [];
  const chosen = actor ? [actor] : Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return (
    <ChoiceList label={t('People')} many={many} chosen={chosen} choices={[...special, ...(people ?? [])]} isLoading={people === null} onChange={(ids) => {
      const last = ids.at(-1);
      // "Me" stands alone, because the server compares either with a list or with whoever asks.
      if (last === ME || last === MY_GROUPS) { onChange({ actor: last === ME ? 'currentUser' : 'usersInMyGroups' }); return; }
      const plain = ids.filter((id) => id !== ME && id !== MY_GROUPS);
      onChange(plain.length === 0 ? undefined : many ? plain : plain.at(-1));
    }} />
  );
}
/** Records of the linked table, found by what is typed. */
export function RecordPicker({ base, tableId, many, chosen, onChange }: { base: BaseDescription; tableId: Id<'table'>; many: boolean; chosen: readonly string[]; onChange: (ids: string[]) => void }) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Choice[] | null>(null);
  const [known, setKnown] = useState<ReadonlyMap<string, string>>(new Map());
  const primary = base.tables.find(({ id }) => id === tableId)?.primaryFieldId;
  useEffect(() => {
    let isOpen = true;
    const keep = (records: { id: string; fields: Record<string, unknown> }[]): Choice[] => {
      const choices = records.map(({ id, fields }) => ({ id, name: primary ? textOfName(fields[primary]) : t('Unnamed record') }));
      setKnown((before) => new Map([...before, ...choices.map(({ id, name }) => [id, name] as const)]));
      return choices;
    };
    const timer = setTimeout(() => {
      call('listRecords', { params: { baseId: base.id, tableId }, body: { size: 50, ...(search ? { search } : {}), fields: primary ? [primary] : [] } })
        .then(({ records }) => { if (isOpen) setFound(keep(records.filter((record) => record !== null))); }, () => { if (isOpen) setFound([]); });
    }, search ? 250 : 0);
    return () => { isOpen = false; clearTimeout(timer); };
  }, [base.id, tableId, primary, search]);
  useEffect(() => {
    for (const id of chosen) {
      if (known.has(id)) continue;
      void call('readRecord', { params: { baseId: base.id, tableId, recordId: id } }).then(({ fields }) => (primary ? textOfName(fields[primary]) : t('Unnamed record')), () => t('A record you can\'t see'))
        .then((name) => { setKnown((before) => new Map([...before, [id, name]])); });
    }
  }, [chosen.join(' ')]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = chosen.filter((id) => !found?.some((one) => one.id === id)).map((id) => ({ id, name: known.get(id) ?? '…' }));
  return <ChoiceList label={t('Records')} many={many} chosen={chosen} choices={[...missing, ...(found ?? [])]} isLoading={found === null} onSearch={setSearch} onChange={onChange} />;
}
const textOfName = (value: unknown): string => (typeof value === 'string' && value !== '' ? value : typeof value === 'number' ? String(value) : t('Unnamed record'));
