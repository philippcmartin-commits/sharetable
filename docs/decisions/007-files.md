# 007 Files

**Always a download.** Every file is sent with `Content-Disposition: attachment`, `nosniff`, a policy that allows nothing, and `Cross-Origin-Resource-Policy: same-origin`. Only PNG, JPEG, GIF, WebP and AVIF keep their type, everything else goes out as `application/octet-stream`. The type comes from the content, never from the name or the browser.

An `<img>` of the app shows such an image although it is a download, because browsers only look at that header when a page is opened. So thumbnails work without a second route, and no file ever opens as a page of our address. SVG is not in the list: it can contain scripts. Nor is PDF; a preview would need its own decision.

**A file taken out of its cell stays for `trashDays`** (30 days), counted from the hourly job that first missed it. Until then undo and the history bring it back. After that the history still says that the files changed, but no longer shows this name. Records in the trash, and cells of a field in the trash, keep their files as long as they are there.

**Files before their record.** A form is filled in before its record exists. The upload is saved with an empty `record_id`, and the answer has its ID. The request that creates the record names this ID in the cell, and the same transaction gives the file to the record. The ID works as a secret: 83 random bits, only told to the uploader, valid for this field, this person or form link, one time and one day (decision 017). A separate secret would be one more thing in every request without being harder to guess.

**The disk can't be filled from outside.** All files together stay under `storageMaxGb`: attachments, exports, and what is on its way of both. Uploads count with the most they may still take, exports with what is written. One uploader has at most 10 uploads at once, and at most 100 waiting files with a tenth of the storage. A form link is one uploader for all its visitors together, so it may have 1000, and its files also count per address and per day (`formFiles…` in the settings).

**An upload may take as long as it needs.** It ends after 60 seconds without any data. A limit for the whole time would shut out large files on slow lines. Every other request has 120 seconds to arrive.

**A download that has begun is finished**, also when the person loses the right to the file, is suspended or signs out meanwhile. They were allowed to have it when it began, and could have had all of it a moment before. A new one is refused.

**Files without a row** come from a crash between saving the file and saving the row, or from a record removed for good. The hourly job removes them after a day. It leaves them alone if the database has no attachment at all, because then the database was probably replaced.

**Pictures of looks** (037) lie in the same folder, with a table of their own.

## Previews in the app

Decided on 2026-12-25. Images and PDFs first.

**The app draws the file, the browser never opens it.** What the server sends stays as described above: a download that allows nothing. So a preview needs no exception in the headers, and no file becomes a page of our address.

- Images: an `<img>` in a viewer with zoom and next/previous.
- PDF: the app fetches the bytes and draws the pages on a canvas with pdf.js (Apache-2.0), which is loaded when the first PDF is opened. Scripts, forms and links to files inside the PDF are switched off.
- Extensions get a small picture that the app has drawn, and never the file (021).
- Everything else, above all SVG, HTML and Office files, shows name, type and size with a download button. Plain text can follow, shown as text and nothing else.
- Opening a preview is a download for the server: same rights, same check at every request.
