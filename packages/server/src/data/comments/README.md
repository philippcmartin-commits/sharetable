# comments

Comments of a record, one level of replies, and reactions. Whoever sees the record as a row reads them; `comment.create` is needed to write.

| File | Job |
|---|---|
| `write.ts` | `createComment`, `editComment`, `resolveComment`, `removeComment`, `removeCommentOfOther`, `setReaction` |
| `read.ts` | `listComments` in pages, `readComments` for an answer, `commentVersions` |
| `mentions.ts` | Names for the mentions in a text, only of people the reader may know or who have a comment here |
| `cleanUp.ts` | `forgetRemovedComments`, once an hour |

## Rules

- Through a page without comments (`TableAccess.withoutComments`) nobody reads any, although the page shows the record.
- A new comment and a new reaction are a `Signal` on the `Stage`: an event of the record without changes. Revision and "last modified" stay. Taking away, changing and resolving are no events; open screens hear of them through `Commit.withdrawn`.
- The event has the ID, `isReply` and the emoji. The matcher reads text and author from `comments` by ID, also of a comment removed in the meantime (`deleted_at`). That is why the text goes a day later.
- A removed comment is listed only while it has replies, without text, author and reactions. If somebody with `access.manage` removed it, it stays listed with the name of who did it.
- Only the author changes a comment. The text before goes into `comment_versions`, for everyone who can read the comment. The versions go with the text a day after it was removed.
- Whoever may comment resolves a thread, at its first comment. A reply doesn't open it again.
- Who is told about a comment is decided in `../notifications/commented.ts`, in the same transaction. A mention of someone who can't see the record is only text; `notTold` names them to the writer if the writer may know them.
- The text is stored and sent as it was typed. It is never HTML; the app shows it as text.
