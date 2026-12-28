# files

Files for an extension that runs: small pictures of them, and one shown large in the app (decision 021). **The frame never gets an address, a file or more than 640 pixels of it.**

- `wireFiles.ts` what a request for a file may do. The kit has checked before that the frame was told of the file (`packages/extension-kit/src/host/handed.ts`); here it is checked that place and record still allow it.
- `line.ts` how many are drawn at once and how much is fetched for that.
- `draw.ts` fetches a file with the rights of the person and draws it: a picture, a PDF (`drawPdf.ts`, with pdf.js, loaded when it is needed) or the beginning of a text. Everything else has no preview, above all SVG and HTML.
- `OpenedFile.tsx` the viewer of the app, over the extension.

Rules

- **What goes in is always a canvas that was drawn anew.** So nothing gets in that a file has beside its picture: scripts, the place where a photo was taken, other pages.
- **By link an address is over after some minutes.** A preview that is refused then gets one more try with a new address, and the viewer asks for one each time it shows or downloads a file (`../../../files/renewed.ts`).
- The server is asked for each file again, through the door of the page. Nothing is kept here.
