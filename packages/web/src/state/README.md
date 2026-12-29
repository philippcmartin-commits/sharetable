# state

What the whole app knows, outside of React.

- `store.ts` a value that parts of the screen can follow. The only kind of store there is.
- `place.ts` where the person is: the address bar as an object. `goTo(...)` goes somewhere else.
- `plain.ts` "Only this page", `?plain=1`: without sidebar and heads. `goTo` keeps it.
- `session.ts` who is signed in, signing out, and the question for the password before a sensitive change. `ended`: the session is over without a sign-out. The same person can go on (`renewed` makes everything load again), anybody else gets a fresh page.
- `openQuestion.ts` asks before a change opens a table to people from outside: `askBeforeOpening((open) => call(...))`. The server says when.
- `storage.ts` what a tab remembers, also in a browser that blocks cookies, and whether this one does.
- `signInNote.ts` what the sign-in page says after it was loaded afresh: that the session has ended, or that the new password is saved.
- `tabs.ts` tells the other tabs of this browser about signing in and out.
- `live.ts` the one connection over which changes of others arrive. `live.listen` hears everything, `live.watch` follows records. It is closed while nobody is signed in.
- `places.ts` the workspaces, and the base that is open with its tables, fields and views. Both follow changes by themselves. If one request fails, what is there stays.
- `interfaces.ts` the interfaces of the open base with their pages, as far as this person can open them.
- `homes.ts` which base and table a field on the screen belongs to, for editors and buttons. The same field can stand there through two pages with other rights.
- `language.ts` the language of the page: loaded before everything else, and changed by loading the page again.
- `leaving.ts` the browser asks before it closes the page while something isn't saved: `const release = holdPage()`. `isPageHeld` says whether there is something, `letPageGo` is for those who leave all the same.
- `inbox.ts` how many notifications are unread.
- `people.ts` who can be mentioned or chosen in a base, asked again after a minute.
- `viewAs.ts` seeing a base as somebody else, and stopping that.
- `theme.ts` light, dark or as the system.
