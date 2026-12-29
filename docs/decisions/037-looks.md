# 037 Looks

Forms, interfaces and bases can have colours, a logo and pictures of their own. Rights are those of 002, files those of 007, links those of 017 and 031.

**One description** (`packages/shared/src/model/looks.ts`): accent colour, logo, and for forms and interfaces also a picture on top, background, corners, light or dark; for forms the width and the place of the logo; for bases a drawing. Everything can be left out, and then it looks as the app does. There is no way in for CSS, HTML, fonts or addresses of pictures. The colour and icon that an interface had before stay as they are.

**It stays readable.** Only the chosen colour is stored. `packages/web/src/look/accent.ts` works out the rest in the browser, for light and dark: text at 4.5 to 1, controls and focus at 3 to 1, on every ground of the app. It takes as little black or white into the colour as is needed, and the editor shows the result. A background behind text is changed in the same way. Behind the card of a form it is left as chosen, because no text stands on it; in the dark it is dimmed.

**A base colours its head** in the sidebar, and its mark in lists. Never the whole app: people work in several bases, and the buttons should mean the same everywhere.

## Pictures

- PNG, JPEG, WebP or GIF, told by the content and not by the name. At most 2 MB and 4096 pixels on a side, because a small file can unfold into billions of points. SVG can contain scripts and is refused.
- The browser draws the picture smaller before it sends it. That takes the metadata out and makes a moving picture stand still. The server has no program for pictures and stores what it gets, so whoever uses the API has to do this first.
- They belong to a base, stand in the table `pictures`, lie where files lie, and count as used storage. A look can only name pictures of its own base.
- Whoever may change the look may upload: `base.manage` for a base, `interface.edit` for an interface and the forms on its pages. For the form of a table it is `view.personal`, since that is enough for a form of one's own; saving a shared one still needs `view.manage`. No tokens, and nobody who looks at the app as somebody else.
- The hourly job looks where a picture is named: looks, drafts, published pages, copies behind links, also in the trash. One that was never used goes after a day, one that was used after `trashDays`.
- Backups, snapshots, copies of a base and ZIP files have them. Pictures out of a ZIP are checked as if somebody uploaded them; one that fails is left out and named in the report.

**With an interface only**, a person gets the pictures of the interfaces that they can open, and neither the look nor the name of the base.

**By link** a picture has an address that the server signed for 10 to 20 minutes. It names the link, and the server asks each time whether that one is still open; a new password makes old addresses void. A form shows the look from the moment it was published, like its questions. An interface shows the look of now, like its name, and a change of it doesn't take a page out of the link.

## The list of pages

An interface says where its list of pages stands: at the side, on top, or hidden. If it says nothing, it is as before: at the side in the app and on top by link. Hidden is no protection: a page that somebody may open opens by its address. Builders always have the list. By link, an interface with one page has none.

## Only this page

`?plain=1` takes sidebar and head away, for a screen on the wall. It is part of the address, so it can be kept, and it stays while one moves on. "Show everything", first in the order of the Tab key, Ctrl+B, and Escape when nothing has the focus bring them back. Whether the sidebar is open is remembered in the browser for each person, on wide screens only.

## Choosing records in a form

A question for a link says which records may be chosen: `linkChoices` is a filter, and one without conditions means all. Until it is set, the question is left out by link and on published pages, and the builder says so in the question, with "All records" as one click. `linkShows` puts one more field beside the names. The builder confirms it, because strangers read it. Whoever publishes has to be able to read it fully, and by link it is shown only if no rule hides the field, what it is worked out from, or records of those tables from anybody. Searching stays with the names.
