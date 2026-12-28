# files

Files in a cell. Why the app draws them itself and the browser never opens one: decision 007.

- `FileList.tsx` the files of one cell: open, download, take out, and add by choosing, dropping or pasting.
- `FileViewer.tsx` one file large, with the others of the cell to the left and right.
- `PdfPages.tsx` the pages of a PDF as pictures. Loaded with pdf.js when the first PDF is opened.
- `renewed.ts` the files in a value, and a new address for one of them where addresses end after some minutes (by link, decision 031).
- `openPdf.ts` pdf.js with its settings, also for the previews in extensions (`../extensions/frame/files`).
- `fileKinds.ts` what can be shown, and sizes as text.
