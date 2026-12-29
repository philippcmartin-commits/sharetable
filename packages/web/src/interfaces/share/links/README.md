# interfaces/share/links

Links with which anybody can look at pages of an interface (decision 031) and, where somebody allows it, change something there (decision 034). Start at `LinksPart.tsx`, a part of the window "Share": `<LinksPart interfaceId baseId mayOpen />`.

- `LinksPart.tsx` all links of an interface, why none can be made, and which window is open.
- `LinkLine.tsx` one link: whether it is open and why not, its pages, end and password, how often it was opened.
- `MakeLink.tsx` a new link, other pages, or switching one on again: first what it is to be, then the look at it. Nobody gets past the second step without it, and if a page has changed since then it comes once more.
- `PageChoice.tsx` which pages, and for each extension whether it may run.
- `RightsChoice.tsx` what people with the link may do besides looking, and why that can be switched off for everybody.
- `AsStranger.tsx` the pages through a link for half an hour, which can only be looked at. `WhatTheyGet.tsx` in words what can be read and changed there, also for `../tables`.
- `LimitDialogs.tsx` the end and the password, and which pages stay left out.
- `AddressDialog.tsx` the address, which is shown once, and who can reach it.
- `linkWords.ts` what is said about a link. `Links.module.css` the look of all of them.

Its windows stand beside the one it is in, because it can be inside of a form.
