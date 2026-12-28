import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Button, CellValue, may, useField, useRecords, useSettings, useUpdate } from '@sharetable/extension';
import type { RecordItem } from '@sharetable/extension';
import { Files, of, Problem, Section, TextArea } from './parts';

/** The options that stand for yes and no. The field names them, and the settings say which ones they are. */
function useAnswers() {
  const { approved, changes } = useSettings<{ approved: string; changes: string }>();
  const options = useField('reviews', 'decision')?.options ?? [];
  const named = (name: string) => options.find((option) => option.name.trim().toLowerCase() === name.trim().toLowerCase())?.id;
  return { yes: named(approved), no: named(changes), missing: [approved, changes].filter((name) => !named(name)) };
}

/** What nobody has decided yet. */
export function Waiting({ client }: { client: string }) {
  const list = useRecords('reviews', { filter: [of(client), { field: 'decision', operator: 'isEmpty' }], limit: 50 });
  const heading = useRef<HTMLHeadingElement>(null);
  const [said, setSaid] = useState('');
  const { missing } = useAnswers();
  // Whoever came by a link or may only read finds no buttons, so nothing should sound as if there were some.
  const canDecide = may('reviews', 'update', 'decision');
  return (
    <Section title={canDecide ? 'Waiting for you' : 'Waiting for approval'} list={list} empty={canDecide ? 'Nothing is waiting for you.' : 'Nothing is waiting for approval.'} headingRef={heading}>
      <p role="status" className="empty:hidden">{said}</p>
      {list.records.length > 0 && !canDecide && <p className="text-sm opacity-75">Here you can look at it. To approve it or ask for changes, please write to whoever sent you this page.</p>}
      {list.records.length > 0 && canDecide && missing.length > 0 && <Problem>The field for the decision has no option “{missing.join('” and no option “')}”. Whoever made this page can change the words in its settings.</Problem>}
      <ul className="grid gap-4">{list.records.map((review) => <Review key={review.id} review={review} heading={heading} onSaid={setSaid} />)}</ul>
    </Section>
  );
}

function Review({ review, heading, onSaid }: { review: RecordItem; heading: RefObject<HTMLHeadingElement | null>; onSaid: (text: string) => void }) {
  const update = useUpdate('reviews');
  const { yes, no } = useAnswers();
  const [comment, setComment] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const title = review.fields.title || 'Without a title';
  const canDecide = may('reviews', 'update', 'decision');
  const canWrite = may('reviews', 'update', 'comment');

  async function decide(decision: string, text: string) {
    setIsBusy(true);
    setProblem('');
    try {
      await update(review.id, { decision, comment: canWrite && comment.trim() ? comment.trim() : undefined });
      // This card is gone in a moment, and with it the button that has the focus.
      heading.current?.focus();
      onSaid(text);
    } catch (error) { setProblem((error as Error).message); setIsBusy(false); }
  }
  return (
    <li className="card grid gap-4 border-l-4 border-l-own">
      <h3 className="font-semibold wrap-anywhere">{title}</h3>
      <Files record={review} field="files" />
      {isAsking && <TextArea label="What should be different?" autoFocus value={comment} maxLength={5000} onChange={(event) => setComment(event.target.value)} />}
      {problem && <Problem>{problem}</Problem>}
      {canDecide && (
        <div className="flex flex-wrap gap-2">
          {isAsking ? (
            <>
              <Button look="main" disabled={isBusy || !no || !comment.trim()} onClick={() => no && decide(no, `Thank you. We have your comment on “${title}”.`)}>Send</Button>
              <Button disabled={isBusy} onClick={() => setIsAsking(false)}>Back</Button>
            </>
          ) : (
            <>
              <Button look="main" aria-label={`Approve ${title}`} disabled={isBusy || !yes} onClick={() => yes && decide(yes, `“${title}” is approved. Thank you.`)}>Approve</Button>
              {canWrite && <Button aria-label={`Ask for changes to ${title}`} disabled={isBusy || !no} onClick={() => setIsAsking(true)}>Ask for changes</Button>}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** What has been decided, by whom ever: the table doesn't say it unless it has a field for that. */
export function Decided({ client }: { client: string }) {
  const list = useRecords('reviews', { filter: [of(client), { field: 'decision', operator: 'isNotEmpty' }], limit: 10 });
  const update = useUpdate('reviews');
  const [problem, setProblem] = useState('');
  async function reopen(id: string) {
    setProblem('');
    try { await update(id, { decision: null }); } catch (error) { setProblem((error as Error).message); }
  }
  if (list.records.length === 0) return null;
  return (
    <Section title="Decided" list={list} empty="">
      {problem && <Problem>{problem}</Problem>}
      <ul className="grid gap-3">
        {list.records.map((review) => (
          <li key={review.id} className="card grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="min-w-0 font-medium wrap-anywhere">{review.fields.title || 'Without a title'}</h3><CellValue record={review} field="decision" /></div>
            {review.fields.comment && <p className="text-sm whitespace-pre-wrap opacity-80 wrap-anywhere">{review.fields.comment}</p>}
            {may('reviews', 'update', 'decision') && <Button look="quiet" className="-ml-3 justify-self-start" aria-label={`Decide again about ${review.fields.title}`} onClick={() => reopen(review.id)}>Decide again</Button>}
          </li>
        ))}
      </ul>
    </Section>
  );
}
