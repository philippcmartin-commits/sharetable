import { createComment, editComment, removeComment, removeCommentOfOther, resolveComment, setReaction } from '../data/comments/write.ts';
import { commentVersions, listComments } from '../data/comments/read.ts';
import type { Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { RecordsContext } from './records.ts';

type Name = 'listComments' | 'createComment' | 'removeComment' | 'removeCommentOfOther' | 'editComment' | 'commentVersions' | 'resolveComment' | 'toggleReaction';

export function commentHandlers(context: Pick<RecordsContext, 'store' | 'createGate' | 'reads'>): Pick<Handlers, Name> {
  const { store, reads: { budget } } = context;
  const place = (input: { params: Record<string, string> }) => ({ tableId: pathId(input, 'tableId'), recordId: pathId(input, 'recordId') });
  const one = (input: { params: Record<string, string> }) => ({ ...place(input), commentId: pathId(input, 'commentId') });
  return {
    listComments(input) {
      const gate = gateFor(context, input);
      const answer = listComments(store, gate, place(input), input.query.before);
      // A page of comments counts like one record, so that nobody can copy all of them quickly.
      budget.take(gate, place(input).tableId, 1);
      return answer;
    },
    createComment: (input) => createComment(store, gateFor(context, input), { ...place(input), ...input.body, key: input.idempotencyKey }),
    removeComment(input) { removeComment(store, gateFor(context, input), one(input)); },
    // The entry in the audit log is saved in the same transaction.
    removeCommentOfOther(input) { removeCommentOfOther(store, gateFor(context, input), one(input), input.note); },
    editComment: (input) => editComment(store, gateFor(context, input), { ...one(input), ...input.body }),
    resolveComment: (input) => resolveComment(store, gateFor(context, input), { ...one(input), ...input.body }),
    commentVersions(input) {
      const gate = gateFor(context, input);
      const answer = commentVersions(store, gate, one(input));
      budget.take(gate, place(input).tableId, 1);
      return answer;
    },
    toggleReaction: (input) => setReaction(store, gateFor(context, input), { ...one(input), ...input.body }),
  };
}
