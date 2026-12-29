# shell

The frame around every screen.

- `App.tsx` decides what one sees at all: signing in, setting up, or the app. If a session ended by itself, the app stays in memory, but hidden (`hidden`), with the sign-in over it.
- `Shell.tsx` sidebar and main area. `Here` in it says which screen belongs to which place.
- `Sidebar.tsx` switching bases, the list on the left, the own account. `BaseTree.tsx` the tables and views of the open base.
- `InterfaceTree.tsx` the same for an interface: switching to another one, and its pages. `SharedInterfaces.tsx` in the list of workspaces, for bases of which somebody has nothing but interfaces.
- `EmptyBase.tsx` a base without tables, with the button for the first one.
- `asked.ts` and `Asked.tsx` the dialogs that are opened from the sidebar. They live beside it, because the sidebar goes away in a narrow window.
- `useSidebar.ts` whether the sidebar is open, and where the focus goes when it opens, closes or leads to another page. `keptSidebar.ts` remembers it for each person, `useSidebarKey.ts` is Ctrl+B.
- `PlainBack.tsx` the way back from "Only this page" (`state/plain.ts`). `canBePlain.ts` says where that is offered.
- `ViewingAs.tsx` the bar above a base that one sees as somebody else.
- `RestoredCopy.tsx` the bar above everything after a backup was brought back, for whoever can decide.
- `OpenAnyway.tsx` the question before something opens to people from outside, see `state/openQuestion.ts`.
- `SignOut.tsx` asks first if something isn't saved, and says so if the server didn't confirm it.
- `Home.tsx` all workspaces and bases. `Landing.tsx` leads whoever has exactly one interface and no base right into it, in place of that list.
- `outside.ts` who counts as somebody from outside: only interfaces, and nothing to manage.
- `Go.tsx` a link inside the app.
- `ErrorBoundary.tsx` keeps a fault inside one screen.
- `useTitle.ts` what the tab of the browser says.
- `useDragOrder.ts` another order of tables and views by dragging.
