# interfaces/share/links

Links with which anybody can look at pages of an interface (decision 031). Start at `LinksPart.tsx`, a part of the window "Share": `<LinksPart interfaceId baseId mayOpen />`.

- `LinksPart.tsx` all links of an interface, why none can be made, and which window is open.
- `LinkLine.tsx` one link: whether it is open and why not, its pages, end and password, how often it was opened.
- `MakeLink.tsx` a new link, other pages, or switching one on again: first what it is to be, then the look at it. Nobody gets past the second step without it, and if a page has changed since then it comes once more.
- `PageChoice.tsx` which pages, and for each extension whether it may run.
- `AsStranger.tsx` the pages through a link for half an hour, and in words what can be read there.
- `LimitDialogs.tsx` the end and the password, and which pages stay left out.
- `AddressDialog.tsx` the address, which is shown once, and who can reach it.
- `linkWords.ts` what is said about a link. `Links.module.css` the look of all of them.

Its windows stand beside the one it is in, because it can be inside of a form.
