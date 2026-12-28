# files

CSV files and the ZIP file of a base. Files are sent one after the other and wait on the server as a draft until somebody starts, for a day at most.

- `CsvWay.tsx` several CSV files on one page: files, tables, questions, links and the start. `SheetCard.tsx` one file: how it is read, its columns and a preview. Only one is open at a time. `Files.module.css` their look.
- `sheets.ts` what becomes of the files: the guesses with what a person changed on top, which links are still possible, what is still open, and what is sent.
- `DayQuestions.tsx` which part of a date is the day, where the file doesn't tell. `NumberQuestions.tsx` the same for the sign in numbers like 52.520. `LinkOffers.tsx` links between two files.
- `ParcelWay.tsx` a whole base in a ZIP file. `parcelTexts.ts` its words.
- `importDraft.ts` the draft: sending, stopping, trying again, and what to do if the answer was lost or the server has forgotten it. It also holds what a person has set, because the numbers of the files begin with 1 again in every draft. `useImportDraft.ts` the one of this tab.
- `draftServer.ts` its requests. `draftMemory.ts` which draft a tab goes on with after a reload; only IDs are kept. `fileKind.ts` the first bytes, so no large file goes to the wrong place.
- `UploadList.tsx` files on their way. `DraftTrouble.tsx` what went wrong with all of them. `useRead.ts` reading a file again.
