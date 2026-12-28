# comments

What people write about a record: in the record panel, later also in interfaces.

- `Comments.tsx` the whole part: fetching, live news, threads, the field below. `Comments` only needs a place and rights.
- `ThreadView.tsx` a first comment with its replies, resolving and folding. `OneComment.tsx` one of them, with editing and removing.
- `authors.ts` who is offered behind an "@" when there is no list of people.
- `Composer.tsx` the field for writing. `mentioning.ts` finding people behind an "@", and between names on the screen and IDs in the text.
- `Reactions.tsx` emojis. `Versions.tsx` what a comment said before.
- `Following.tsx` what the person hears of this record; `levels.ts` the words and requests for it.
- `rights.ts` who is shown that there are comments.
- `threads.ts` from pages of comments to threads. `drafts.ts` keeps what was begun, for a new comment, an answer or a change, and the key with which it is sent. `notTold.ts` the warning about a mention that reaches nobody. `place.ts` the types that all of them share.
