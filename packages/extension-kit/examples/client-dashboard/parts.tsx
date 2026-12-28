import type { ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';
import { Button, FilePreview, filesOf, openFile, useField } from '@sharetable/extension';
import type { RecordItem, RecordList } from '@sharetable/extension';

/** Whatever belongs to one client. For a client the rules give nothing else anyway; this is for people who see several. */
export const of = (client: string) => ({ field: 'client', operator: 'hasAnyOf' as const, value: [client] });

/** A heading, and below it the list or the sentence why there is none. */
export function Section({ title, list, empty, headingRef, children }: { title: string; list: RecordList; empty: string; headingRef?: Ref<HTMLHeadingElement>; children: ReactNode }) {
  const id = useId();
  const { records, total, isLoading, error, hasMore, loadMore } = list;
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <h2 id={id} ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">{title}{records.length > 0 && total !== null && <span className="font-normal opacity-60"> {total}</span>}</h2>
      {error && <Problem>{error}</Problem>}
      {!error && records.length === 0 && (isLoading ? <p role="status" className="opacity-60">One moment…</p> : <p className="opacity-70">{empty}</p>)}
      {children}
      {hasMore && <Button className="justify-self-start" onClick={loadMore}>Show more</Button>}
    </section>
  );
}
export const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="text-red-700 dark:text-red-300">{children}</p>;

/** Previews side by side. A click opens the file in the app, where it can be downloaded. */
export function Files({ record, field }: { record: RecordItem; field: string }) {
  const isChosen = useField(record.table, field) !== null;
  const files = isChosen ? filesOf(record, field) : [];
  if (files.length === 0) return null;
  return (
    <ul aria-label="Files" className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
      {files.map((file) => (
        <li key={file.id} className="min-w-0">
          <button type="button" aria-label={`Open ${file.filename}`} className="group grid w-full gap-1 text-left" onClick={() => openFile({ record, field, file })}>
            <FilePreview record={record} field={field} file={file} alt="" className="h-24 border border-black/10 group-hover:border-own dark:border-white/15" />
            <span className="truncate text-xs opacity-75">{file.filename}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function TextArea({ label, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return <div className="grid gap-1"><label htmlFor={id} className="text-sm opacity-75">{label}</label><textarea id={id} rows={3} {...rest} className="w-full rounded-md border border-black/40 bg-transparent p-2 dark:border-white/40" /></div>;
}
