# looks

How forms, interfaces and bases get their own look (decision 037). What a look can say is `packages/shared/src/model/looks.ts`. The readable colours come from `../look/accent.ts`, and `../look/style.ts` puts them on an element.

- `LookEditor.tsx` the part "Look" of a form, an interface and a base. It keeps nothing: every change goes to `onChange`.
- `ColourChoice.tsx` one colour, chosen or written. `PictureField.tsx` one picture: uploading, showing, taking out.
- `LookSample.tsx` a small page that shows what comes of a look, light and dark.
- `ready.ts` looks to begin with.
- `shrink.ts` makes a picture smaller in the browser before it is sent. What a camera wrote into it, for example the place, stays behind.
- `BaseMark.tsx` logo or drawing of a base, in front of its name. `ownHues.ts` gives those without a look different colours.
- `LookPictures.tsx` banner and logo on top of a form or a page.
