import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { ScopedPermission, TableDescription } from '@sharetable/shared';
import { addressOf, call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { Say } from '../parts/Say.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { usePlace } from '../state/place.ts';
import { loadBase, useBase } from '../state/places.ts';
import { Go } from '../shell/Go.tsx';
import { asToken, tokensIn } from './asToken.ts';
import { codeFor, examplesFor, LANGUAGES } from './examples.ts';
import type { Language } from './examples.ts';
import { fieldRows } from './fields.ts';
import styles from './ApiPage.module.css';

/** How to read and change this base from other programs, with the real names and IDs of its tables and fields. */
export default function ApiPage() {
  const place = usePlace();
  const base = useBase();
  const [tableId, setTableId] = useState('');
  const [tokenId, setTokenId] = useState('');
  const own = useLoad('ownTokens', () => call('listTokens').then((answer) => answer.tokens));
  const [language, setLanguage] = useState<Language>('curl');
  const baseId = place.page === 'base' ? place.baseId : null;
  if (!base.data) return base.error ? <Failed error={base.error} onRetry={() => { void loadBase(); }} /> : <Loading what={t('Loading the base')} />;
  const all = base.data.tables;
  if (all.length === 0) {
    return (
      <div className={styles['page']}>
        <h1>{t('API')}</h1>
        <Empty title={t('No tables')}><p>{t('You can see no table of this base, so there is nothing to call.')}</p></Empty>
      </div>
    );
  }
  const tokens = tokensIn(own.data ?? [], baseId ?? '');
  const token = tokens.find((one) => one.id === tokenId);
  const tables = token && baseId ? asToken(all, baseId, token) : all;
  const table = tables.find((one) => one.id === tableId) ?? tables[0];
  if (!baseId) return null;
  const copy = (text: string, place: Element | null): void => { void copyText(text, place).then((isDone) => { if (isDone) say(t('Copied')); else say(COPY_BY_HAND, { bad: true, topic: 'copy' }); }); };
  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <h1>{t('API')}</h1>
        <p>
          <Say text="Read and change this base from your own programs. Make a token in <account>Your account</account> and send it with every request as {header}."
            account={(words) => <Go to={{ page: 'account' }}>{words}</Go>} header={<code>Authorization: Bearer YOUR_TOKEN</code>} />
        </p>
        <p>{t('The address of this base:')} <code>{location.origin}/api/v1/bases/{baseId}</code></p>
        {tokens.length > 0 && (
          <label className={styles['pick']}><span aria-hidden="true">{t('Show what is possible with')}</span>
            <Select label={t('Show what is possible with')} value={token?.id ?? ''} options={[['', t('Your own rights')], ...tokens.map((one) => [one.id, t('The token {name}', { name: one.name })] as const)]} onChange={setTokenId} />
          </label>
        )}
        <p><a className={styles['download']} href={addressOf('readOpenApi', { baseId })} download="openapi.json">{t('Download the OpenAPI file')}</a></p>
        {token && <p className={styles['note']}>{t('The button gives you the file for your own rights. Fetched with the token, it has only what the token may do.')}</p>}
      </header>
      {table ? <OneTable baseId={baseId} table={table} tables={tables} isToken={token !== undefined} onTable={setTableId} language={language} onLanguage={setLanguage} onCopy={copy} />
        : <Empty title={t('No tables')}><p>{t('This token has no table here that you can open.')}</p></Empty>}
    </div>
  );
}

/** The fields of one table and the examples for it. */
function OneTable({ baseId, table, tables, isToken, onTable, language, onLanguage, onCopy }: {
  baseId: string; table: TableDescription; tables: readonly TableDescription[]; isToken: boolean; onTable: (id: string) => void;
  language: Language; onLanguage: (language: Language) => void; onCopy: (text: string, place: Element | null) => void;
}) {
  const may = (permission: ScopedPermission): boolean => table.permissions.includes(permission);
  const examples = examplesFor(baseId, table, {
    read: may('record.read'), create: may('record.create'), update: may('record.update'), delete: may('record.delete'),
  }, isToken ? t('This token does not allow this in this table.') : undefined);
  const rows = fieldRows(table.fields);
  return (
    <>
      <section className={styles['fields']} aria-label={t('Fields of {name}', { name: table.name })}>
        <h2>{t('Fields of {name}', { name: table.name })}</h2>
        <label className={styles['pick']}><span aria-hidden="true">{t('Table')}</span> <Select label={t('Table')} value={table.id} options={tables.map((one) => [one.id, one.name] as const)} onChange={onTable} /></label>
        <div className={styles['scroll']}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Field')}</th><th scope="col">{t('ID')}</th><th scope="col">{t('Type')}</th><th scope="col">{isToken ? t('It can write it') : t('You can write it')}</th><th scope="col">{t('A value looks like')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.name}</th>
                  <td><code>{row.id}</code></td>
                  <td>{row.label}</td>
                  <td>{row.isWritable ? t('Yes') : t('No')}</td>
                  <td><code>{row.looksLike}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className={styles['note']}>{isToken ? t('It can fill no field of this table.') : t('You can see no field of this table.')}</p>}
      </section>
      <section className={styles['examples']} aria-label={t('Examples')}>
        <h2>{t('Examples')}</h2>
        <div role="group" aria-label={t('Language of the examples')} className={styles['languages']}>
          {LANGUAGES.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={language === id} onClick={() => { onLanguage(id); }}>{name}</button>
          ))}
        </div>
        {examples.map((example) => {
          const code = codeFor(example, language, location.origin);
          return (
            <section key={example.title} className={styles['example']} aria-label={example.title}>
              <h3>{example.title}</h3>
              {example.note && <p className={styles['note']}>{example.note}</p>}
              {example.isPossible && (
                <div className={styles['code']}>
                  <pre tabIndex={0} aria-label={t('{title} in {language}', { title: example.title, language: language })}><code>{code}</code></pre>
                  <Button look="quiet" icon="copy" onClick={({ currentTarget }) => { onCopy(code, currentTarget.previousElementSibling); }}>{t('Copy')}</Button>
                </div>
              )}
            </section>
          );
        })}
      </section>
    </>
  );
}
